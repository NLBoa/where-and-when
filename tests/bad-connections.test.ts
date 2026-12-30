/** Connections that make no sense or break off must never stop the game for everybody else. */
import type { AddressInfo } from 'node:net';
import { connect } from 'node:net';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createApp } from '../server/app.ts';
import type { Judge, Library } from '../server/contracts.ts';
import { Hub } from '../server/live/hub.ts';

const library = { status: () => ({ source: 'sample' }) } as unknown as Library;
const judge = {} as Judge;
let hub: Hub;
let server: ReturnType<typeof createApp>;
let port: number;

beforeEach(async () => {
  hub = new Hub({ library, judge, address: () => 'http://mini' });
  server = createApp();
  hub.attach(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  ({ port } = server.address() as AddressInfo);
});
afterEach(async () => {
  hub.close();
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
});

const asks = (path: string, host = 'localhost') =>
  [
    `GET ${path} HTTP/1.1`,
    `Host: ${host}`,
    'Connection: Upgrade',
    'Upgrade: websocket',
    'Sec-WebSocket-Version: 13',
    'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
    '\r\n',
  ].join('\r\n');

test.each(['//', 'http://', '//[', '/elsewhere'])('a connection to %s is refused', async (path) => {
  const answer = await new Promise<string>((done, failed) => {
    const socket = connect(port, '127.0.0.1', () => socket.write(asks(path)));
    socket.on('data', (data) => done(String(data)));
    socket.on('error', failed);
  });
  expect(answer).toMatch(/^HTTP\/1.1 403/);
});

// Vitest fails when an error reaches nobody, which is what would end the game.
test.each([
  ['a welcome', 'localhost'],
  ['a refused', 'elsewhere.example'],
])('%s connection may break off at any moment', async (_, host) => {
  await Promise.all(
    Array.from(
      { length: 40 },
      () =>
        new Promise<void>((done) => {
          const socket = connect(port, '127.0.0.1', () => {
            socket.write(asks('/ws', host));
            setImmediate(() => socket.resetAndDestroy());
          });
          socket.on('error', () => {});
          socket.on('close', () => done());
        }),
    ),
  );
  expect((await fetch(`http://127.0.0.1:${port}/api/health`)).status).toBe(200);
});

test.each([
  ['/TV', '/tv'],
  ['/tv/', '/tv'],
  ['/Join?code=SNOW', '/join?code=SNOW'],
  ['/lobby', '/'],
  ['/join/SNOW', '/'],
  ['//elsewhere', '/'],
])('a page typed as %s leads to %s', async (typed, page) => {
  const answer = await fetch(`http://127.0.0.1:${port}${typed}`, { redirect: 'manual' });
  expect([answer.status, answer.headers.get('location')]).toEqual([302, page]);
});

test.each(['/api/nothing', '/img/nothing.jpg', '/assets/gone.js'])('%s is still not there', async (path) => {
  expect((await fetch(`http://127.0.0.1:${port}${path}`)).status).toBe(404);
});
