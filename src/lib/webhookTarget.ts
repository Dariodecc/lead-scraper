import { lookup } from "node:dns/promises";
import { BlockList, isIPv6 } from "node:net";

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

/** true se l'host porta (anche solo in parte) dentro la rete del server, o non si risolve. */
export async function resolvesInternally(url: URL): Promise<boolean> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = await lookup(host, { all: true }).catch(() => []);
  return addresses.length === 0 || addresses.some((a) => isInternalAddress(a.address));
}
