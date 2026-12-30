/** Who may reach the game, and which address to show others so that they can. */
import { BlockList, isIP } from 'node:net';
import { networkInterfaces } from 'node:os';

/** Who may use the game, and which names it answers to. */
export interface Door {
  isHomeAddress(address: string | undefined): boolean;
  isOwnHost(host: string | undefined): boolean;
}

/** The home network, plus the owner's own host names and visitors' addresses, such as 100.64.0.0/10. */
export function door({ hosts = [], visitors = [] }: { hosts?: string[]; visitors?: string[] } = {}): Door {
  const names = new Set(
    hosts.map((host) => {
      const name = hostName(host);
      if (!/^[a-z0-9_.-]+$/.test(name) && !isIP(name))
        throw new Error(`ALLOWED_HOSTS should be names such as photos.example.com, and "${host}" isn’t one.`);
      return name;
    }),
  );
  const guests = new BlockList();
  for (const range of visitors) {
    const [address = '', bits, more] = range.split('/');
    const kind = isIP(address);
    const most = kind === 6 ? 128 : 32;
    if (!kind || more !== undefined || (bits !== undefined && (!/^\d+$/.test(bits) || Number(bits) > most)))
      throw new Error(`ALLOWED_VISITORS should be addresses such as 100.64.0.0/10, and "${range}" isn’t one.`);
    guests.addSubnet(address, bits === undefined ? most : Number(bits), kind === 6 ? 'ipv6' : 'ipv4');
  }
  return {
    isHomeAddress(address) {
      const a = (address ?? '').replace(/^::ffff:(?=\d+\.)/i, '').replace(/%.*$/, '');
      const kind = isIP(a);
      return isHome(a) || (kind !== 0 && guests.check(a, kind === 6 ? 'ipv6' : 'ipv4')) || isNeighbour(a);
    },
    /** Otherwise only number addresses and .local names, so a web page elsewhere can't point a browser here. */
    isOwnHost(host) {
      const name = hostName(host);
      return name === 'localhost' || isIP(name) !== 0 || /^[a-z0-9-]+\.local$/.test(name) || names.has(name);
    },
  };
}

/** What the game does unless its owner says otherwise: requests from outside the home network are turned away. */
export const HOME_ONLY = door();

function isHome(a: string): boolean {
  // Tailscale's own range looks like a home address, but its visitors may be anywhere, so the owner has to let them in.
  if (/^fd7a:115c:a1e0:/i.test(a)) return false;
  if (a === '::1' || /^f[cd]/i.test(a) || /^fe80:/i.test(a)) return true;
  const [p, q] = a.split('.').map(Number);
  return p === 127 || p === 10 || (p === 192 && q === 168) || (p === 172 && q! >= 16 && q! <= 31);
}

/**
 * Whether an IPv6 address is on the same home network as this computer. There every device has an address the whole
 * internet could use, so only the first half, which the router gives to its own network, tells who is at home.
 */
export function isNeighbour(address: string, networks = networkInterfaces()): boolean {
  if (isIP(address) !== 6) return false;
  const near = new BlockList();
  for (const [device, list] of Object.entries(networks)) {
    if (INSIDE.test(device)) continue;
    for (const { family, address: own, internal } of list ?? [])
      if (family === 'IPv6' && !internal && /^[23]/.test(own)) near.addSubnet(own, 64, 'ipv6');
  }
  return near.check(address, 'ipv6');
}

const hostName = (host: string | undefined) =>
  (host ?? '')
    .replace(/:\d+$/, '')
    .replace(/^\[|\]$/g, '')
    .toLowerCase();

/** A name or address that only means something on this computer. */
export const isLoopbackHost = (host: string | undefined): boolean =>
  /^(localhost|127(\.\d+){3}|::1)$/.test(hostName(host));

/** Networks inside a computer, such as Docker's, and private tunnels. Phones at home can't reach them. */
const INSIDE =
  /^(docker|br-|veth|virbr|vmnet|vboxnet|vethernet|bridge|cni|flannel|cali|podman|lxc|lxd|utun|tun|tap|wg|tailscale|zt|awdl|llw)/i;

/**
 * The address phones use to reach this computer, as far as it can tell. A Mac's real networks are called en0, en1 and
 * so on.
 */
export function lanAddress(networks = networkInterfaces()): string {
  const rank = (device: string) => (/^en\d/.test(device) ? 0 : 1);
  const found = Object.entries(networks)
    .filter(([device]) => !INSIDE.test(device))
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .flatMap(([, list]) => list ?? [])
    .find((i) => i.family === 'IPv4' && !i.internal && isHome(i.address));
  return found?.address ?? 'localhost';
}

export interface AddressSetup {
  port: number;
  gameUrl?: string | null;
  lan?: () => string;
  mac?: boolean;
}

/**
 * The address to show on a screen, for others to open. `page` is where that screen's browser has the game open, so it
 * works on that network. "localhost" only works on this computer, and older phones can't find .local names, which on a
 * Mac needn't be used: there the number is known to be right. In a container it isn't, so there "localhost" stays and
 * the page says what to do (client/src/tv/Qr.tsx).
 */
export function addressFor(
  { port, gameUrl, lan = lanAddress, mac = process.platform === 'darwin' }: AddressSetup,
  page?: string,
): string {
  if (gameUrl) return gameUrl;
  const own = `http://${lan()}:${port}`;
  let url: URL;
  try {
    url = new URL(page ?? '');
  } catch {
    return own;
  }
  if (isLoopbackHost(url.hostname) || (mac && url.hostname.endsWith('.local'))) return own;
  return url.origin;
}

/**
 * Browsers say which page a request comes from. A page from anywhere else may not act for the person who has it open.
 */
export function isOwnPage({ origin, host }: { origin?: string; host?: string }): boolean {
  if (!origin) return true;
  try {
    return new URL(origin).host === host?.toLowerCase();
  } catch {
    return false;
  }
}
