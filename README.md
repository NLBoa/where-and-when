# Where and When

<p align="center">
  <a href="docs/where-and-when.mp4"><img src="docs/images/video.webp" width="300" alt="The game in 37 seconds: a cub steals another cub’s points, photos come from an Immich library, and players guess where and when one was taken."></a><br>
  <a href="docs/where-and-when.mp4">Watch it with sound</a>
</p>

**A party game made from your own Immich photos.** A photo from your library comes up, and everyone takes turns guessing where and when it was taken. Get close and you score a little. Get it exactly right and you steal those points from whoever was close before you.

![Four players guess where a photo of a narrow street was taken. The country is solved, and the city and year are close enough to steal.](docs/images/tv-guessing.jpg)

- **Everyone plays on their own phone, tablet or computer.** Scan a code to join. There is no app to install and no account to make.
- **2 to 8 players, or just you.** One shared screen works too.
- **A TV is optional.** Turn on TV mode to show the game on a big screen.
- **Your photos stay at home.** The game only reads from Immich, and no photo goes to an online service.
- **Embarrassing photos stay out.** AI on your own server sets aside photos that look private, dark or blurry, and a person says yes to every photo before it is played.

## Try it


You need a computer or home server with Docker. To play with your own photos you also need [Immich](https://immich.app) 3.2 or newer.

1. Run this on the computer that has Docker:

   ```sh
   docker run -d --name where-and-when --restart unless-stopped -p 4790:4790 -v where-and-when:/data ghcr.io/nlboa/where-and-when
   ```

2. On another device in your home, open `http://<that computer's address>:4790`, such as `http://192.168.1.20:4790`.
3. Pick **Play alone** or **With a group**. The game comes with sample photos, so you can play right away.

Ready for your own photos? Pick **Use your photos** on the first page. It asks for a password you choose, the address of your Immich and a view-only key. [Connect Immich](docs/connect-immich.md) shows each step.

For Docker Compose, updates, backups and running it without Docker, see [Install](docs/install.md).

## How a game goes

1. **Join.** Scan the code, type your name, find your face and pick a hat. The photos will be of the people who join.
2. **Check a few photos.** Everyone keeps or tosses about 10, so nothing unwanted comes up.
3. **Guess.** You have 30 seconds to fill in any of country, city, year and month. Wrong boxes cost nothing.
4. **Steal.** Someone said Tivoli, and it was Rome? Say Rome and take their points.
5. **Win.** Once someone reaches the target, the highest score wins. Memory Lane then shows every photo again.

| Join | Check photos | Your turn | Between turns |
|---|---|---|---|
| ![The join page, with room code, name, face and hat](docs/images/phone-join.jpg) | ![A photo of a lake with the buttons TOSS and KEEP](docs/images/phone-check.jpg) | ![A photo with boxes for country, city, year and month](docs/images/phone-turn.jpg) | ![The page while someone else guesses, with everyone's points](docs/images/phone-waiting.jpg) |

The full rules are in [How to play](docs/how-to-play.md).

## Guides

| Guide | What is in it |
|---|---|
| [Install](docs/install.md) | Docker, Docker Compose, running from source, updating, backing up, removing |
| [Connect Immich](docs/connect-immich.md) | Making the key, sorting your photos, deciding what may be played |
| [How to play](docs/how-to-play.md) | Rules, points, hints, and the ways to play |
| [Settings](docs/settings.md) | Your own web address, Tailscale and other options |
| [Fix a problem](docs/troubleshooting.md) | What to do when something doesn't work |

## Privacy

- **Immich is only read.** The game refuses a key that can change or delete anything. It uses Immich's API and never touches its database.
- **Photos stay on your server.** Sorting runs there. The players' devices get a copy of each photo, at most 1,600 pixels, without its place, camera or file name. Only if you allow full-size downloads can players save the original after a game, and that file does say when and where it was taken.
- **The answer stays secret.** The place and date are only sent once they are solved or shown.
- **The key stays on the server.** It is never sent to a player's device.
- **It is made for your home network.** Anyone who can open the game can play it and see its photos, so don't put it on the open internet.

## Good to know

- Only photos with both a place and a date can be played. Pictures without GPS data are left out.
- There is one game at a time.
- For photos taken in the United States, players guess the state instead of the country. This can't be changed yet.
- The game is in English.
- There is no sound yet.

## Help and ideas

Found a bug or have an idea? Open an issue. [Contributing](CONTRIBUTING.md) says what to put in it, and how to run the code yourself.

## The story behind it

Where and When was inspired by my father, who loves to put up photos of our family from various times and ask us where and when each one was taken.

## Credits and license

The game is free to play, change and share, but not to sell. The [PolyForm Noncommercial license](LICENSE) has the exact terms. Town names and positions come from [GeoNames](https://www.geonames.org) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Everything else that comes with the game is listed in [Third-party parts](THIRD-PARTY.md).

Where and When is an independent project. It isn't made or endorsed by the Immich team.
