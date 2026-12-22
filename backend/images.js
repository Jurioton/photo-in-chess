// Reading and writing image files. Everything else in the backend works on plain RGB bytes.
const sharp = require('sharp');

async function decode(buffer) {                   // any photo -> { w, h, px }, upright, on white
  try {
    const { data, info } = await sharp(buffer).rotate().resize(4096, 4096, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#fff' }).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return { w: info.width, h: info.height, px: new Uint8Array(data) };
  } catch { throw new Error('That image can’t be opened. Try a JPG or PNG.'); }
}
const encode = (w, h, px) => sharp(px, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();

module.exports = { decode, encode };
