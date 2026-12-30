import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { isLoopback } from '../server/live/library-routes.ts';
import { addressFor, door, HOME_ONLY, isNeighbour, lanAddress } from '../server/net/home.ts';
import { readSettings } from '../server/settings.ts';
import { Store } from '../server/library/store.ts';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'where-and-when-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('settings', () => {
  it('keeps everything in the project folder and stays home only by default', () => {
    const s = readSettings({}), root = join(import.meta.dirname, '..');
    expect([s.envFile, s.dataDir, s.modelsDir]).toEqual(['.env', 'data', 'models'].map((name) => join(root, name)));
    expect(s.port).toBe(4790);
  });
  it('reads the .env file in the data folder, and the environment wins', () => {
    writeFileSync(join(dir, '.env'), 'GAME_URL=https://game.example.com\nALLOWED_VISITORS="100.64.0.0/10, fd7a::/16"');
    const s = readSettings({ DATA_DIR: dir });
    expect(s).toMatchObject({ envFile: join(dir, '.env'), dataDir: join(dir, 'data'), modelsDir: join(dir, 'models'), gameUrl: 'https://game.example.com' });
    expect(s.door.isOwnHost('game.example.com')).toBe(true);
    expect(s.door.isHomeAddress('100.100.1.2')).toBe(true);
  });
  it('finds the model the container brings along, and knows it is in one', () => {
    expect(readSettings({ DATA_DIR: dir, MODELS_DIR: '/app/models', IN_CONTAINER: 'yes' })).toMatchObject({ modelsDir: '/app/models', dataDir: join(dir, 'data'), inContainer: true });
    expect(readSettings({ DATA_DIR: dir }).inContainer).toBe(false);
  });
  it.skipIf(process.getuid?.() === 0)('says what to do when it can’t save anything', () => {
    chmodSync(dir, 0o500);
    expect(() => readSettings({ DATA_DIR: dir })).toThrow(/can’t save anything in .*chown/);
  });
  it('says which value is wrong', () => {
    for (const [name, value] of [['GAME_URL', 'game.example.com'], ['GAME_URL', 'http://a.b/game'], ['ALLOWED_VISITORS', '100.64.0.0/40'], ['ALLOWED_VISITORS', 'everyone'], ['ALLOWED_HOSTS', 'http://a.b/'], ['PORT', 'abc'], ['PORT', '99999'], ['PORT', '0'], ['PORT', '80.5']] as const)
      expect(() => readSettings({ DATA_DIR: dir, [name]: value })).toThrow(name);
    expect(readSettings({ DATA_DIR: dir, PORT: ' 8080 ' }).port).toBe(8080);
    expect(readSettings({ DATA_DIR: dir, PORT: '' }).port).toBe(4790);
  });
  it('says which file it can’t use', () => {
    mkdirSync(join(dir, '.env'));
    expect(() => readSettings({ DATA_DIR: dir })).toThrow(/can’t read its settings in .*\.env/);
    writeFileSync(join(dir, 'library.sqlite'), 'not a database '.repeat(400));
    expect(() => new Store(dir)).toThrow(/can’t use its photo list, .*library\.sqlite: .*backup/);
  });
});

