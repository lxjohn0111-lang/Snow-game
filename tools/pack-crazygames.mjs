// Packs the CrazyGames build (dist/) into ONE self-contained index.html (JS, CSS and the font
// inlined; only the CrazyGames SDK script stays external, as CrazyGames requires) and zips it:
//   crazygames-upload/cold-case-crew-crazygames.zip  ->  index.html (nothing else)
// Run: npm run pack:crazygames
import fs from 'fs';
import zlib from 'zlib';

const OUT = 'crazygames-upload';
fs.mkdirSync(OUT, { recursive: true });

let html = fs.readFileSync('dist/index.html', 'utf8');
let css = fs.readFileSync('dist/style.css', 'utf8');
let js = fs.readFileSync('dist/game.js', 'utf8');

// fonts -> data URLs
css = css.replace(/url\(['"]?(fonts\/[^'")]+)['"]?\)/g, (m, f) => {
  const b = fs.readFileSync('dist/' + f).toString('base64');
  const type = f.endsWith('.woff2') ? 'font/woff2' : 'font/woff';
  return `url(data:${type};base64,${b})`;
});
if (/url\((?!data:)/.test(css)) throw new Error('style.css still references an external file');
// a script body must not close its own tag
js = js.replace(/<\/script/gi, '<\\/script');

html = html
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${css}\n</style>`)
  .replace('<script src="game.js"></script>', () => `<script>\n${js}\n</script>`);
if (html.includes('href="style.css"') || html.includes('src="game.js"')) throw new Error('inlining failed');

// ---- minimal zip writer (deflate), so packing needs no extra tools ----
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) {
  const parts = [], central = []; let off = 0;
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const [name, data] of files) {
    const nm = Buffer.from(name), comp = zlib.deflateRawSync(data, { level: 9 }), crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0, 6); lh.writeUInt16LE(8, 8); lh.writeUInt16LE(time, 10); lh.writeUInt16LE(date, 12);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nm.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0, 8); ch.writeUInt16LE(8, 10); ch.writeUInt16LE(time, 12); ch.writeUInt16LE(date, 14);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, nm, comp); central.push(ch, nm); off += 30 + nm.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}
const z = zip([['index.html', Buffer.from(html)]]);
fs.writeFileSync(OUT + '/cold-case-crew-crazygames.zip', z);
console.log(`index.html ${(html.length / 1024).toFixed(0)} KB -> ${OUT}/cold-case-crew-crazygames.zip ${(z.length / 1024).toFixed(0)} KB`);
