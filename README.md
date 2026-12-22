<div align="center">

# ♞ Photo in chess games

**Lock a photo inside 128 legal chess games, then turn the games back into the photo with your password.**

[![License: BSD 2-Clause](https://img.shields.io/badge/license-BSD_2--Clause-7c1d2c)](LICENSE)
[![Node.js 20.9 or newer](https://img.shields.io/badge/Node.js-20.9_or_newer-1746c7)](https://nodejs.org)

<img src="docs/games-to-photo.gif" width="720" alt="A wall of small chess games. One by one, each game is replaced by its piece of the photo, until a cat's face is complete.">

*Each chess game holds one piece of the cat.*

[Start it](#start-it) · [How it works](#how-it-works) · [Results](#results) · [The four parts](#the-four-parts)

</div>

The photo is stored in the moves themselves. Each game is a normal `.pgn` file, and the app needs only the games and your password to rebuild the picture. Everything runs on your own computer, and your photos stay there.

## How it works

| 1. Resize | 2. Split | 3. Coloured ASCII | 4. Chess |
|:---:|:---:|:---:|:---:|
| <img src="docs/step-1-resize.jpg" alt="The cat photo"> | <img src="docs/step-2-split.png" alt="The cat photo cut into a grid of parts"> | <img src="docs/step-3-ascii.jpg" alt="The cat's eye drawn with coloured letters and symbols"> | <img src="docs/step-4-chess.png" alt="A chess position beside the first ten moves of the game 060.pgn"> |
| The longest side becomes 512 pixels, inside a square. | The square is cut into 128 numbered parts. | Each part is drawn with coloured characters, and its colours are compressed. | The characters and colours are encrypted with your password, then choose the moves of one game. |

At every turn, the app lists the moves it can play and uses the next bit of the encrypted picture to pick one. To get the photo back, it replays each game and works out which choice was made at every move.

### How the colours are compressed

Each part is stored in whichever of two ways keeps it closest to the photo for its size:

- **As waves**, like a JPEG. Every 8×8 block of colours is described as a few wave patterns. Colour is stored a little more coarsely than brightness, because eyes notice it less. This is best for photos.
- **Plainly**, colour by colour, each guessed from its neighbours. This is best for text and drawings.

When the photo is rebuilt, the faint edges between blocks are smoothed.

The moves follow the rules of chess, but they are chosen by the encrypted picture, so don't expect good chess. The files leave out the move numbers, which are optional in `.pgn` files, to save about a third of the space.

## Results

| Original, resized | Rebuilt from 128 games | Rebuilt with 5 games missing |
|:---:|:---:|:---:|
| <img src="docs/photo-before.png" alt="The resized cat photo"> | <img src="docs/photo-after.png" alt="The cat photo rebuilt from the games, almost the same"> | <img src="docs/photo-lost-games.png" alt="The rebuilt cat photo with five black rectangles"> |

Every game stands alone. If one is lost or damaged, only its own part goes blank, and the app tells you which game it was. (Games that were renamed are counted instead.)

| At the standard setting, "Best" | Sample cat photo | 11 photos tested |
|---|---:|---:|
| Likeness to the resized photo ([SSIM](https://en.wikipedia.org/wiki/Structural_similarity_index_measure)) | 99.4% | 98.1% to 99.4% |
| Size of the 128 games | 416 KB | 304 KB to 1.2 MB |
| Typical length of a game | 350 moves | 235 to about 1,230 moves |

You can choose less likeness for a smaller folder. For the cat, 98% takes 251 KB, 95% takes 169 KB and 90% takes 124 KB.

## Start it

1. Install [Node.js](https://nodejs.org), the LTS version (20.9 or newer).
2. Get the app: choose **Code → Download ZIP** at the top of this page and unzip it, or run

   ```sh
   git clone https://github.com/Jurioton/photo-in-chess.git
   ```

3. Start it from its folder:
   - **Windows:** double-click `start-windows.bat`. The page opens by itself; refresh it if it came up too early.
   - **Mac or Linux:** open a terminal in the folder and run `sh start-mac-linux.sh`.
4. If the page isn't open yet, go to <http://localhost:3000>.

The first start needs the internet to download one library (`sharp`, which opens image files). To stop the app, press Ctrl+C in its window.

> [!NOTE]
> The app has been tested on Linux. The Windows and Mac start steps haven't been tested yet, so please [open an issue](https://github.com/Jurioton/photo-in-chess/issues) if one gives you trouble.

## The four parts

<img src="docs/app.jpg" alt="Part 3 of the app: the cat in coloured ASCII, one part enlarged, and the chess game made from it">

Each part of the page works by itself with its own file, or uses the result of the part before it. After making the games, click any part of the picture to see its ASCII and play through its game.

| Part | You give | You get |
|---|---|---|
| **1. Resize** | a photo | a 512×512 PNG, such as `cat__451x300.png` |
| **2. Split** | that PNG | a .zip with 128 parts, `001.png` to `128.png` |
| **3. Make the games** | the parts, as a folder or .zip, and a new password | 128 games, `001.pgn` to `128.pgn` |
| **4. Retrieve** | the games, as a folder or .zip, and their password | the photo |

Part 3 saves the games in `games/<photo name>/` inside the app's folder. It never writes over an earlier folder. Keep the size in the file names from parts 1 and 2: it tells the next part where the black border is.

> [!IMPORTANT]
> A forgotten password can't be recovered, and without it the photo can't be rebuilt. Use a strong one: anyone who has the games can try passwords on their own computer for as long as they like. The page shows how strong your password is and can create a strong one for you. Save it somewhere safe.

## What the password protects

Each part is encrypted on its own with AES-256-GCM. The key is made from your password with PBKDF2 (SHA-256, 600,000 rounds). Both come from the Web Crypto tools built into Node.js and browsers.

The strength is estimated in the page itself with [zxcvbn](https://github.com/dropbox/zxcvbn) (MIT license), which knows common passwords, names, words and keyboard patterns. Your password never leaves your computer.

Knowing the order of the games doesn't help anyone without the password. The games are numbered in a random order, because the length of a game shows how much detail its part has.

Without the password, someone can still see the folder's name, which is the photo's name, so rename the folder if that matters. They can also see that there are 128 games and how long each one is. The `.png` files from parts 1 and 2 are not encrypted.

Folders made by earlier versions still open. Those made before the app had passwords open without one.

## What is where

```text
frontend/            the page
backend/server.js    the server and its addresses
backend/parts.js     the four parts, from files to files
backend/lib/         resizing, splitting, coloured ASCII, packing, the password and chess moves
shared/              chess rules, .zip files and the password strength library
docs/                the pictures on this page
```

To use another port, set `PORT` before starting. On Mac or Linux: `PORT=4000 npm start`.

## License

[BSD 2-Clause](LICENSE)