describe('who gets in', () => {
  it('lets in only the home network and its names unless told otherwise', () => {
    for (const a of ['127.0.0.1', '::1', '::ffff:192.168.1.9', '10.0.0.4', '172.17.0.1', 'fe80::1']) expect(HOME_ONLY.isHomeAddress(a)).toBe(true);
    for (const a of ['100.64.0.1', '8.8.8.8', '172.32.0.1', '2001:db8::1', '', undefined]) expect(HOME_ONLY.isHomeAddress(a)).toBe(false);
    for (const h of ['localhost:4790', 'mini.local', '192.168.1.9:4790', '[::1]:4790']) expect(HOME_ONLY.isOwnHost(h)).toBe(true);
    for (const h of ['photos.example.com', 'mini.local.example.com', undefined]) expect(HOME_ONLY.isOwnHost(h)).toBe(false);
  });
  it('knows the home network by its IPv6 addresses too, but not a tunnel', () => {
    const net = (address: string) => [{ address, family: 'IPv6', internal: false }] as never;
    const own = { en0: net('2001:db8:1:2::10'), utun3: net('2001:db8:9:9::1') };
    expect(['2001:db8:1:2:aaaa::7', '2001:db8:1:3::7', '2001:db8:9:9::2', '192.168.1.2'].map((a) => isNeighbour(a, own))).toEqual([true, false, false, false]);
    expect(HOME_ONLY.isHomeAddress('fd7a:115c:a1e0::5')).toBe(false);
    expect(door({ visitors: ['fd7a:115c:a1e0::/48'] }).isHomeAddress('fd7a:115c:a1e0::5')).toBe(true);
  });
  it('adds exactly the names and addresses the owner lists', () => {
    const own = door({ hosts: ['Photos.example.com'], visitors: ['100.64.0.0/10'] });
    expect(own.isOwnHost('photos.example.com:443')).toBe(true);
    expect(own.isOwnHost('other.example.com')).toBe(false);
    expect(['100.127.255.255', '::ffff:100.64.0.1', '100.128.0.0', '8.8.8.8'].map(own.isHomeAddress)).toEqual([true, true, false, false]);
  });
  it('asks for the library password when a proxy on this computer passes on the owner’s name', () => {
    const from = (host: string) => isLoopback({ socket: { remoteAddress: '127.0.0.1' }, headers: { host } } as never);
    expect(['localhost:4790', '127.0.0.1:4790', 'photos.example.com'].map(from)).toEqual([true, true, false]);
  });
});

describe('the library password on the computer itself', () => {
  it('is always asked for once the game has a name of its own, since a proxy may be passing on somebody else', () => {
    const own = (env: NodeJS.ProcessEnv) => readSettings({ DATA_DIR: dir, ...env }).hasOwnName;
    expect([own({}), own({ ALLOWED_HOSTS: 'photos.example.com' }), own({ GAME_URL: 'https://photos.example.com' })]).toEqual([false, true, true]);
  });
});

describe('the address players see', () => {
  const at = (page?: string, more = {}) => addressFor({ port: 4790, lan: () => '192.168.1.20', mac: false, ...more }, page);
  it('is the one the screen was opened with, or the network address', () => {
    expect(at('http://192.168.1.7:8080')).toBe('http://192.168.1.7:8080');
    expect(at('https://game.example.com')).toBe('https://game.example.com');
    expect(at('http://nas.local:4790')).toBe('http://nas.local:4790');
    for (const page of ['http://localhost:4790', 'http://127.0.0.1:4790', 'http://[::1]:4790', undefined]) expect(at(page)).toBe('http://192.168.1.20:4790');
    expect(at('http://mini.local:4790', { mac: true })).toBe('http://192.168.1.20:4790');
    expect(at('http://192.168.1.7:8080', { gameUrl: 'https://game.example.com' })).toBe('https://game.example.com');
  });
  it('comes from a real network, on a Mac and elsewhere', () => {
    const net = (address: string, internal = false) => [{ address, family: 'IPv4', internal }] as never;
    expect(lanAddress({ lo: net('127.0.0.1', true), docker0: net('172.17.0.1'), enp3s0: net('192.168.1.5') })).toBe('192.168.1.5');
    expect(lanAddress({ bridge100: net('192.168.64.1'), eth0: net('10.0.0.9'), en1: net('192.168.1.6') })).toBe('192.168.1.6');
    expect(lanAddress({ tailscale0: net('100.64.0.1') })).toBe('localhost');
  });
});

it('turns visitors away at the door', async () => {
  const server = createApp(() => {}, { door: door({ hosts: ['photos.example.com'] }) });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  const ask = (path: string, host: string) => new Promise<[number, string | undefined]>((done, fail) => request({ port, host: '127.0.0.1', path, headers: { host } }, (res) => { res.resume(); done([res.statusCode!, res.headers.location]); }).on('error', fail).end());
  expect(await ask('/api/health', 'photos.example.com')).toEqual([200, undefined]);
  expect(await ask('/api/health', 'other.example.com')).toEqual([403, undefined]);
  server.closeAllConnections();
  server.close();
});
