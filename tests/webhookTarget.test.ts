import assert from "node:assert/strict";
import test from "node:test";
import { isInternalAddress, resolvesInternally } from "../src/lib/webhookTarget";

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

test("blocca un URL con IP interno, anche IPv6 tra parentesi", async () => {
  assert.equal(await resolvesInternally(new URL("http://[::1]:6379/")), true);
  assert.equal(await resolvesInternally(new URL("http://127.0.0.1/")), true);
  assert.equal(await resolvesInternally(new URL("http://8.8.8.8/")), false);
});
