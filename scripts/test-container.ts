/**
 * Tries the container the way somebody new would: starts it with the one command from README.md, plays a game, connects
 * a pretend Immich, and then updates it. Everything has to be there afterwards.
 *   docker build -t ghcr.io/nlboa/where-and-when:latest . && npm run test-container
 * It needs Docker, a free port 4790 and Playwright's browser. It removes a container and volume called where-and-when,
 * so it only runs on GitHub's machines, or with THROWAWAY=yes.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import type { LibraryPhoto, LibraryStatus, PhotoGroup } from '../shared/types.ts';
import { startStandIn } from '../server/library/sample/stand-in.ts';
import { lanAddress } from '../server/net/home.ts';

if (!process.env.CI && process.env.THROWAWAY !== 'yes')
  throw new Error('This removes the volume where-and-when. Set THROWAWAY=yes if that is fine.');

const IMAGE = 'ghcr.io/nlboa/where-and-when:latest';
const NAME = 'where-and-when';
const OTHER = 'where-and-when-folder';
const folder = mkdtempSync(join(tmpdir(), 'container-test-'));
// Not localhost: the game should work from another computer, which has to sign in.
const HOST = lanAddress();
const BASE = `http://${HOST}:4790`;

const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
// The photo model has to be in the image already, so the place it would come from can't be reached.
const NO_MODEL = 'huggingface.co:127.0.0.1';
/** The one command from the install guide. The image is the one just built, so it is not fetched. */
async function start(): Promise<void> {
  docker(
    'run',
    '-d',
    '--name',
    NAME,
    '--restart',
    'unless-stopped',
    '-p',
    '4790:4790',
    '-v',
    `${NAME}:/data`,
    '--add-host',
    NO_MODEL,
    '--pull',
    'never',
    IMAGE,
  );
  await healthy(NAME);
}
async function healthy(name: string): Promise<void> {
  for (
    const end = Date.now() + 60_000;
    docker('inspect', '-f', '{{.State.Health.Status}}', name) !== 'healthy';
    await wait(250)
  )
    assert(Date.now() < end, `${name} never started: ${docker('logs', name)}`);
}
const remove = () => docker('rm', '-f', NAME, OTHER);
const offline = join(folder, 'offline.yaml');
writeFileSync(offline, `services: { ${NAME}: { extra_hosts: ["${NO_MODEL}"] } }\n`);
const compose = (...args: string[]) => docker('compose', '-f', 'compose.yaml', '-f', offline, ...args);
const done = (what: string) => console.log(`✓ ${what}`);

let cookie = '';
async function ask<T>(path: string, body?: unknown): Promise<T> {
  // A new connection each time, because the one to a container that was replaced leads nowhere.
  const res = await fetch(`${BASE}/api/library/${path}`, {
    headers: { cookie, connection: 'close', 'content-type': 'application/json' },
    ...(body !== undefined && { method: 'POST', body: JSON.stringify(body) }),
  });
  const answer = await res.json();
  assert(res.ok, `${path} answered ${res.status}: ${JSON.stringify(answer)}`);
  cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
  return answer as T;
}
const ids = async (group: PhotoGroup) =>
  (await ask<{ photos: LibraryPhoto[] }>(`photos?group=${group}&limit=100`)).photos.map((p) => p.id).sort();
async function sorted(): Promise<LibraryStatus> {
  for (const end = Date.now() + 180_000; Date.now() < end; await wait(500)) {
    const status = await ask<LibraryStatus>('status');
    if (status.connection === 'connected' && status.sorting.state === 'done') return status;
  }
  throw new Error('The photos were never sorted');
}

