import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isInternalAddress, webhookUrlError } from "../src/lib/webhookTarget";

test("riconosce gli indirizzi interni", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.18.0.2", "192.168.1.1", "169.254.169.254", "::1", "fd00::1", "::ffff:127.0.0.1"]) {
    assert.equal(isInternalAddress(ip), true, ip);
  }
});

test("lascia passare gli indirizzi pubblici", () => {
  for (const ip of ["8.8.8.8", "76.13.150.77", "172.32.0.1", "2606:4700::1111"]) {
    assert.equal(isInternalAddress(ip), false, ip);
  }
});

test("rifiuta URL interni o non http", async () => {
  for (const url of ["http://[::1]:6379/", "http://127.0.0.1/", "http://localhost:5432/", "file:///etc/passwd", "ciao"]) {
    assert.notEqual(await webhookUrlError(url), null, url);
  }
  assert.equal(await webhookUrlError("http://8.8.8.8/hook"), null);
});

test("web e worker usano lo stesso controllo", () => {
  const read = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
  assert.equal(read("worker/src/lib/webhookTarget.ts"), read("src/lib/webhookTarget.ts"));
});
