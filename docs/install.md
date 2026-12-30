# Install

You need one computer that stays on while you play, such as a home server or NAS. The players only need a browser.

- **Docker** on that computer, or Node.js 24 or newer to [run it from source](#run-it-without-docker)
- **Immich 3.2 or newer** to play with your own photos. The sample photos work without it.
- Players on the **same network** as that computer

## With Docker

The container runs on Intel, AMD and 64-bit ARM processors, such as a Raspberry Pi 4 or 5. It takes about 400 MB, with the photo model inside.

```sh
docker run -d --name where-and-when --restart unless-stopped -p 4790:4790 -v where-and-when:/data ghcr.io/nlboa/where-and-when
```

| Part | What it does |
|---|---|
| `--restart unless-stopped` | Starts the game again after a reboot |
| `-p 4790:4790` | The port you open in the browser. To use 8080 instead, write `-p 8080:4790` |
| `-v where-and-when:/data` | Keeps your key, your decisions and the sorting results when you update. To use a folder instead, write `-v /srv/where-and-when:/data` |

The game runs as an ordinary user and gives the data folder to that user. To choose which one, set [`PUID` and `PGID`](settings.md).

## With Docker Compose

Save this as `compose.yaml` in a folder of its own, then run `docker compose up -d` there.

```yaml
name: where-and-when
services:
  where-and-when:
    image: ghcr.io/nlboa/where-and-when
    container_name: where-and-when
    restart: unless-stopped
    ports:
      - "4790:4790"
    volumes:
      - where-and-when:/data
    # Only needed if you open the game with "localhost". Use this computer's address.
    # environment:
    #   GAME_URL: http://192.168.1.20:4790

volumes:
  where-and-when:
    name: where-and-when
```

## Open it

Go to `http://<address>:4790`, where `<address>` is the computer the game runs on. For example, `http://192.168.1.20:4790`.

<img src="images/first-page.jpg" width="300" alt="The first page, with Play alone and With a group">

**Open it from another device, or by its address, not with `localhost`.** The scan code for the other players uses the address you opened the game with, and `localhost` only works on the computer itself. If you have to use `localhost`, set [`GAME_URL`](settings.md).

Play a round with the sample photos, then [connect Immich](connect-immich.md).

## Update

With Docker Compose:

```sh
docker compose pull
docker compose up -d
```

With `docker run`:

```sh
docker pull ghcr.io/nlboa/where-and-when
docker rm -f where-and-when
```

Then run the `docker run` command from above again. Your key, decisions and sorting results are in the `where-and-when` volume, so they stay. A game that is going on ends, so update between games.

## Back up

Everything the game keeps is in `/data` in the container. This saves it as `where-and-when.tar.gz` in the folder you are in:

```sh
docker stop where-and-when
docker run --rm -v where-and-when:/data -v "$PWD":/backup alpine tar czf /backup/where-and-when.tar.gz -C /data .
docker start where-and-when
```

Keep that file private: it holds your Immich key and copies of photos. Losing it isn't a disaster, because your photos themselves are in Immich. You would only have to connect and sort again, and decide again which photos may be played.

## Remove

This deletes the game and everything it kept. Nothing changes in Immich.

```sh
docker rm -f where-and-when
docker volume rm where-and-when
```

Then delete the game's key in Immich, under Account Settings > API Keys.

## Run it without Docker

It runs on Linux and macOS with [Node.js](https://nodejs.org) 24 or newer.

```sh
git clone https://github.com/NLBoa/where-and-when.git
cd where-and-when
npm install
npm run build
npm start
```

It keeps its files in the project folder. To keep them somewhere else, set `DATA_DIR`. See [Settings](settings.md).

On a Mac the game also uses Apple's own photo and language tools when it can, which makes sorting more careful and lets it understand a few more place names. The first time, macOS may ask whether `node` may find devices on your local network. Click **Allow**, or the game can't reach Immich.
