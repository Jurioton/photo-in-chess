// The password. Every part is encrypted on its own, so losing one game never harms the others.
// The key comes from the password with PBKDF2, and the parts are locked with AES-256-GCM, which also
// notices a wrong password or a changed game. Both are the Web Crypto versions built into Node and browsers.
//
// A locked part:  mark (3) | salt (16) | nonce (12) | encrypted part and its tag (+16) | checksum (2)
// The checksum needs no password. It tells a damaged game apart from a wrong password.
const { checksum } = require('./pack');

const MARK = [0x50, 0x43, 1], SALT = 16, NONCE = 12, START = MARK.length + SALT + NONCE, ROUNDS = 600000, SHORTEST = 8;

async function keyFrom(password, salt) {
  // The same letters can be stored in different ways on different systems; NFKC makes them equal.
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
function checkPassword(password) {
  if (!password) throw new Error('Enter a password first.');
  if ([...password].length < SHORTEST) throw new Error(`The password needs at least ${SHORTEST} characters.`);
}

// Gives a function that locks parts: [bytes] -> [bytes]. The same part comes out different every time.
async function makeLock(password) {
  checkPassword(password);
  const salt = crypto.getRandomValues(new Uint8Array(SALT)), key = await keyFrom(password, salt);
  return list => Promise.all(list.map(async bytes => {
    const nonce = crypto.getRandomValues(new Uint8Array(NONCE)), head = Uint8Array.from([...MARK, ...salt, ...nonce]);
    const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: head }, key, bytes));
    const all = Uint8Array.from([...head, ...body]), sum = checksum(all);
    return Uint8Array.from([...all, sum >> 8, sum & 255]);
  }));
}

const isLocked = bytes => bytes.length >= LOCK && MARK.every((v, i) => bytes[i] === v);
const saltOf = bytes => bytes.slice(MARK.length, MARK.length + SALT);

async function unlockParts(list, password) {      // [bytes with the same salt] -> [bytes, or null if it does not open]
  const key = await keyFrom(password, saltOf(list[0]));
  return Promise.all(list.map(async all => {
    const head = all.slice(0, START), iv = all.slice(MARK.length + SALT, START);
    try { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: head }, key, all.slice(START, -2))); } catch { return null; }
  }));
}

function shuffled(n) {                            // 0..n-1 in a random order
  const dice = crypto.getRandomValues(new Uint32Array(n));
  return Array.from({ length: n }, (_, i) => i).sort((a, b) => dice[a] - dice[b]);
}

const LOCK = START + 18;                          // how many bytes locking adds

module.exports = { LOCK, checkPassword, makeLock, isLocked, saltOf, unlockParts, shuffled };
