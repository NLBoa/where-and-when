# Connect Immich

The game needs two things: the address of your Immich, and a key that may only look at photos. You need Immich 3.2 or newer.

## 1. Make a view-only key

1. Open Immich and sign in with the account whose photos you want to play with.
2. Click your picture in the top right corner, then **Account Settings**, then **API Keys**.
3. Click **New API Key** and name it `Where and When`.
4. Tick only these four permissions:

   | Permission | What the game does with it |
   |---|---|
   | `asset.read` | Reads where and when each photo was taken |
   | `asset.view` | Gets the picture |
   | `person.read` | Reads the names of people in Immich |
   | `face.read` | Knows who is in which photo |

5. If players may save full-size photos in [Memory Lane](how-to-play.md#after-the-game), tick `asset.download` as well. Those are the original files, which hold the exact place they were taken.
6. Create the key and copy it. Immich shows it only once.

**The game refuses a key that can change anything.** If you left **all** ticked, make a new key with just the four above.

## 2. Connect

1. Open the game at `http://<address>:4790`, where `<address>` is the computer it runs on.
2. Pick **Use your photos**.
3. Choose a password for the photo library. Players don't need it.
4. Type the address you open Immich with, such as `http://192.168.1.20:2283`.
5. Paste the key and press **CONNECT**.

![The setup page, with boxes for a password, the Immich address and the key](images/setup.jpg)

If something is wrong, the page says what and how to fix it. [Fix a problem](troubleshooting.md#connecting-immich) explains the messages.

**Do this before you share the game's address.** Whoever opens this page first chooses the password.

The password keeps players away from your whole photo list. Only give it to people who may see all of those photos, and don't use one you use elsewhere: the game keeps it as readable text in its data folder. [Forgot it?](settings.md#the-library-password)

## 3. Let it sort

Sorting starts by itself, and you can close the page. You can play as soon as there are enough good photos, while it carries on.

To follow it, open the photo library at `http://<address>:4790/library`.

![The library page while photos are being checked](images/library.jpg)

- **Photos without a place or a date are left out.** The page says how many have both.
- **An AI model on your own server looks at the rest.** It holds back photos that look private, such as documents, bathrooms and hospitals, and photos that are too dark or blurry.
- **Near-identical photos count as one**, so a burst doesn't come up five times.
- A large library takes a while. You can press **PAUSE** and go on later.
- **Added new photos to Immich?** Press **CHECK AGAIN**. Only new and changed photos are looked at.

## 4. Decide what may be played

The library page has five groups:

| Group | What it means |
|---|---|
| **Needs a person** | The AI wasn't sure. Keep the good ones and toss the rest |
| **Ready** | Looks fine to the AI. Players still check these before a game |
| **Approved** | A person said yes, so these can be played |
| **Held back** | The AI or a person kept these out of games |
| **Tossed** | Never played. They are still in Immich |

You don't have to go through them. Before each game, every player checks about 10 photos, and **only photos a person has kept are ever played**. AI makes mistakes, so please don't skip that check.

You can change your mind about any photo at any time. Tossing a photo only takes it out of the game. The game can't delete anything in Immich.

## Name your people

Players pick their own face when they join, and the photos in the game are of them. That only works for people who have a name in Immich. Go to **Explore > People** in Immich and name the people you play with.

## Change or disconnect

- **Another address or key:** press **CHANGE** on the library page.
- **Disconnect:** delete the key in Immich. The game then can't see any new photos. To remove what it already copied, [remove the game](install.md#remove) and its data.
