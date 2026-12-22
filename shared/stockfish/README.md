# Stockfish

The computer player on the Play screen. These files are not covered by this project's own license:

- `stockfish-19-lite-single.js` and `stockfish-19-lite-single.wasm` are an unchanged copy of Stockfish.js 19.0.2, from the npm package [`stockfish`](https://www.npmjs.com/package/stockfish/v/19.0.2).
- They are Copyright © the Stockfish developers, Nathan Rugg and Chess.com, under the [GNU GPL version 3](Copying.txt).
- Their source code is at <https://github.com/nmrugg/stockfish.js/tree/v19.0.2>. A copy of it, `Stockfish-source.tar.gz`, is attached to every [release](https://github.com/Jurioton/photo-in-chess/releases) of the apps that include them.
- The small neural network inside the `.wasm` file is `nn-61e7af4bb97d.nnue`, by Chris Bao (sscg13), from <https://tests.stockfishchess.org/nns?network_name=nn-61e7af4bb97d>.

The apps run Stockfish as a separate program and only exchange lines of text with it, through [`opponent.js`](../opponent.js).
