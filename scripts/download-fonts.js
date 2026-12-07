/* Downloads the free (OFL) Noto Sans Devanagari font used for Hindi PDF receipts into public/fonts/.
   If the download fails, get it manually from https://fonts.google.com/noto/specimen/Noto+Sans+Devanagari
   and save NotoSansDevanagari-Regular.ttf (and optionally -Bold.ttf) in public/fonts/. */
const fs = require('fs'); const path = require('path');
const dir = path.join(__dirname, '..', 'public', 'fonts'); fs.mkdirSync(dir, { recursive: true });
const base = ['https://raw.githubusercontent.com/notofonts/devanagari/main/fonts/NotoSansDevanagari/googlefonts/ttf/', 'https://github.com/notofonts/devanagari/raw/main/fonts/NotoSansDevanagari/googlefonts/ttf/'];
const isFont = (b) => b.length > 1000 && (b.readUInt32BE(0) === 0x00010000 || b.slice(0, 4).toString() === 'true' || b.slice(0, 4).toString() === 'OTTO');
(async () => {
  let okAny = false;
  for (const f of ['NotoSansDevanagari-Regular.ttf', 'NotoSansDevanagari-Bold.ttf']) {
    let done = false;
    for (const b of base) {
      try { const r = await fetch(b + f); if (!r.ok) continue; const buf = Buffer.from(await r.arrayBuffer()); if (!isFont(buf)) continue; fs.writeFileSync(path.join(dir, f), buf); console.log('Saved', f); done = true; okAny = okAny || f.includes('Regular'); break; } catch (e) { /* try next */ }
    }
    if (!done) console.log('Could not download', f);
  }
  if (!okAny) { console.error('\nDownload failed. Please download Noto Sans Devanagari manually (see comment at top of this script) and place the .ttf in public/fonts/.'); process.exit(1); }
})();
