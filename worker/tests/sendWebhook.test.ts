import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import test, { type TestContext } from "node:test";
import { sendWebhook } from "../src/sendWebhook";

// I destinatari di prova stanno su localhost; i test del blocco tolgono il permesso.
process.env.ALLOW_INTERNAL_WEBHOOKS = "1";

async function receiver(context: TestContext, status: number) {
  const received: { headers: IncomingHttpHeaders; body: string }[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      received.push({ headers: req.headers, body });
      res.writeHead(status, status === 302 ? { Location: "/altrove" } : {}).end();
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => server.close());
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`, received };
}

test("invia JSON con il secret nell'header", async (context) => {
  const { url, received } = await receiver(context, 200);
  await sendWebhook(url, "s3greto", { event: "lead.discovered" });
  assert.equal(received.length, 1);
  assert.equal(received[0].headers["x-webhook-secret"], "s3greto");
  assert.equal(received[0].headers["content-type"], "application/json");
  assert.deepEqual(JSON.parse(received[0].body), { event: "lead.discovered" });
});

test("senza secret non manda l'header", async (context) => {
  const { url, received } = await receiver(context, 204);
  await sendWebhook(url, null, {});
  assert.equal(received[0].headers["x-webhook-secret"], undefined);
});

for (const status of [302, 401, 404, 500]) {
  test(`una risposta ${status} è un errore`, async (context) => {
    const { url, received } = await receiver(context, status);
    await assert.rejects(sendWebhook(url, null, {}), new RegExp(`HTTP ${status}`));
    assert.equal(received.length, 1); // il redirect non viene seguito
  });
}

test("non raggiunge la rete interna, né per IP né per nome", async (context) => {
  const { url, received } = await receiver(context, 200);
  delete process.env.ALLOW_INTERNAL_WEBHOOKS;
  context.after(() => (process.env.ALLOW_INTERNAL_WEBHOOKS = "1"));
  await assert.rejects(sendWebhook(url, null, {}), /interna/);
  await assert.rejects(sendWebhook(url.replace("127.0.0.1", "localhost"), null, {}), /interna/);
  assert.equal(received.length, 0);
});
