# Contributing

Bug reports, ideas and fixes are welcome.

## Report a bug

[Fix a problem](docs/troubleshooting.md#still-stuck) lists what to include. Never post your Immich key, and check pictures for private photos first.

**Found a way to see photos, answers or keys that you shouldn't?** Please don't open a public issue. Use **Report a vulnerability** on the repository's Security tab.

## Change the code

For anything bigger than a small fix, open an issue first, so nobody does work that doesn't fit.

You need Node.js 24 or newer. You don't need Immich, because the game comes with sample photos.

```sh
npm install
npm run build
npm start
```

Open `http://localhost:4790`. `http://localhost:4790/demo` lists every screen with sample data.

Before you send a pull request:

```sh
npm run check
npm test
npm run build
```

- Say what changed and how you tried it. Add a picture if a screen changed.
- Use only the sample photos and sample players in tests and pictures.
- Keep the answer on the server. Nothing sent to a player may hold a place or date before it is solved or shown.
- The game may only read from Immich.
