# Fix a problem

- [Opening the game](#opening-the-game)
- [Connecting Immich](#connecting-immich)
- [Photos](#photos)
- [During a game](#during-a-game)
- [Still stuck?](#still-stuck)

## Opening the game

**The page doesn't load at all.**
See whether the game is running with `docker ps`, and read its log with `docker logs where-and-when`. If it is running, a firewall may be blocking port 4790 on that computer.

**It stops right after it starts, or keeps starting again.**
The last lines of the log say why: a setting it can't use, a data folder it may not write in, or a full disk.

**It works on the server, but not on phones.**
Phones have to be on the same network. Guest Wi-Fi is often kept apart from the rest, and a VPN on the phone can get in the way too.

**The scan code opens a page that doesn't load.**
You probably opened the game with `localhost`. Open it by the computer's address instead, or set [`GAME_URL`](settings.md).

**It refuses my own web address.**
Add the name to `ALLOWED_HOSTS` or set `GAME_URL`. See [Settings](settings.md#your-own-web-address).

**It refuses people on Tailscale or another network.**
Add their network to `ALLOWED_VISITORS`. See [Settings](settings.md#tailscale).

## Connecting Immich

| The page says | What to do |
|---|---|
| **Could not reach Immich** | Open that address in a browser. If it works there, try the number address, such as `http://192.168.1.20:2283`. In Docker, `localhost` means the container itself, so it never works for Immich |
| **It took too long to answer** | Immich may have just started, or be busy with a big job. Wait a moment and try again |
| **Something answered, but it isn't Immich** | The address belongs to something else. Use the one you open Immich with, including its port, which is usually 2283 |
| **Sends visitors on to** another address | If that is a sign-in page, use Immich's own address on your network, such as `http://192.168.1.20:2283`. Otherwise type the address it names |
| **Doesn't trust the certificate** | Use Immich's `http://` address on your network |
| **Did not accept the key** | Copy the key again. Immich shows it only once, so you may need a new one |
| **Can do more than look at photos** | Make a new key with [only the permissions listed](connect-immich.md#1-make-a-view-only-key) |
| **Is missing a permission** | Edit the key in Immich, tick the ones it names, and try again |
| **Needs version 3.2 or newer** | Update Immich |

**I forgot the library password.**
[Settings](settings.md#the-library-password) says how to see or change it.

**Someone else has already chosen a password.**
Whoever opens the setup page first chooses it. If that wasn't you, see or change it the same way.

**On a Mac, it says it can't reach Immich, but a browser can.**
macOS may be blocking it. Open System Settings > Privacy & Security > Local Network and turn on `node`.

## Photos

**Most of my photos are missing.**
Only photos with both a place and a date can be played. The library page says how many you have. Photos sent through chat apps have usually lost their place. If you add places in Immich, press **CHECK AGAIN** on the library page.

**I can't find my face.**
Name yourself in Immich under Explore > People. People without a name don't show up.

**There aren't enough photos for a game.**
Let sorting go on for a while, and keep more photos in **Needs a person** and **Ready** on the library page. The host can also add photos of other people, or start with fewer.

**A photo came up that I never want to see again.**
When the answer is showing, the host can press the button to never show it again. You can also toss it on the library page.

**The place or date is wrong.**
The game uses what Immich says. Correct it there, then press **CHECK AGAIN**.

## During a game

**A player lost their connection.**
They can scan the code again, or open the game again on the same device. Their seat and points are kept.

**Someone else's old game is in the way.**
There is one game at a time. The host can end it, and a minute after everyone has left, anyone can set up a new one.

**The game disappeared after an update or restart.**
A game lives in memory only, so a restart ends it. Your photo decisions are kept.

## Still stuck?

Open an issue and include:

- what you did, what you expected and what happened
- how you run the game, such as Docker on Unraid
- your Immich version
- the end of the log: `docker logs --tail 50 where-and-when`

**Look through the log and any screenshot first.** Take out your key, your addresses, names and photos before you post them.
