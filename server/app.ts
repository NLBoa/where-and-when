/** The web server: who gets in, the pages, and what a failed request answers. */
import { createServer, type Server } from 'node:http';
import { fileURLToPath } from 'node:url';
import express, { type ErrorRequestHandler, type Express } from 'express';
import { HOME_ONLY, type Door } from './net/home.ts';

/** Every page there is (client/src/main.tsx), besides the first one at "/". */
const PAGES = 'tv|host|solo|join|setup|library|demo';
const DIST = fileURLToPath(new URL('../dist', import.meta.url));

/** What went wrong stays on this computer. Pages only hear that it did. */
const failed: ErrorRequestHandler = (e: Error & { status?: number }, _req, res, next) => {
  if (res.headersSent) return next(e);
  const status = e.status && e.status < 500 ? e.status : 500;
  if (status === 500) console.error('A request failed:', e.message);
  res
    .status(status)
    .json({ message: status === 500 ? 'Something went wrong. Try again.' : 'That request didn’t make sense.' });
};

/** Serves the pages. The live game, the photo pool and the judge plug in through `routes`, before the pages. */
export function createApp(
  routes: (app: Express) => void = () => {},
  { door = HOME_ONLY }: { door?: Door } = {},
): Server {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    if (!door.isHomeAddress(req.socket.remoteAddress) || !door.isOwnHost(req.headers.host))
      return void res
        .status(403)
        .send('This game only answers the home network. Its README says how to let in other names and addresses.');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('cross-origin-resource-policy', 'same-origin');
    next();
  });
  app.get('/api/health', (_req, res) => void res.json({ ok: true, name: 'where-and-when' }));
  routes(app);
  app.use('/api', (_req, res) => void res.status(404).json({ message: 'There is nothing here.' }));
  app.use(express.static(DIST, { index: false }));
  app.get(new RegExp(`^/(${PAGES})?$`), (_req, res) => res.sendFile('index.html', { root: DIST }));
  // People type these addresses by hand: "/TV" and "/tv/" lead to the TV, and one that isn't a page to the first page.
  app.get(/^\/[^.]*$/, (req, res) => {
    const name = req.path.replaceAll('/', '').toLowerCase();
    res.redirect(`/${PAGES.split('|').includes(name) ? name : ''}${URL.parse(req.url, 'http://game')?.search ?? ''}`);
  });
  app.use(failed);
  return createServer(app);
}
