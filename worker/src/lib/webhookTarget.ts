// Copia identica in worker/src/lib/webhookTarget.ts (web e worker sono pacchetti separati):
// tests/webhookTarget.test.ts fallisce se le due divergono.
import { lookup } from "node:dns";
import { lookup as resolve } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, isIPv6, type LookupFunction } from "node:net";

const internal = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16],
] as const) {
  internal.addSubnet(net, prefix, "ipv4");
}
for (const [net, prefix] of [["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10]] as const) {
  internal.addSubnet(net, prefix, "ipv6");
}

export const isInternalAddress = (address: string) => internal.check(address, isIPv6(address) ? "ipv6" : "ipv4");

/** Solo per lo sviluppo locale, dove i destinatari di prova stanno su localhost. */
const internalAllowed = () => process.env.ALLOW_INTERNAL_WEBHOOKS === "1";

const hostOf = (url: URL) => url.hostname.replace(/^\[|\]$/g, "");

/** Motivo per cui un URL non si può usare come webhook, oppure null se va bene. */
export async function webhookUrlError(value: string): Promise<string | null> {
  if (!URL.canParse(value) || !/^https?:$/.test(new URL(value).protocol)) {
    return "Inserisci un URL http o https valido.";
  }
  if (internalAllowed()) return null;
  const addresses = await resolve(hostOf(new URL(value)), { all: true }).catch(() => []);
  if (addresses.length === 0) return "L'host del webhook non esiste.";
  if (addresses.some((a) => isInternalAddress(a.address))) return "Il webhook punta alla rete interna del server.";
  return null;
}

// Il controllo sta nella risoluzione DNS usata per connettersi: un dominio che cambia IP dopo il
// salvataggio non può aggirarlo.
const guardedLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "");
    if (!internalAllowed() && addresses.some((a) => isInternalAddress(a.address))) {
      return callback(new Error("destinazione interna rifiutata"), "");
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

/** POST verso un webhook, senza seguire redirect e senza raggiungere la rete interna. */
export function postWebhook(
  value: string,
  { headers, body, timeoutMs }: { headers: Record<string, string>; body: string; timeoutMs: number },
): Promise<{ status: number; text: string }> {
  return new Promise((done, fail) => {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return fail(new Error("protocollo non ammesso"));
    // Un IP scritto nell'URL non passa dalla risoluzione DNS.
    if (!internalAllowed() && isIP(hostOf(url)) && isInternalAddress(hostOf(url))) {
      return fail(new Error("destinazione interna rifiutata"));
    }

    const send = url.protocol === "https:" ? httpsRequest : httpRequest;
    const req = send(
      url,
      {
        method: "POST",
        headers: { ...headers, "Content-Length": String(Buffer.byteLength(body)) },
        lookup: guardedLookup,
        agent: false, // connessione nuova ogni volta: mai riusarne una non controllata
        signal: AbortSignal.timeout(timeoutMs),
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          if (text.length < 500) text += chunk;
        });
        res.on("end", () => done({ status: res.statusCode ?? 0, text: text.slice(0, 500) }));
        res.on("error", fail);
      },
    );
    req.on("error", fail);
    req.end(body);
  });
}
