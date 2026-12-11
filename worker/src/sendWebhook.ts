import { postWebhook } from "./lib/webhookTarget";

/** POST di un payload al webhook di una lista. Lancia se la risposta non è 2xx (redirect compresi). */
export async function sendWebhook(url: string, secret: string | null, payload: unknown): Promise<void> {
  const { status } = await postWebhook(url, {
    headers: {
      "Content-Type": "application/json",
      ...(secret ? { "X-Webhook-Secret": secret } : {}),
    },
    body: JSON.stringify(payload),
    timeoutMs: 30_000,
  });
  if (status < 200 || status >= 300) throw new Error(`HTTP ${status}`);
}
