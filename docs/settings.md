# Settings

You don't need any of these for a normal home network. Come back here if you use your own web address, Tailscale, or another port.

| Setting | What it does | Without it |
|---|---|---|
| `GAME_URL` | The address on every screen and in every scan code, such as `http://192.168.1.20:4790` | The address each screen was opened with |
| `ALLOWED_HOSTS` | Your own names for the game, such as `photos.example.com`. Separate several with commas | Number addresses, `localhost` and `.local` names. The name in `GAME_URL` always works |
| `ALLOWED_VISITORS` | Networks outside your home that may play, such as `100.64.0.0/10`. Separate several with commas | Only your home network |
| `DATA_DIR` | The folder for the key, the decisions and the photo copies | `/data` in Docker, the project folder otherwise |
| `PUID`, `PGID` | Docker only: the user and group the game runs as, which also get the data folder. Unraid uses `99` and `100` | `1000` and `1000` |
| `PORT` | The port the game listens on. In Docker, change the first number in `-p 4790:4790` instead | `4790` |

## Change one

**Docker Compose:** add it under `environment:` and run `docker compose up -d` again.

```yaml
    environment:
      GAME_URL: https://photos.example.com
```

**`docker run`:** add `-e GAME_URL=https://photos.example.com` before the image name.

**From source:** put `GAME_URL=https://photos.example.com` on a line in the `.env` file, and restart. `DATA_DIR` and `PORT` only work as real environment variables, not in that file.

## Your own web address

To open the game at a name like `photos.example.com` through a proxy such as Caddy, Traefik or Nginx Proxy Manager:

1. Point the proxy at port 4790, and make sure **WebSockets** are on.
2. Set `GAME_URL` to the full address, such as `https://photos.example.com`.

**The game can't tell who is behind a proxy.** It sees only the proxy, so everyone the proxy lets in can play and see the photos. Keep the address inside your home, or put a sign-in on the proxy.

## Tailscale

Set these two, using your computer's own Tailscale name:

```yaml
    environment:
      ALLOWED_VISITORS: 100.64.0.0/10, fd7a:115c:a1e0::/48
      ALLOWED_HOSTS: my-server.my-tailnet.ts.net
```

Everyone on your tailnet can then join from anywhere.

## The library password

You choose it when you [connect Immich](connect-immich.md#2-connect). It is kept as `LIBRARY_PASSWORD` in the `.env` file in the data folder.

**See it:** run `docker exec where-and-when npm run library-password`, or `npm run library-password` from source.

**Change it:** set `LIBRARY_PASSWORD` in that `.env` file. Everyone who was signed in has to type the new one. In Docker, this does it. Put your own in place of `new-password`, with letters, numbers and dashes only:

```sh
docker exec where-and-when sed -i 's/^LIBRARY_PASSWORD=.*/LIBRARY_PASSWORD=new-password/' /data/.env
```