const immich = await startStandIn({ cacheDir: folder, host: '0.0.0.0', key: 'container-test-key' });
try {
  remove();
  docker('volume', 'rm', '-f', NAME);
  await start();
  const first = docker('inspect', '-f', '{{.Image}}', NAME);
  assert.equal(((await (await fetch(`${BASE}/api/health`)).json()) as { name: string }).name, NAME);
  done('One command starts the game');

  assert.equal(docker('exec', NAME, 'stat', '-c', '%u:%g', '/proc/1'), '1000:1000');
  done('It runs as an ordinary user');

  // As on Unraid and many other home servers: a folder that Docker makes, so it belongs to root, and another user.
  docker(
    'run',
    '-d',
    '--name',
    OTHER,
    '-v',
    `${join(folder, 'appdata')}:/data`,
    '-e',
    'PUID=99',
    '-e',
    'PGID=100',
    IMAGE,
  );
  await healthy(OTHER);
  assert.equal(docker('exec', OTHER, 'stat', '-c', '%u:%g', '/proc/1', '/data/data/sample'), '99:100\n99:100');
  docker('rm', '-f', OTHER);
  done('A folder instead of a volume works too, with a user of its own');

  // Some people let a container write nowhere but in its own folders.
  docker('run', '-d', '--name', OTHER, '--read-only', '--user', '1234:1234', '--tmpfs', '/data:uid=1234', IMAGE);
  await healthy(OTHER);
  docker('rm', '-f', OTHER);
  done('It needs no other place to write than /data, and no root');

  // Whatever is wrong with the settings or the folder, the log says it in a sentence.
  for (const [options, words] of [
    [['-v', `${join(folder, 'appdata')}:/data:ro`], 'can’t save anything in /data'],
    [['-e', 'PORT=many'], 'PORT should be'],
    [['-e', 'GAME_URL=photos.example.com'], 'GAME_URL should be'],
  ] as const) {
    const { status, stderr } = spawnSync('docker', ['run', '--rm', ...options, IMAGE], { encoding: 'utf8' });
    assert.equal(status, 1);
    assert(stderr.includes(words) && !stderr.includes('    at '), `Unclear: ${stderr}`);
  }
  done('It says in plain words why it can’t start');

  execFileSync(process.execPath, ['scripts/play-own-devices.mjs', join(folder, 'game')], {
    env: { ...process.env, BASE },
    stdio: 'inherit',
  });
  done('Two players play a game in browsers');

  // As on the setup page.
  let password = 'container test password';
  await ask('password', { password });
  await ask('connect', { url: `http://${HOST}:${new URL(immich.url).port}`, key: immich.key });
  const before = await sorted();
  assert.equal(before.tools.clip, true, 'The photo model doesn’t work');
  assert(before.counts.ready > 0, 'No photo was good enough');
  done(`The photo model sorted ${before.sorting.checked} photos, without downloading anything`);

  const [yes, no] = await ids('ready');
  await ask(`photos/${yes}`, { decision: 'approved' });
  await ask(`photos/${no}`, { decision: 'tossed' });
  const counts = (await ask<LibraryStatus>('status')).counts;
  const approved = await ids('approved');
  const tossed = await ids('tossed');

  /** The same password opens the same photos, with the same decisions. */
  async function kept() {
    cookie = '';
    assert(docker('exec', NAME, 'npm', 'run', '-s', 'library-password') === password);
    await ask('sign-in', { password });
    const now = await sorted();
    assert.deepEqual([now.source, now.address, now.counts], [before.source, before.address, counts]);
    assert.deepEqual([await ids('approved'), await ids('tossed')], [approved, tossed]);
  }

  // The guide's way to change the password. It counts at once.
  password = 'another-password';
  docker('exec', NAME, 'sed', '-i', `s/^LIBRARY_PASSWORD=.*/LIBRARY_PASSWORD=${password}/`, '/data/.env');
  await kept();
  done('The password can be changed');

  // An update is a new image under the same name. Only its version differs here.
  docker('build', '-q', '--build-arg', 'VERSION=the-next-one', '-t', IMAGE, '.');
  remove();
  await start();
  assert.notEqual(docker('inspect', '-f', '{{.Image}}', NAME), first, 'It is still the old image');
  await kept();
  done('After an update, the password, the connection and every decision are still there');

  remove();
  compose('up', '-d', '--wait', '--pull', 'never');
  await kept();
  done('Docker Compose goes on with the same data');

  const stopping = Date.now();
  compose('stop');
  assert(Date.now() - stopping < 6000, 'It takes too long to stop');
  assert.equal(docker('inspect', '-f', '{{.State.ExitCode}}', NAME), '0');
  done('It stops cleanly');
} catch (error) {
  console.log(docker('logs', NAME));
  throw error;
} finally {
  await immich.close();
  remove();
  compose('down', '--volumes');
}
