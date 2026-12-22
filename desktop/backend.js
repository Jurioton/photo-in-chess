// Runs the backend beside the window, so the window stays smooth while games are made.
require('../backend/server').start(0).then(
  port => process.parentPort.postMessage({ port }),
  e => process.parentPort.postMessage({ error: e.message }));
