import { db } from "@/lib/db";
import { postWebhook, webhookUrlError } from "@/lib/webhookTarget";

/** Invia un payload di prova (event "lead.test"), lo registra nei Logs e restituisce l'esito. */
export async function runWebhookTest(
  url: string | null,
  secret: string | null,
  label: string,
  listId?: string,
): Promise<{ httpStatus: number; body: Record<string, unknown> }> {
  const urlError = url ? await webhookUrlError(url) : "Inserisci un URL http o https valido.";
  if (!url || urlError) return { httpStatus: 400, body: { error: urlError } };
  // Il workflow CRM vuole dati e credenziali di un lead vero: un payload finto fallirebbe sempre
  // (o creerebbe record spazzatura nel CRM).
  if (new URL(url).pathname.startsWith("/webhooks/workflows/")) {
    return {
      httpStatus: 409,
      body: { error: "Questo è il workflow del CRM: si prova reinviando un risultato reale, non con dati finti." },
    };
  }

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
    const res = await postWebhook(url, {
      headers: { "Content-Type": "application/json", ...(secret ? { "X-Webhook-Secret": secret } : {}) },
      body: JSON.stringify(payload),
      timeoutMs: 15_000,
    });
    status = res.status;
    responseText = res.text;
  } catch (err) {
    responseText = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError") ? "tempo scaduto" : "connessione non riuscita";
  }
  const ok = status !== null && status >= 200 && status < 300;
  const durationMs = Date.now() - started;

  await db.log.create({
    data: {
      level: ok ? "info" : "error",
      category: "webhook_delivery",
      message: `Test webhook ${label}: ${status ? `HTTP ${status}` : "nessuna risposta"} (${durationMs} ms)`,
      payload: { test: true, listId, status, durationMs, response: responseText },
    },
  });

  return { httpStatus: 200, body: { ok, status, durationMs, response: responseText } };
}
