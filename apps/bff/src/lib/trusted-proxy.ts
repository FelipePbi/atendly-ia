import { BlockList, isIP } from "node:net";

const PRIVATE_NETWORKS = new BlockList();
for (const [network, prefix] of [
  ["10.0.0.0", 8],
  ["127.0.0.0", 8],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
] as const) {
  PRIVATE_NETWORKS.addSubnet(network, prefix, "ipv4");
}
PRIVATE_NETWORKS.addAddress("::1", "ipv6");
PRIVATE_NETWORKS.addSubnet("fc00::", 7, "ipv6");

/**
 * Em quem confiar para dizer o IP do cliente (`X-Forwarded-For`). Só os
 * primeiros `hops` vizinhos, e só se vierem da rede interna: quem chega direto
 * da internet não forja o próprio IP para fugir do limite de tentativas.
 */
export function trustedProxy(
  hops: number,
): false | ((address: string, hop: number) => boolean) {
  if (hops <= 0) return false;
  return (address, hop) => hop < hops && isPrivateAddress(address);
}

function isPrivateAddress(address: string): boolean {
  const plain = address.replace(/^::ffff:(?=\d+\.)/iu, "");
  const family = isIP(plain);
  if (family === 0) return false;
  return PRIVATE_NETWORKS.check(plain, family === 4 ? "ipv4" : "ipv6");
}
