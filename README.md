# Photo in chess games

Turns a photo into a folder of 128 chess games, and turns that folder back into the photo.

## Start it

1. Install [Node.js](https://nodejs.org), the LTS version (20.9 or newer).
2. Unzip this folder and start the app:
   - **Windows:** double-click `start-windows.bat`. The page opens by itself; refresh it if it came up too early.
   - **Mac or Linux:** open a terminal in this folder and run `sh start-mac-linux.sh`.
3. If the page isn't open yet, go to http://localhost:3000 in your browser.

The first start needs the internet to download one library (`sharp`, which opens image files).
To stop the app, press Ctrl+C in its window.

## The four parts

Each part works by itself with its own file, or uses the result of the part before it.

| Part | You give | You get |
|---|---|---|
| 1 Resize | a photo | a 512×512 PNG, such as `cat__512x341.png` |
| 2 Split | that PNG | a .zip with 128 parts, `001.png` to `128.png` |
| 3 Make the games | the parts, as a folder or .zip | 128 games, `001.pgn` to `128.pgn` |
| 4 Retrieve | the games, as a folder or .zip | the photo |

Part 3 saves the games in `games/<photo name>/` inside this folder. It never writes over an earlier folder.
Keep the size in the file names from parts 1 and 2: it tells the next part where the black border is.

There is no password, so anyone who has this app and the folder of games can get the photo back.

## What is where

- `frontend/`: the page
- `backend/server.js`: the server and its addresses
- `backend/parts.js`: the four parts, from files to files
- `backend/lib/`: resizing, splitting, coloured ASCII, packing and chess moves
- `shared/`: chess rules and .zip files, used by both sides

To use another port, set `PORT` before starting, for example `PORT=4000 npm start`.
