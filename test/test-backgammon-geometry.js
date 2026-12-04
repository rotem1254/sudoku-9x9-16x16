/* =============================================================================
 * test/test-backgammon-geometry.js — הפריסה של לוח השש-בש
 * -----------------------------------------------------------------------------
 *     node test/test-backgammon-geometry.js
 *
 * טעות כאן לא מפילה כלום — היא מציירת אבן על הבר או נקודה מתחת לחברתה.
 * לכן נבדקות התכונות של הלוח עצמו, לכל גודל ובשני הכיוונים.
 * =========================================================================== */
'use strict';

const path = require('path');
require(path.join(__dirname, '..', 'js', 'backgammon', 'engine.js'));
require(path.join(__dirname, '..', 'js', 'backgammon', 'geometry.js'));

const BG = globalThis.Backgammon;
const Geo = globalThis.BackgammonGeometry;

let passed = 0;
let failed = 0;
const check = (name, cond) => {
  if (cond) { passed++; console.log('  ✓ ' + name); }
  else { failed++; console.log('  ✗ ' + name); }
};
const section = (t) => console.log('\n' + t);
const near = (a, b) => Math.abs(a - b) < 1e-9;

section('גודל היחידה');
{
  check('מוגבל מלמעלה (מסך ענק)', Geo.unit(false, 5000, 5000) === Geo.MAX_U);
  check('מוגבל מלמטה (מסך זעיר)', Geo.unit(false, 100, 100) === Geo.MIN_U);
  const u = Geo.unit(false, 360, 900);
  check('לאורך: רוחב קובע', u <= 360 / Geo.WU && u > 360 / Geo.WU - 0.25);
  check('מעוגל לרבע פיקסל', near(u * 4, Math.round(u * 4)));
  check('לאורך: גובה פנוי קטן לא מכווץ מתחת ל-250px', Geo.unit(false, 1000, 40) === Math.floor((250 / Geo.HU) * 4) / 4);
  check('לרוחב: הגובה כן קובע', Geo.unit(true, 1000, 300) === Math.floor((300 / Geo.HU) * 4) / 4);
  let fits = true;
  for (let w = 300; w <= 900; w += 7) {
    const L = Geo.layout(Geo.unit(false, w, 2000), false);
    if (L.W > w + 1 && L.u > Geo.MIN_U) fits = false;
  }
  check('הלוח לא רחב מהמקום הפנוי (300..900px)', fits);
}

for (const mirror of [false, true]) {
  section(mirror ? 'לוח הפוך' : 'לוח רגיל');
  const G = Geo.layout(31.25, mirror);
  const xs = [];
  const seen = new Set();
  let rows = true;
  for (let i = 0; i < 24; i++) {
    const { k, top } = Geo.ptCol(i, mirror);
    seen.add(k + (top ? 't' : 'b'));
    if (top !== i >= 12) rows = false;
    xs[i] = Geo.colX(G, k);
  }
  check('24 נקודות ב-24 מקומות שונים', seen.size === 24);
  check('0..11 למטה, 12..23 למעלה', rows);

  const bar = Geo.barX(G);
  const overlap = xs.some((x) => x < bar + G.u && x + G.u > bar);
  check('אף נקודה לא על הבר', !overlap);
  const cols = Array.from({ length: 12 }, (_, k) => Geo.colX(G, k));
  check('12 עמודות, אף אחת לא חופפת לשכנתה', cols.length === 12 && cols.every((x, j) => j === 0 || x - cols[j - 1] >= G.u - 1e-9));
  check('הבר בדיוק בין העמודה השישית לשביעית', near(bar, cols[5] + G.u) && near(cols[6], bar + G.u));

  const inside = xs.every((x) => x >= 0 && x + G.u <= G.W + 1e-9) && G.trayX >= 0 && G.trayX + G.u <= G.W + 1e-9;
  check('נקודות ומגש בתוך רוחב הלוח', inside);
  const trayHit = Math.min(...xs) < G.trayX + G.u && Math.max(...xs) + G.u > G.trayX &&
    xs.some((x) => x < G.trayX + G.u && x + G.u > G.trayX);
  check('המגש לא חופף לנקודה', !trayHit);
  check(mirror ? 'המגש משמאל' : 'המגש מימין', mirror ? G.trayX < Math.min(...xs) : G.trayX > Math.max(...xs));
  check('נקודה 1 ' + (mirror ? 'בשמאל' : 'בימין') + ' התחתון',
    mirror ? xs[0] === Math.min(...xs) : xs[0] === Math.max(...xs));
  check('חצי עליון ותחתון לא נוגעים', G.ft + G.ptH < G.mid && G.fb - G.ptH > G.mid);
}

section('אינדקס ↔ אזור מגע');
{
  let ok = true;
  for (const side of [0, 1]) {
    for (let i = 0; i < 24; i++) {
      const loc = Geo.locOf(side, i);
      if (Geo.idxOf(side, loc) !== i) ok = false;
    }
  }
  check('הפיך לכל הנקודות, לשני הצדדים', ok);
  check('נקודה 0 של צד 1 היא p23', Geo.locOf(1, 0) === 'p23');
  check('בר ומגש לכל צד', Geo.locOf(0, BG.BAR) === 'b0' && Geo.locOf(1, BG.OFF) === 'f1');
  check('אזורי בר ומגש חוזרים לקבועי המנוע', Geo.idxOf(1, 'bar') === BG.BAR && Geo.idxOf(0, 'off') === BG.OFF);
}

console.log(`\n${passed} עברו, ${failed} נכשלו`);
process.exit(failed ? 1 : 0);
