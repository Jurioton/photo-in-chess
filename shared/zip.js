// Folders as .zip files: writes them uncompressed, reads stored or deflated ones.
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? n >>> 1 ^ 0xedb88320 : n >>> 1; return n >>> 0; });
const crc32 = bytes => { let c = 0xffffffff; for (const b of bytes) c = CRC[(c ^ b) & 255] ^ c >>> 8; return ~c >>> 0; };

function makeZip(files) {                         // [{ name, bytes }] -> Blob
  const body = [], index = []; let at = 0;
  const now = new Date(), time = now.getHours() << 11 | now.getMinutes() << 5, date = now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate();
  for (const { name, bytes } of files) {
    const n = new TextEncoder().encode(name), sum = crc32(bytes);
    const head = (size, start) => {
      const v = new DataView(new ArrayBuffer(size)); let o = start;
      for (const [len, val] of [[2, 20], [2, 0x800], [2, 0], [2, time], [2, date], [4, sum], [4, bytes.length], [4, bytes.length], [2, n.length]]) { len === 2 ? v.setUint16(o, val, true) : v.setUint32(o, val, true); o += len; }
      return v;
    };
    const local = head(30, 4); local.setUint32(0, 0x04034b50, true);
    const central = head(46, 6); central.setUint32(0, 0x02014b50, true); central.setUint16(4, 20, true); central.setUint32(42, at, true);
    body.push(local, n, bytes); index.push(central, n); at += 30 + n.length + bytes.length;
  }
  const size = index.reduce((s, x) => s + x.byteLength, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Blob([...body, ...index, end], { type: 'application/zip' });
}
async function readZip(buffer) {                  // ArrayBuffer -> [{ name, bytes }]
  const v = new DataView(buffer), out = []; let e = buffer.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('That .zip file can’t be read.');
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), n = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buffer, p + 46, n));
    const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = new Uint8Array(buffer, start, size);
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (name.endsWith('/')) continue;
    if (method === 0) out.push({ name, bytes: raw });
    else if (method === 8) out.push({ name, bytes: new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) });
  }
  return out;
}

// The server loads this file too.
if (typeof module !== 'undefined') module.exports = { makeZip, readZip };
