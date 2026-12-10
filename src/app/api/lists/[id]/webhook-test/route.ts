import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";
import { resolvesInternally } from "@/lib/webhookTarget";

/**
 * Invia un payload di prova (event "lead.test") e restituisce la risposta del destinatario.
 * Usa url e secret appena scritti nel form, se presenti, così si prova prima di salvare.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const list = await db.list.findUnique({ where: { id } });
  if (!list) return NextResponse.json({ error: "Lista non trovata" }, { status: 404 });

  const url: string | null = body.url || list.outboundWebhookUrl;
  if (!url || !URL.canParse(url) || !/^https?:$/.test(new URL(url).protocol)) {
    return NextResponse.json({ error: "Inserisci un URL http o https valido." }, { status: 400 });
  }
  // Il workflow CRM vuole dati e credenziali di un lead vero: un payload finto fallirebbe sempre
  // (o creerebbe record spazzatura nel CRM).
  if (new URL(url).pathname.startsWith("/webhooks/workflows/")) {
    return NextResponse.json(
      { error: "Questo è il workflow del CRM: si prova reinviando un risultato reale, non con dati finti." },
      { status: 409 },
    );
  }

  // In sviluppo i destinatari di prova stanno su localhost.
  if (process.env.NODE_ENV === "production" && (await resolvesInternally(new URL(url)))) {
    return NextResponse.json({ error: "L'host non esiste o punta alla rete interna del server." }, { status: 400 });
  }

  // Il secret salvato va solo all'URL salvato: per provarne un altro va riscritto nel form.
  const stored = list.outboundWebhookSecretEncrypted;
  const secret: string | null =
    body.secret || (stored && url === list.outboundWebhookUrl ? decryptSecret(stored) : null);
  const payload = {
    event: "lead.test",
    place_id: "test-place-id",
    business_name: "Attività di prova",
    address: "Via di Prova 1, Milano",
    lat: 45.4642,
    lng: 9.19,
    phone: "+39 02 0000000",
    attributes: { website_status: "none" },
    discovered_at: new Date().toISOString(),
  };

  const started = Date.now();
  let status: number | null = null;
  let responseText = "";
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(secret ? { "X-Webhook-Secret": secret } : {}) },
      body: JSON.stringify(payload),
      // Un redirect porterebbe la richiesta a un host mai controllato.
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    });
    status = res.status;
    responseText = (await res.text()).slice(0, 500);
  } catch (err) {
    responseText = err instanceof Error && err.name === "TimeoutError" ? "tempo scaduto" : "connessione non riuscita";
  }
  const ok = status !== null && status >= 200 && status < 300;
  const durationMs = Date.now() - started;

  await db.log.create({
    data: {
      level: ok ? "info" : "error",
      category: "webhook_delivery",
      message: `Test webhook lista "${list.name}": ${status ? `HTTP ${status}` : "nessuna risposta"} (${durationMs} ms)`,
      payload: { test: true, listId: id, status, durationMs, response: responseText },
    },
  });

  return NextResponse.json({ ok, status, durationMs, response: responseText });
}
