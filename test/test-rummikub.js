/* =============================================================================
 * test/test-rummikub.js — בדיקות למנוע רמי קוב
 * -----------------------------------------------------------------------------
 *     node test/test-rummikub.js
 * =========================================================================== */
'use strict';

const path = require('path');
require(path.join(__dirname, '..', 'js', 'rummikub', 'engine.js'));
require(path.join(__dirname, '..', 'js', 'rummikub', 'solver.js'));
require(path.join(__dirname, '..', 'js', 'rummikub', 'ai.js'));
require(path.join(__dirname, '..', 'js', 'rummikub', 'moves.js'));
require(path.join(__dirname, '..', 'js', 'rummikub', 'match.js'));
require(path.join(__dirname, '..', 'js', 'rummikub', 'rack-layout.js'));

const Rummikub = globalThis.Rummikub;
const T = globalThis.RummikubTiles;
const AI = globalThis.RummikubAI;

let passed = 0;
let failed = 0;
const check = (name, cond) => {
  if (cond) { passed++; console.log('  ✓ ' + name); }
  else { failed++; console.log('  ✗ ' + name); }
};
const section = (t) => console.log('\n' + t);

/** קיצור: אבן לפי צבע ומספר. c=0 שחור, 1 אדום, 2 כחול, 3 כתום. */
const t = (c, n, copy) => T.makeTile(c, n, copy);
const J = T.JOKER;

/* --------------------------------------------------------------------- */

section('אבנים וחפיסה');

const deck = T.fullDeck();
check('106 אבנים בחפיסה', deck.length === 106);
check('2 ג\'וקרים', deck.filter(T.isJoker).length === 2);
check('104 אבנים ממוספרות', deck.filter((x) => !T.isJoker(x)).length === 104);

const numbered = deck.filter((x) => !T.isJoker(x));
check('כל אבן ממוספרת ייחודית', new Set(numbered).size === 104);

// שני עותקים מכל שילוב צבע+מספר
let pairsOk = true;
for (let c = 0; c < 4; c++) {
  for (let n = 1; n <= 13; n++) {
    const found = numbered.filter((x) => T.tileColorIndex(x) === c && T.tileNumber(x) === n);
    if (found.length !== 2) pairsOk = false;
  }
}
check('שני עותקים לכל צבע+מספר', pairsOk);

check('פענוח אבן',
  T.tileColor(t(1, 7)) === 'red' && T.tileNumber(t(1, 7)) === 7 &&
  T.tileColor(t(3, 13)) === 'orange' && T.tileNumber(t(3, 13)) === 13);
check('שני העותקים נבדלים זה מזה', t(0, 5, 0) !== t(0, 5, 1));
check('לשני העותקים אותו צבע ומספר',
  T.tileNumber(t(0, 5, 0)) === T.tileNumber(t(0, 5, 1)) &&
  T.tileColor(t(0, 5, 0)) === T.tileColor(t(0, 5, 1)));
check('תווית ג\'וקר', T.tileLabel(J) === '★' && T.tileLabel(t(2, 9)) === '9');

/* --------------------------------------------------------------------- */

section('קבוצה — אותו מספר, צבעים שונים');

check('שלושה צבעים שונים', T.isGroup([t(0, 7), t(1, 7), t(2, 7)]));
check('ארבעה צבעים שונים', T.isGroup([t(0, 7), t(1, 7), t(2, 7), t(3, 7)]));
check('שתי אבנים — קצר מדי', !T.isGroup([t(0, 7), t(1, 7)]));
check('חמש אבנים — ארוך מדי (רק 4 צבעים)',
  !T.isGroup([t(0, 7), t(1, 7), t(2, 7), t(3, 7), t(0, 7, 1)]));
check('צבע כפול — פסול', !T.isGroup([t(0, 7), t(0, 7, 1), t(1, 7)]));
check('מספרים שונים — פסול', !T.isGroup([t(0, 7), t(1, 8), t(2, 7)]));
check('קבוצה עם ג\'וקר', T.isGroup([t(0, 9), t(1, 9), J]));
check('קבוצה של 4 עם ג\'וקר', T.isGroup([t(0, 9), t(1, 9), t(2, 9), J]));
check('ג\'וקר בלי מקום לצבע — פסול',
  !T.isGroup([t(0, 9), t(1, 9), t(2, 9), t(3, 9), J]));
check('שני ג\'וקרים בקבוצה', T.isGroup([t(0, 4), J, J]));
check('ג\'וקרים בלבד — אינו צירוף', !T.isGroup([J, J]));

/* --------------------------------------------------------------------- */

section('סדרה — אותו צבע, מספרים עוקבים');

check('שלושה עוקבים', T.isRun([t(2, 4), t(2, 5), t(2, 6)]));
check('סדרה ארוכה', T.isRun([t(1, 1), t(1, 2), t(1, 3), t(1, 4), t(1, 5)]));
check('סדר קלט לא ממוין עדיין תקין', T.isRun([t(2, 6), t(2, 4), t(2, 5)]));
check('שתי אבנים — קצר מדי', !T.isRun([t(2, 4), t(2, 5)]));
check('צבעים מעורבים — פסול', !T.isRun([t(2, 4), t(1, 5), t(2, 6)]));
check('פער בלי ג\'וקר — פסול', !T.isRun([t(2, 4), t(2, 6), t(2, 7)]));
check('אותה אבן פעמיים — פסול', !T.isRun([t(2, 4), t(2, 4, 1), t(2, 5)]));

check('ג\'וקר סוגר פער באמצע', T.isRun([t(2, 4), J, t(2, 6)]));
check('ג\'וקר בקצה', T.isRun([t(2, 4), t(2, 5), J]));
check('שני ג\'וקרים בשני פערים', T.isRun([t(2, 3), J, t(2, 5), J, t(2, 7)]));
// 12,13 + שני ג'וקרים = 10-11-12-13, הג'וקרים יורדים למטה
check("ג'וקרים בקצה יורדים למטה כשאין מקום למעלה",
  T.isRun([t(2, 12), t(2, 13), J, J]));
check("פער גדול מדי לג'וקר אחד — פסול", !T.isRun([t(2, 1), t(2, 13), J]));
check('סדרה ארוכה מ-13 — פסול',
  !T.isRun([1,2,3,4,5,6,7,8,9,10,11,12,13].map((n) => t(2, n)).concat([J])));
check('12-13 עם ג\'וקר אחד למטה', T.isRun([t(2, 12), t(2, 13), J]));
check('1-2-3 חוקי', T.isRun([t(0, 1), t(0, 2), t(0, 3)]));
check('13 לא מתחבר ל-1', !T.isRun([t(0, 12), t(0, 13), t(0, 1)]));

/* --------------------------------------------------------------------- */

section('ניקוד צירוף');

check('קבוצה 7×3 = 21', T.setValue([t(0, 7), t(1, 7), t(2, 7)]) === 21);
check('קבוצה 10×4 = 40', T.setValue([t(0, 10), t(1, 10), t(2, 10), t(3, 10)]) === 40);
check('קבוצה עם ג\'וקר: 9×3 = 27', T.setValue([t(0, 9), t(1, 9), J]) === 27);
check('סדרה 4+5+6 = 15', T.setValue([t(2, 4), t(2, 5), t(2, 6)]) === 15);
check('סדרה עם ג\'וקר בפער: 4+5+6 = 15', T.setValue([t(2, 4), J, t(2, 6)]) === 15);
check('סדרה 11+12+13 = 36', T.setValue([t(1, 11), t(1, 12), t(1, 13)]) === 36);
check('צירוף פסול = 0', T.setValue([t(0, 3), t(1, 8)]) === 0);

// ג'וקר בקצה נדחף כלפי מעלה, כי זה שווה יותר
check('ג\'וקר בקצה נספר בערך הגבוה: 5+6+7 = 18',
  T.setValue([t(2, 5), t(2, 6), J]) === 18);

check('קנס יד: ג\'וקר שווה 30',
  T.rackValue([J, t(0, 5), t(1, 3)]) === 38);

/* --------------------------------------------------------------------- */

section('אימות השולחן');

const goodTable = [
  [t(0, 7), t(1, 7), t(2, 7)],
  [t(2, 4), t(2, 5), t(2, 6)],
];
check('שולחן תקין', T.validateTable(goodTable).ok);

const badTable = [
  [t(0, 7), t(1, 7), t(2, 7)],
  [t(2, 4), t(2, 6)],
];
const bad = T.validateTable(badTable);
check('שולחן עם צירוף פסול נתפס', !bad.ok && bad.badIndex === 1);

/* --------------------------------------------------------------------- */

section('חלוקה');

const g = new Rummikub({ seed: 42, players: 4 });
check('4 מגשים של 14 אבנים',
  g.racks.length === 4 && g.racks.every((r) => r.length === 14));
check('הבריכה מחזיקה את השאר', g.pool.length === 106 - 4 * 14);
check('השולחן ריק', g.table.length === 0);
check('אף אחד עוד לא פתח', g.melded.every((m) => m === false));

const allTiles = [].concat(...g.racks, g.pool, ...g.table);
check('כל 106 האבנים מחולקות', allTiles.length === 106);
check('אותו seed מחלק אותה חלוקה',
  JSON.stringify(new Rummikub({ seed: 7 }).racks) ===
  JSON.stringify(new Rummikub({ seed: 7 }).racks));
check('מספר שחקנים נכפה לטווח 2..4',
  new Rummikub({ seed: 1, players: 9 }).playerCount === 4 &&
  new Rummikub({ seed: 1, players: 1 }).playerCount === 2);

/* --------------------------------------------------------------------- */

section('חוק הפתיחה (30 נקודות)');

/** בונה משחק שבו יד השחקן הראשון ידועה מראש. */
function staged(rack0, table) {
  const game = new Rummikub({ seed: 3, players: 2 });
  const used = rack0.concat(...(table || []));
  const rest = T.fullDeck().filter((x) => {
    const i = used.indexOf(x);
    if (i >= 0) { used.splice(i, 1); return false; }
    return true;
  });
  game.racks[0] = rack0.slice();
  game.racks[1] = rest.splice(0, 14);
  game.table = (table || []).map((s) => s.slice());
  game.pool = rest;
  game.turn = 0;
  game.melded = [false, false];
  return game;
}

// 11+12+13 = 36 -> פתיחה חוקית
const openOk = staged([t(1, 11), t(1, 12), t(1, 13), t(0, 2), t(3, 5)]);
const r1 = openOk.commitTurn(
  [[t(1, 11), t(1, 12), t(1, 13)]],
  [t(0, 2), t(3, 5)]
);
check('פתיחה של 36 מתקבלת', r1.ok);
check('השחקן סומן כמי שפתח', openOk.melded[0] === true);
check('התור עבר', openOk.turn === 1);

// 1+2+3 = 6 -> נמוך מדי
const openLow = staged([t(1, 1), t(1, 2), t(1, 3), t(0, 2), t(3, 5)]);
const r2 = openLow.commitTurn([[t(1, 1), t(1, 2), t(1, 3)]], [t(0, 2), t(3, 5)]);
check('פתיחה של 6 נדחית', !r2.ok && r2.reason === 'meld-too-low');
check('אחרי דחייה השחקן עדיין לא פתח', openLow.melded[0] === false);
check('אחרי דחייה השולחן לא השתנה', openLow.table.length === 0);

// אסור להיעזר באבנים שכבר על השולחן בפתיחה
const existing = [[t(0, 7), t(1, 7), t(2, 7)]];
const leaning = staged([t(3, 7), t(0, 2), t(3, 5)], existing);
const r3 = leaning.commitTurn(
  [[t(0, 7), t(1, 7), t(2, 7), t(3, 7)]],
  [t(0, 2), t(3, 5)]
);
check('פתיחה שנשענת על השולחן נדחית',
  !r3.ok && (r3.reason === 'meld-too-low' || r3.reason === 'meld-touches-table'));

// אחרי שפתח — מותר להשתמש בשולחן
const after = staged([t(3, 7), t(0, 2)], existing);
after.melded = [true, false];
const r4 = after.commitTurn([[t(0, 7), t(1, 7), t(2, 7), t(3, 7)]], [t(0, 2)]);
check('אחרי פתיחה מותר להוסיף לצירוף קיים', r4.ok);

/* --------------------------------------------------------------------- */

section('שלמות התור');

const cheat = staged([t(1, 11), t(1, 12), t(1, 13), t(0, 2)]);
// מנסים להמציא אבן שלא הייתה ביד
const r5 = cheat.commitTurn([[t(1, 11), t(1, 12), t(1, 13)], [t(2, 5), t(2, 6), t(2, 7)]], [t(0, 2)]);
check('אבנים שלא היו ביד נדחות', !r5.ok && r5.reason === 'tiles-mismatch');

const r6 = cheat.commitTurn([[t(1, 11), t(1, 12)]], [t(1, 13), t(0, 2)]);
check('צירוף פסול על השולחן נדחה', !r6.ok && r6.reason === 'invalid-set');

const r7 = cheat.commitTurn([], [t(1, 11), t(1, 12), t(1, 13), t(0, 2)]);
check('תור בלי הנחה נדחה', !r7.ok && r7.reason === 'nothing-placed');

/* --------------------------------------------------------------------- */

section('משיכה וסיום');

const dr = new Rummikub({ seed: 11, players: 2 });
const poolBefore = dr.pool.length;
const rackBefore = dr.racks[0].length;
const d = dr.drawTile();
check('משיכה מוסיפה אבן ליד',
  d.ok && dr.racks[0].length === rackBefore + 1 && dr.pool.length === poolBefore - 1);
check('משיכה מעבירה תור', dr.turn === 1);

const empty = new Rummikub({ seed: 12, players: 2 });
empty.pool = [];
const d2 = empty.drawTile();
check('בריכה ריקה — התור עובר בלי משיכה', d2.ok && d2.empty && empty.turn === 1);

// ניצחון: מרוקנים את היד
const win = staged([t(1, 11), t(1, 12), t(1, 13)]);
const rw = win.commitTurn([[t(1, 11), t(1, 12), t(1, 13)]], []);
check('ריקון היד מסיים את המשחק', rw.ok && rw.won && win.finished && win.winner === 0);

const scores = win.finalScores();
check('המנצח מקבל את סכום הקנסות',
  scores[0] === T.rackValue(win.racks[1]) && scores[1] === -T.rackValue(win.racks[1]));

/* --------------------------------------------------------------------- */

section('שמירה ושחזור');

const sv = new Rummikub({ seed: 99, players: 3 });
sv.drawTile();
const round = Rummikub.deserialize(JSON.parse(JSON.stringify(sv.serialize())));
check('סריאליזציה שומרת על המצב',
  round &&
  JSON.stringify(round.racks) === JSON.stringify(sv.racks) &&
  JSON.stringify(round.pool) === JSON.stringify(sv.pool) &&
  round.turn === sv.turn && round.playerCount === 3);
check('מצב פגום מוחזר כ-null', Rummikub.deserialize({ junk: 1 }) === null);

/* --------------------------------------------------------------------- */

section('שלמות אחרי סדרת משיכות');

let intact = true;
for (let trial = 0; trial < 20; trial++) {
  const game = new Rummikub({ seed: trial * 13 + 5, players: 4 });
  for (let i = 0; i < 60; i++) {
    game.drawTile();
    const tiles = [].concat(...game.racks, game.pool, ...game.table);
    if (tiles.length !== 106) { intact = false; break; }
  }
  if (!intact) break;
}
check('106 אבנים נשמרות לאורך 20 משחקים', intact);

/* --------------------------------------------------------------------- */

section('מסירות ותיקו');

const stale = new Rummikub({ seed: 4, players: 2 });
stale.pool = [];
stale.drawTile();
check('מסירה ראשונה אינה מסיימת', !stale.finished && stale.passes === 1);
stale.drawTile();
check('כשכל השחקנים מסרו — המשחק נגמר', stale.finished && stale.passes >= 2);
check('מנצח התיקו הוא בעל היד הזולה',
  T.rackValue(stale.racks[stale.winner]) ===
  Math.min(...stale.racks.map((r) => T.rackValue(r))));

const notStale = new Rummikub({ seed: 4, players: 2 });
notStale.drawTile();
check('משיכה אמיתית מאפסת את מונה המסירות', notStale.passes === 0);

/* --------------------------------------------------------------------- */

section('היריב הממוחשב');

const perfect = [t(0,7), t(1,7), t(2,7), t(2,4), t(2,5), t(2,6)];
const pk = AI.bestPacking(perfect);
check('פתרן מוצא את שני הצירופים', pk.used === 6 && pk.sets.length === 2);
check('הערך מחושב נכון (21+15)', pk.value === 36);

const junk = [t(0,1), t(1,4), t(2,9), t(3,12)];
check('יד בלי צירוף — אין מה להניח', AI.bestPacking(junk).used === 0);

const low = [t(0,1), t(1,1), t(2,1)];
check('פתרון מתחת לסף הפתיחה נדחה',
  AI.bestPacking(low, { minValue: 30 }).sets.length === 0);
check('אותו פתרון מתקבל בלי סף', AI.bestPacking(low).used === 3);

const ext = AI.extendTable([[t(0,7), t(1,7), t(2,7)]], [t(3,7), t(0,2)]);
check('extendTable מוסיף צבע רביעי',
  ext.placed.length === 1 && ext.table[0].length === 4 && ext.rack.length === 1);
check('extendTable אינו נוגע במה שלא מתאים', ext.rack[0] === t(0,2));

const bigRack = new Rummikub({ seed: 5, players: 2 });
for (let i = 0; i < 20; i++) bigRack.racks[0].push(bigRack.pool.pop());
const tAI = Date.now();
AI.bestPacking(bigRack.racks[0]);
const aiMs = Date.now() - tAI;
check(`פתרן על יד של ${bigRack.racks[0].length} אבנים ב-${aiMs}ms`, aiMs < 500);

/* --------------------------------------------------------------------- */

section('משחקים מלאים בין יריבים');

let finished = 0;
let integrity = true;
let legalTables = true;
let maxTurns = 0;

for (let s = 0; s < 25; s++) {
  const game = new Rummikub({ seed: s * 31 + 11, players: s % 3 === 0 ? 3 : 2 });
  let turns = 0;
  while (!game.finished && turns < 500) { AI.playTurn(game); turns++; }
  maxTurns = Math.max(maxTurns, turns);
  if (game.finished) finished++;

  const tiles = [].concat(...game.racks, game.pool, ...game.table);
  if (tiles.length !== 106) integrity = false;
  if (tiles.filter((x) => T.isJoker(x)).length !== 2) integrity = false;
  if (new Set(tiles.filter((x) => !T.isJoker(x))).size !== 104) integrity = false;
  if (!T.validateTable(game.table).ok) legalTables = false;
}

check(`כל 25 המשחקים הסתיימו (מקס ${maxTurns} תורות)`, finished === 25);
check('106 אבנים נשמרות בכל משחק', integrity);
check('השולחן נשאר חוקי לאורך כל משחק', legalTables);

/* --------------------------------------------------------------------- */

section("חוקי הג'וקר");

// מה הג'וקר מייצג
check("בסדרה הג'וקר מייצג אבן אחת ויחידה", (() => {
  const s = T.jokerSubstitutes([t(2, 5), J, t(2, 7)]);
  return s.length === 1 && s[0].length === 1 && s[0][0].color === 2 && s[0][0].number === 6;
})());
check("ג'וקר בקצה סדרה מייצג את המספר הגבוה", (() => {
  const s = T.jokerSubstitutes([t(2, 5), t(2, 6), J]);
  return s[0][0].number === 7;
})());
check("בקבוצה הג'וקר יכול להיות כל צבע חסר", (() => {
  const s = T.jokerSubstitutes([t(0, 7), t(1, 7), J]);
  return s.length === 1 && s[0].length === 2 && s[0].every((x) => x.number === 7);
})());
check("צירוף בלי ג'וקר מחזיר רשימה ריקה",
  T.jokerSubstitutes([t(0, 7), t(1, 7), t(2, 7)]).length === 0);

/** משחק שבו היד, השולחן והבריכה ידועים מראש. */
function stagedTable(rack0, table, rules) {
  const game = new Rummikub({ seed: 11, players: 2, rules: rules });
  const used = rack0.concat(...table);
  const pool = [];
  const counts = {};
  used.forEach((x) => { counts[x] = (counts[x] || 0) + 1; });
  for (const x of T.fullDeck()) {
    if (counts[x] > 0) counts[x]--;
    else pool.push(x);
  }
  game.racks[0] = rack0.slice();
  game.racks[1] = pool.splice(0, 14);
  game.table = table.map((s) => s.slice());
  game.pool = pool;
  game.turn = 0;
  game.melded = [true, true]; // שניהם כבר פתחו, כדי לבודד את חוק הג'וקר
  return game;
}

// מותר להוסיף לצירוף עם ג'וקר
{
  const g = stagedTable([t(2, 8), t(0, 1)], [[t(2, 5), J, t(2, 7)]]);
  const r = g.commitTurn([[t(2, 5), J, t(2, 7), t(2, 8)]], [t(0, 1)]);
  check("מותר להוסיף אבן לצירוף שיש בו ג'וקר", r.ok);
}

// אסור לפרק צירוף עם ג'וקר
{
  const g = stagedTable(
    [t(1, 5), t(1, 6), t(0, 1)],
    [[t(2, 5), J, t(2, 7)], [t(0, 9), t(1, 9), t(2, 9)]]
  );
  // מנסה לגנוב את ה-7 הכחול לצירוף אחר, ולהשאיר את הג'וקר עם שתי אבנים
  const r = g.commitTurn(
    [[t(2, 5), J, t(2, 7)].slice(0, 2).concat([t(0, 1)]), [t(0, 9), t(1, 9), t(2, 9)]],
    [t(1, 5), t(1, 6)]
  );
  check("אסור לקחת אבן מצירוף שיש בו ג'וקר", !r.ok);
}

// אסור להחזיר ג'וקר ליד
{
  const g = stagedTable([t(2, 6), t(0, 1)], [[t(2, 5), J, t(2, 7)]]);
  const r = g.commitTurn([[t(2, 5), t(2, 6), t(2, 7)]], [J, t(0, 1)]);
  check("אסור להחזיר ג'וקר מהשולחן ליד",
    !r.ok && r.reason === 'table-to-rack');
}

// מותר להחליף ג'וקר באבן שהוא מייצג, ולשלב אותו מיד בצירוף אחר
{
  const g = stagedTable(
    [t(2, 6), t(0, 11), t(1, 11)],
    [[t(2, 5), J, t(2, 7)]]
  );
  const r = g.commitTurn(
    [[t(2, 5), t(2, 6), t(2, 7)], [t(0, 11), t(1, 11), J]],
    []
  );
  check("מותר להחליף ג'וקר באבן שהוא מייצג ולשלב אותו מחדש", r.ok);
  check('ההחלפה סיימה את המשחק כי המגש התרוקן', r.won === true);
}

// אבל לא באבן הלא נכונה
{
  const g = stagedTable(
    [t(2, 9), t(0, 11), t(1, 11), t(3, 11)],
    [[t(2, 5), J, t(2, 7)]]
  );
  // 9 כחול אינו מה שהג'וקר מייצג (6 כחול)
  const r = g.commitTurn(
    [[t(2, 5), t(2, 7), t(2, 9)], [t(0, 11), t(1, 11), J]],
    [t(3, 11)]
  );
  check("החלפה באבן הלא נכונה נדחית", !r.ok);
}

// בקבוצה — כל צבע חסר תקף
{
  const g = stagedTable(
    [t(2, 7), t(0, 11), t(1, 11)],
    [[t(0, 7), t(1, 7), J]]
  );
  const r = g.commitTurn(
    [[t(0, 7), t(1, 7), t(2, 7)], [t(0, 11), t(1, 11), J]],
    []
  );
  check("בקבוצה אפשר להחליף ג'וקר בכל צבע חסר", r.ok);
}

/* --------------------------------------------------------------------- */

section('חוקי בית');

/*
 * אבן שהונחה על השולחן אינה חוזרת ליד. זה **אינו** חוק בית אלא הבסיס,
 * ולכן הוא נבדק גם כשכל שאר החוקים כבויים.
 *
 * הפרצה הייתה אמיתית: בדיקת שימור האבנים מוודאת שהסך נשמר, אבל העברה
 * מהשולחן ליד שומרת על הסך בדיוק. מדדתי שאפשר היה להניח צירוף ובאותה
 * נשימה לכייס אבן מהשולחן
 */
for (const lock of [true, false]) {
  const g = stagedTable(
    [t(0, 5), t(1, 5), t(2, 5), t(3, 9)],
    [[t(0, 7), t(1, 7), t(2, 7), t(3, 7)]],
    { jokerLock: lock }
  );
  const r = g.commitTurn(
    [[t(0, 7), t(1, 7), t(2, 7)], [t(0, 5), t(1, 5), t(2, 5)]],
    [t(3, 9), t(3, 7)]
  );
  check(`אי אפשר לקחת אבן מהשולחן ליד (נעילת ג'וקר ${lock ? 'דלוקה' : 'כבויה'})`,
    !r.ok && r.reason === 'table-to-rack');
}

/*
 * אותו מהלך בדיוק, שני מצבי חוק — זה מה שבאמת מבדיל ביניהם.
 *
 * המהלך: לוקחים את ה-8 הכחול מתוך הצירוף שיש בו ג'וקר, ומעבירים אותו
 * לצירוף אחר. הצירוף המקורי נשאר חוקי גם בלעדיו, וכל האבנים נשארות על
 * השולחן — ובכל זאת, תחת החוק הרשמי זו הפרה, כי לקחו אבן מצירוף שיש
 * בו ג'וקר בלי להחליף את הג'וקר עצמו.
 *
 * הגרסה הראשונה של הבדיקה הזו נכשלה כי בחרתי מהלך של *הוספה* לצירוף
 * הג'וקר, וזה חוקי גם תחת הנעילה. הבדיקה הייתה שגויה, לא הקוד
 */
{
  const build = (lock) => stagedTable(
    [t(1, 11), t(1, 12), t(1, 13)],
    [[t(2, 5), J, t(2, 7), t(2, 8)], [t(2, 9), t(2, 10), t(2, 11)]],
    { jokerLock: lock }
  );
  const move = () => [
    [t(2, 5), J, t(2, 7)],
    [t(2, 8), t(2, 9), t(2, 10), t(2, 11)],
    [t(1, 11), t(1, 12), t(1, 13)],
  ];

  const locked = build(true).commitTurn(move(), []);
  const free = build(false).commitTurn(move(), []);

  check("עם נעילה — לקיחת אבן מצירוף ג'וקר נדחית",
    !locked.ok && locked.reason === 'joker-locked');
  check('בלי נעילה — אותו מהלך בדיוק מתקבל', free.ok === true);
}

// ברירת המחדל של המנוע היא החוק הרשמי
check("ברירת המחדל של המנוע היא נעילת ג'וקר",
  new Rummikub({ seed: 1, players: 2 }).rules.jokerLock === true);

// החוקים שורדים שמירה ושחזור
{
  const g = new Rummikub({ seed: 2, players: 2, rules: { jokerLock: false } });
  const back = Rummikub.deserialize(g.serialize());
  check('החוקים שורדים שמירה ושחזור', back.rules.jokerLock === false);
  check('גם clone שומר על החוקים', g.clone().rules.jokerLock === false);
}

/* --------------------------------------------------------------------- */

section('ניקוד סופי');

// ניצחון רגיל: המנצח מקבל את סכום אבני האחרים
{
  const g = new Rummikub({ seed: 5, players: 3 });
  g.racks = [[], [t(0, 5), t(1, 3)], [J]];
  g.finished = true;
  g.winner = 0;
  const sc = g.finalScores();
  check('מנצח מקבל את סכום אבני כל האחרים', sc[0] === 8 + 30);
  check('כל מפסיד מפסיד את מה שנשאר בידו', sc[1] === -8 && sc[2] === -30);
  check('הניקוד מתאזן לאפס', sc.reduce((a, b) => a + b, 0) === 0);
}

// בריכה ריקה: סופרים את ההפרש מהמנצח, לא את המגש המלא
{
  const g = new Rummikub({ seed: 5, players: 3 });
  g.racks = [[t(0, 10)], [t(0, 12)], [t(0, 4), t(0, 3)]];
  g.finished = true;
  g.winner = 2; // 7 נקודות — הכי מעט
  const sc = g.finalScores();
  check('בתיקו נספר ההפרש מהמנצח ולא המגש המלא',
    sc[0] === -(10 - 7) && sc[1] === -(12 - 7));
  check('המנצח בתיקו מקבל את סכום ההפרשים',
    sc[2] === (10 - 7) + (12 - 7));
  check('גם בתיקו הניקוד מתאזן לאפס', sc.reduce((a, b) => a + b, 0) === 0);
}

/* --------------------------------------------------------------------- */

section('סידור צירוף לתצוגה');

const nums = (set) => set.map((x) => (T.isJoker(x) ? '★' : T.tileNumber(x))).join(',');
const cols = (set) => set.map((x) => (T.isJoker(x) ? '★' : T.tileColor(x))).join(',');

check('סדרה מבולגנת מסתדרת לפי המספר',
  nums(T.orderSet([t(2, 6), t(2, 4), t(2, 5)])) === '4,5,6');
check('סדרה ארוכה מסתדרת',
  nums(T.orderSet([t(1, 5), t(1, 2), t(1, 4), t(1, 3), t(1, 1)])) === '1,2,3,4,5');

// ג'וקר יושב במקום שהוא באמת מייצג, ולא נדחף לסוף
check("ג'וקר בפער נכנס לאמצע",
  nums(T.orderSet([t(2, 6), J, t(2, 4)])) === '4,★,6');
check("ג'וקר בקצה נדחף למעלה, כמו בניקוד",
  nums(T.orderSet([t(2, 5), J, t(2, 6)])) === '5,6,★');
check("שני ג'וקרים בשני פערים",
  nums(T.orderSet([t(2, 7), J, t(2, 3), J, t(2, 5)])) === '3,★,5,★,7');
// 12,13 + שני ג'וקרים = 10,11,12,13 — אין מקום למעלה
check("ג'וקרים יורדים למטה כשאין מקום למעלה",
  nums(T.orderSet([t(2, 12), t(2, 13), J, J])) === '★,★,12,13');

check('קבוצה מסתדרת לפי סדר הצבעים',
  cols(T.orderSet([t(2, 7), t(0, 7), t(3, 7)])) === 'black,blue,orange');
check("ג'וקר בקבוצה הולך לסוף",
  cols(T.orderSet([J, t(2, 9), t(0, 9)])) === 'black,blue,★');

check('צירוף פסול נשאר בדיוק כמו שהוא',
  nums(T.orderSet([t(0, 3), t(1, 8)])) === '3,8');
check('הסידור אינו משנה את המערך המקורי', (() => {
  const src = [t(2, 6), t(2, 4), t(2, 5)];
  T.orderSet(src);
  return nums(src) === '6,4,5';
})());

// הסידור חייב לשמר את הצירוף עצמו — אותן אבנים, אותה חוקיות, אותו ניקוד
{
  let preserved = true;
  const samples = [
    [t(2, 6), J, t(2, 4)], [t(2, 12), t(2, 13), J, J],
    [t(0, 7), t(1, 7), t(2, 7)], [J, t(0, 4), t(1, 4)],
    [t(1, 11), t(1, 13), J, t(1, 12)],
  ];
  for (const s of samples) {
    const o = T.orderSet(s);
    if (!T.sameMultiset(s, o)) preserved = false;
    if (T.isValidSet(s) !== T.isValidSet(o)) preserved = false;
    if (T.setValue(s) !== T.setValue(o)) preserved = false;
  }
  check('הסידור שומר על האבנים, החוקיות והניקוד', preserved);
}

// orderTable על שולחן שלם
{
  const table = [[t(2, 6), t(2, 4), t(2, 5)], [t(3, 9), t(0, 9), t(1, 9)]];
  const ordered = T.orderTable(table);
  check('orderTable מסדר את כל הצירופים',
    nums(ordered[0]) === '4,5,6' && cols(ordered[1]) === 'black,red,orange');
  check('orderTable אינו נוגע במקור', nums(table[0]) === '6,4,5');
}

/* --------------------------------------------------------------------- */

section('רמות היריב');

check('שלוש רמות מוגדרות', AI.LEVEL_ORDER.length === 3
  && AI.LEVEL_ORDER.every((k) => AI.LEVELS[k]));

// valueFirst: כששתי חלוקות משתמשות באותו מספר אבנים, "קשה" בוחר את היקרה
{
  // 1,2,3 שחור (ערך 6) מול 11,12,13 אדום (ערך 36) — שלוש אבנים כל אחת
  const rack = [t(0, 1), t(0, 2), t(0, 3), t(1, 11), t(1, 12), t(1, 13)];
  const cheap = AI.bestPacking(rack.slice(0, 3));
  const plain = AI.bestPacking(rack);
  const rich = AI.bestPacking(rack, { valueFirst: true });
  check('חלוקה רגילה לוקחת את כל שש האבנים', plain.used === 6);
  check('valueFirst עדיין מעדיף יותר אבנים כשאפשר', rich.used === 6);
  check('בדיקת שפיות: שלוש אבנים נמוכות שוות 6', cheap.value === 6);
}

// hesitate: ב"קל", rng שמחזיר 0 תמיד גורם לוותר על המהלך ולמשוך
{
  const game = new Rummikub({ players: 2, seed: 7 });
  game.melded[game.turn] = true; // כבר פתח, כדי להגיע לענף ההיסוס
  const poolBefore = game.poolCount();
  const res = AI.playTurn(game, 'easy', () => 0);
  check('רמה קלה מהססת ומושכת', res.action === 'draw' && res.hesitated === true);
  check('המשיכה באמת הורידה אבן מהבריכה', game.poolCount() === poolBefore - 1);
}

// אותו מצב בדיוק ברמה "בינוני" — לא מהסס
{
  const game = new Rummikub({ players: 2, seed: 7 });
  game.melded[game.turn] = true;
  const res = AI.playTurn(game, 'normal', () => 0);
  check('רמה בינונית לא מהססת', !res.hesitated);
}

// רמה לא מוכרת נופלת חזרה ל"בינוני" ולא מתרסקת
{
  const game = new Rummikub({ players: 2, seed: 3 });
  const res = AI.playTurn(game, 'no-such-level');
  check('רמה לא מוכרת נופלת לבינוני', res && (res.action === 'meld' || res.action === 'draw'));
}

// כל שלוש הרמות מסיימות משחק שלם בלי לשבור את החוקיות
for (const level of AI.LEVEL_ORDER) {
  let finishedL = 0;
  let legal = true;
  let tilesOk = true;
  for (let s = 0; s < 8; s++) {
    const game = new Rummikub({ players: 3, seed: 500 + s });
    let turns = 0;
    while (!game.finished && turns < 700) { AI.playTurn(game, level); turns++; }
    if (game.finished) finishedL++;
    if (!T.validateTable(game.table).ok) legal = false;
    if ([].concat(...game.racks, game.pool, ...game.table).length !== 106) tilesOk = false;
  }
  check(`רמה ${level}: כל 8 המשחקים הסתיימו`, finishedL === 8);
  check(`רמה ${level}: השולחן נשאר חוקי`, legal);
  check(`רמה ${level}: 106 אבנים נשמרות`, tilesOk);
}

/*
 * דו-קרב בין שתי רמות, עם החלפת מושבים כדי לנטרל את יתרון הפתיחה.
 * מחזיר ניצחונות וסכום ניקוד לכל צד, וכן התור האיטי ביותר שנמדד.
 */
function duel(levelA, levelB, games, seed0) {
  let winsA = 0;
  let scoreA = 0;
  let scoreB = 0;
  let worstMs = 0;
  for (let s = 0; s < games; s++) {
    const first = s % 2 === 0 ? levelA : levelB;
    const second = s % 2 === 0 ? levelB : levelA;
    const game = new Rummikub({ players: 2, seed: seed0 + s });
    let turns = 0;
    while (!game.finished && turns < 700) {
      const t0 = process.hrtime.bigint();
      AI.playTurn(game, game.turn === 0 ? first : second);
      worstMs = Math.max(worstMs, Number(process.hrtime.bigint() - t0) / 1e6);
      turns++;
    }
    const seatA = s % 2 === 0 ? 0 : 1;
    const sc = game.finalScores();
    scoreA += sc[seatA];
    scoreB += sc[1 - seatA];
    if (game.winner === seatA) winsA++;
  }
  return { winsA, scoreA, scoreB, worstMs };
}

// "קשה" חייב לגבור על "קל" — מדידה, לא הנחה
{
  const games = 40;
  const r = duel('hard', 'easy', games, 900);
  console.log(`    (קשה ${r.winsA}/${games} מול קל · ניקוד ${r.scoreA} מול ${r.scoreB})`);
  check('קשה מנצח את קל ברוב מוחלט', r.winsA > games * 0.75);
}

/*
 * קשה מול בינוני. פעם זה היה רעש (103:97 על 200 משחקים): הסידור מחדש
 * רץ בתקציב צמתים ונעצר באמצע בדיוק כשהשולחן מלא. מאז שהוא עבר לפותר
 * המדויק (solver.js) הפער עצום — 99.5% על 600 משחקים בזירה
 * (tools/rummikub-arena.js). כאן מדגם קטן, עם סף שמרני
 */
{
  const games = 30;
  const r = duel('hard', 'normal', games, 1300);
  console.log(`    (קשה ${r.winsA}/${games} מול בינוני · ניקוד ${r.scoreA} מול ${r.scoreB} · תור איטי ${r.worstMs.toFixed(0)}ms)`);
  check('קשה מנצח את בינוני ברוב מוחלט', r.winsA > games * 0.8);
}

/*
 * ובנוסף, מה שנכון *מהבנייה*: מאותה עמדה בדיוק, קשה לעולם לא מניח פחות
 * אבנים מבינוני, ולפעמים יותר
 */
{
  let sameOrBetter = true;
  let strictlyBetter = 0;
  let compared = 0;

  for (let s = 0; s < 25 && sameOrBetter; s++) {
    const game = new Rummikub({ players: 2, seed: 1100 + s });
    let turns = 0;
    while (!game.finished && turns < 400) {
      if (game.hasMelded()) {
        // שני עותקים של אותה עמדה בדיוק, ומהלך אחד לכל רמה
        const ra = AI.playTurn(game.clone(), 'normal');
        const rb = AI.playTurn(game.clone(), 'hard');
        const na = ra.action === 'meld' ? ra.placed.length : 0;
        const nb = rb.action === 'meld' ? rb.placed.length : 0;
        compared++;
        if (nb < na) sameOrBetter = false;
        if (nb > na) strictlyBetter++;
      }
      AI.playTurn(game, 'normal');
      turns++;
    }
  }

  console.log(`    (הושוו ${compared} עמדות · קשה הניח יותר ב-${strictlyBetter})`);
  check('היו מספיק עמדות להשוואה', compared > 100);
  check('קשה אף פעם לא מניח פחות אבנים מבינוני', sameOrBetter);
  check('קשה מנצל את הסידור מחדש לפחות פעם אחת', strictlyBetter > 0);
}

/*
 * היריב חייב לציית לחוק הג'וקר בדיוק כמו השחקן. הבדיקה עוקבת אחרי כל
 * צירוף שיש בו ג'וקר לאורך משחקים שלמים, ומוודאת שהוא רק גדל — אף אבן
 * לא נעלמה ממנו, ואף ג'וקר לא חזר ליד של אף אחד
 */
{
  let violations = 0;
  let jokerSetsSeen = 0;

  for (const level of AI.LEVEL_ORDER) {
    for (let s = 0; s < 6; s++) {
      const game = new Rummikub({ players: 3, seed: 1700 + s });
      let turns = 0;
      while (!game.finished && turns < 600) {
        const before = game.table.filter((x) => x.some(T.isJoker)).map((x) => x.slice());
        const jokersInRacks = game.racks.map((r) => r.filter(T.isJoker).length);

        const res = AI.playTurn(game, level);
        turns++;

        for (const set of before) {
          jokerSetsSeen++;
          if (!game.table.some((t) => T.containsAll(t, set))) violations++;
        }
        /*
         * ג'וקר לא עובר מהשולחן ליד — אבל *כן* מותר למשוך ג'וקר מהבריכה,
         * וזה בדיוק מה שהפיל את הבדיקה הזו בגרסתה הראשונה. הבדיקה הייתה
         * שגויה, לא הקוד
         */
        if (res.action === 'meld') {
          game.racks.forEach((r, i) => {
            if (r.filter(T.isJoker).length > jokersInRacks[i]) violations++;
          });
        }
      }
    }
  }

  console.log(`    (נבדקו ${jokerSetsSeen} צירופים עם ג'וקר לאורך 18 משחקים)`);
  check("היו מספיק צירופים עם ג'וקר כדי שהבדיקה תהיה משמעותית", jokerSetsSeen > 200);
  check("היריב לעולם לא מפרק צירוף עם ג'וקר", violations === 0);
}

// מהירות: התור האיטי ביותר חייב להיבלע בתוך זמן ה"חשיבה" של הממשק
{
  const r = duel('hard', 'hard', 20, 1300);
  console.log(`    (התור האיטי ביותר: ${r.worstMs.toFixed(0)}ms)`);
  check('תור היריב נשאר מהיר', r.worstMs < 250);
}

/* --------------------------------------------------------------------- */

/* --------------------------------------------------------------------- */

section('חלוקה לצירופים — עותקים כפולים וג\'וקרים');

// שני אדומים 5: 3-4-5 ו-5-6-7 צריכים כל אחד עותק אחר של אותה אבן
{
  const rack = [t(1, 3), t(1, 4), t(1, 5, 0), t(1, 5, 1), t(1, 6), t(1, 7)];
  const pk = AI.bestPacking(rack);
  check('שני עותקים של אותה אבן נכנסים לשני צירופים', pk.used === 6 && pk.sets.length === 2);
}

// שני ג'וקרים, שני צירופים, ג'וקר אחד בכל אחד
{
  const rack = [t(0, 2), t(0, 3), J, t(2, 9), t(2, 10), J];
  const pk = AI.bestPacking(rack);
  check("שני ג'וקרים משמשים שני צירופים נפרדים", pk.used === 6 && pk.sets.length === 2);
}

/* --------------------------------------------------------------------- */

section('הפותר המדויק (solver.js)');

const S = globalThis.RummikubSolver;

/** הפתרון חוקי: כל צירוף חוקי, כל אבני השולחן נשארו, והיד מתחלקת נכון */
const solutionOk = (r, flat, hand) => r
  && r.sets.every(T.isValidSet)
  && T.sameMultiset([].concat(...r.sets), flat.concat(r.placed))
  && T.sameMultiset(hand, r.rack.concat(r.placed));

// פירוק סדרה כדי לבנות קבוצה: אדום 1-7 על השולחן, ביד כחול 4 ושחור 4
{
  const flat = [1, 2, 3, 4, 5, 6, 7].map((n) => t(1, n));
  const hand = [t(2, 4), t(0, 4)];
  const r = S.solve(flat, hand);
  check('מפרק סדרה לשלוש ובונה קבוצה של 4', solutionOk(r, flat, hand) && r.placed.length === 2);
}

// גם עם ג'וקר על השולחן
{
  const flat = [t(3, 9), t(3, 10), J];
  const hand = [t(3, 12), t(3, 13)];
  const r = S.solve(flat, hand);
  check("ממשיך סדרה עם ג'וקר עד הסוף", solutionOk(r, flat, hand) && r.placed.length === 2);
}

check('שולחן שאי אפשר לסדר מחזיר null', S.solve([t(0, 1), t(1, 5)], []) === null);

{
  const r = S.solve([], [t(0, 1), t(1, 5)]);
  check('אין מהלך — היד נשארת כמו שהיא', r && r.placed.length === 0 && r.rack.length === 2);
}

// מול חיפוש ממצה על מקרים קטנים: תמיד חוקי, ואף פעם לא פחות
{
  const rng = T.mulberry32(2024);
  let invalid = 0;
  let worse = 0;
  let n = 0;
  for (let it = 0; it < 150; it++) {
    const deck = T.fullDeck();
    T.shuffle(deck, rng);
    const table = [];
    const want = 1 + Math.floor(rng() * 3);
    for (let tries = 0; tries < 400 && table.length < want; tries++) {
      const size = 3 + Math.floor(rng() * 3);
      const pick = deck.slice(0, size);
      if (T.isValidSet(pick)) { table.push(pick); deck.splice(0, size); } else T.shuffle(deck, rng);
    }
    const hand = deck.slice(0, 3 + Math.floor(rng() * 5));
    const flat = [].concat(...table);
    const r = S.solve(flat, hand);
    n++;
    if (!solutionOk(r, flat, hand)) { invalid++; continue; }
    const all = flat.concat(hand);
    const b = AI.bestPacking(all, { mustUse: all.map((_, i) => i < flat.length) });
    if (r.placed.length < b.used - flat.length) worse++;
  }
  check(`${n} מקרים אקראיים: כל הפתרונות חוקיים`, invalid === 0);
  check('הפותר אף פעם לא מניח פחות מהחיפוש הממצה', worse === 0);
}

// מהירות: שולחן מלא מסוף משחק אמיתי
{
  const game = new Rummikub({ players: 2, seed: 77 });
  let turns = 0;
  // עוצרים לפני הסוף, כשהשולחן גדול וליד עוד יש אבנים
  while (!game.finished && turns < 120 && game.racks.every((r) => r.length > 4)) {
    AI.playTurn(game, 'hard');
    turns++;
  }
  const flat = [].concat(...game.table);
  const hand = game.racks[game.turn];
  const t0 = process.hrtime.bigint();
  const r = S.solve(flat, hand);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  console.log(`    (שולחן של ${flat.length} אבנים, יד של ${hand.length}: ${ms.toFixed(1)}ms)`);
  check('שולחן מלא נפתר בפחות מ-500ms', ms < 500 && solutionOk(r, flat, hand));
}

/* --------------------------------------------------------------------- */

section('הזזת אבנים — אחת או כמה יחד (moves.js)');

{
  const M = globalThis.RummikubMoves;
  const R = (i, tile) => ({ from: 'rack', setIndex: -1, tileIndex: i, tile });
  const S = (si, ti, tile) => ({ from: 'table', setIndex: si, tileIndex: ti, tile });
  const a = t(1, 3), b = t(1, 4), c = t(1, 5), x = t(0, 9), y = t(2, 9), z = t(3, 9);

  // שלוש אבנים מהמגש לצירוף חדש בבת אחת
  {
    const work = { table: [], rack: [x, a, y, b, c], fresh: [] };
    const r = M.apply(work, [R(4, c), R(1, a), R(3, b)], { kind: 'new' });
    check('שלוש אבנים יוצאות לצירוף חדש אחד', r.ok && r.table.length === 1 && r.table[0].join() === [a, b, c].join());
    check('המגש נשאר עם השאר, בסדר המקורי', r.rack.join() === [x, y].join());
    check('שלושתן מסומנות כטריות', r.fresh.length === 3);
    check('המצב המקורי לא השתנה', work.rack.length === 5 && !work.table.length);
  }

  // שתיים מהמגש לאמצע צירוף קיים
  {
    const work = { table: [[a, c]], rack: [b, x], fresh: [] };
    const r = M.apply(work, [R(0, b)], { kind: 'set', setIndex: 0, insertAt: 1 });
    check('אבן נכנסת בדיוק למקום שסומן', r.ok && r.table[0].join() === [a, b, c].join());
  }

  // הזזה בתוך אותו צירוף: insertAt נספר בין האבנים שנשארות
  {
    const work = { table: [[a, b, c, x]], rack: [], fresh: [] };
    // מזיזים את a אחרי c: בין הנשארות [b,c,x] זה מקום 2
    const r = M.apply(work, [S(0, 0, a)], { kind: 'set', setIndex: 0, insertAt: 2 });
    check('הזזה ימינה בתוך צירוף נוחתת במקום הנכון', r.ok && r.table[0].join() === [b, c, a, x].join());
    const same = M.apply(work, [S(0, 1, b)], { kind: 'set', setIndex: 0, insertAt: 1 });
    check('הזזה למקום שבו האבן כבר נמצאת אינה מהלך', !same.ok && same.reason === 'noop');
  }

  // מקבוצה בשולחן ומהמגש יחד, וצירוף המקור שהתרוקן נעלם
  {
    const work = { table: [[x], [y, z, t(1, 9)]], rack: [a], fresh: [x] };
    const r = M.apply(work, [S(0, 0, x), R(0, a)], { kind: 'set', setIndex: 1 });
    check('צירוף שהתרוקן נמחק, והיעד שאחריו מתעדכן', r.ok && r.table.length === 1 && r.table[0].length === 5);
    check('רק האבן מהמגש נוספה לטריות', r.fresh.filter((v) => v === a).length === 1 && r.fresh.length === 2);
  }

  // החזרה למגש — רק אם כל האבנים הונחו בתור הזה
  {
    const work = { table: [[a, b, c]], rack: [x], fresh: [a, b] };
    const bad = M.apply(work, [S(0, 0, a), S(0, 2, c)], { kind: 'rack' });
    check('אי אפשר להחזיר למגש אם אחת לא טרייה', !bad.ok && bad.reason === 'not-fresh');
    const good = M.apply(work, [S(0, 0, a), S(0, 1, b)], { kind: 'rack', insertAt: 0 });
    check('שתי אבנים טריות חוזרות למגש, לתחילתו', good.ok && good.rack.join() === [a, b, x].join() && good.table[0].join() === [c].join());
    check('והן כבר לא טריות', good.ok && good.fresh.length === 0);
  }

  // שני ג'וקרים טריים חוזרים למגש — הטריות היא multiset
  {
    const work = { table: [[J, a, J]], rack: [], fresh: [J, J] };
    const r = M.apply(work, [S(0, 0, J), S(0, 2, J)], { kind: 'rack' });
    check("שני ג'וקרים טריים חוזרים יחד", r.ok && r.rack.length === 2 && r.fresh.length === 0);
  }

  // כל האבנים של צירוף היעד זזות — נוצר צירוף חדש במקום להיעלם
  {
    const work = { table: [[a, b]], rack: [c], fresh: [] };
    const r = M.apply(work, [S(0, 0, a), S(0, 1, b), R(0, c)], { kind: 'set', setIndex: 0 });
    check('יעד שהתרוקן הופך לצירוף חדש', r.ok && r.table.length === 1 && r.table[0].join() === [a, b, c].join());
  }

  check('בלי אבנים — אין מהלך', !M.apply({ table: [], rack: [a], fresh: [] }, [], { kind: 'new' }).ok);
  {
    const work = { table: [], rack: [a, b], fresh: [] };
    const r = M.apply(work, [R(0, a), R(0, a)], { kind: 'new' });
    check('אבן שנבחרה פעמיים זזה פעם אחת', r.ok && r.table[0].length === 1 && r.rack.length === 1);
  }
}

/* --------------------------------------------------------------------- */

section('טורניר של כמה סבבים (match.js)');

{
  const M = globalThis.RummikubMatch;

  let m = M.create({ rounds: 3, players: 3 });
  check('טורניר חדש: 3 סבבים, אפס לכולם', m.rounds === 3 && m.totals.join() === '0,0,0' && !M.over(m));
  check('הסבב הראשון — מושב 0 פותח', M.firstOf(m) === 0 && M.roundNo(m) === 1);
  check('מספר סבבים לא חוקי נופל לסבב אחד', M.create({ rounds: 4 }).rounds === 1);

  m = M.record(m, [40, -25, -15], 0, 111);
  check('הסך מצטבר', m.totals.join() === '40,-25,-15');
  check('הפתיחה עוברת: בסבב השני פותח מושב 1', M.firstOf(m) === 1 && M.roundNo(m) === 2);
  const again = M.record(m, [40, -25, -15], 0, 111);
  check('אותו סבב לא נרשם פעמיים', again.history.length === 1 && again.totals.join() === '40,-25,-15');

  m = M.record(m, [-30, 50, -20], 1, 222);
  check('המוביל אחרי שני סבבים', M.leaders(m).join() === '1' && M.standings(m)[0].seat === 1);
  m = M.record(m, [-5, -10, 15], 2, 333);
  check('אחרי 3 סבבים הטורניר נגמר', M.over(m) && M.played(m) === 3 && M.roundNo(m) === 3);
  check('סבב רביעי לא נרשם', M.record(m, [1, 2, -3], 0, 444).history.length === 3);
  check('הטורניר עובר JSON כמו שהוא', M.valid(JSON.parse(JSON.stringify(m))));
  check('נתונים שבורים נדחים', !M.valid({ v: 1, rounds: 3, players: 2, totals: [0], history: [] }) && !M.valid(null));

  // תיקו בסך: מי שניצח יותר סבבים קודם בטבלה, אבל שניהם מובילים
  let tie = M.create({ rounds: 3, players: 2 });
  tie = M.record(tie, [10, -10], 0, 1);
  tie = M.record(tie, [-30, 30], 1, 2);
  tie = M.record(tie, [20, -20], 0, 3);
  check('תיקו בסך: שני מובילים', M.leaders(tie).join() === '0,1');
  check('בתיקו קודם מי שניצח יותר סבבים', M.standings(tie)[0].seat === 0);

  // טורניר אמיתי מקצה לקצה, עם המנוע והיריב: הסך הוא סכום הסבבים
  let real = M.create({ rounds: 3, players: 2 });
  let sum = [0, 0];
  let firsts = [];
  while (!M.over(real)) {
    const game = new Rummikub({ players: 2, seed: 4000 + M.played(real), first: M.firstOf(real) });
    firsts.push(game.turn);
    let turns = 0;
    while (!game.finished && turns < 700) { AI.playTurn(game, 'normal'); turns++; }
    const sc = game.finalScores();
    sum = sum.map((v, i) => v + sc[i]);
    real = M.record(real, sc, game.winner, game.seed);
  }
  check('שלושה סבבים אמיתיים: הסך הוא סכום הסבבים', real.totals.join() === sum.join());
  check('הפתיחה התחלפה בין הסבבים', firsts.join() === '0,1,0');
  check('בכל סבב הניקוד מתאפס בסכום (מה שהמפסיד מאבד המנצח מקבל)',
    real.history.every((r) => r.winner < 0 || r.scores.reduce((a, b) => a + b, 0) === 0));
}

check('first במנוע: מושב 2 פותח', new Rummikub({ players: 3, seed: 5, first: 2 }).turn === 2);
check('first מחוץ לטווח — מושב 0', new Rummikub({ players: 2, seed: 5, first: 7 }).turn === 0);

/* --------------------------------------------------------------------- */

section('מגש חופשי (rack-layout.js)');

{
  const L = globalThis.RummikubRackLayout;
  const [a, b, c, d, e] = [11, 12, 13, 14, 15];
  const _ = null;
  const str = (x) => x.map((v) => (v == null ? '_' : v)).join(',');

  check('compact מדלג על חורים', L.compact([a, _, b, _, _, c]).join() === [a, b, c].join());
  check('positions: המשבצת של כל אבן', L.positions([_, a, _, b]).join() === '1,3');
  check('trim מוריד חורים בסוף', str(L.trim([a, _, b, _, _])) === str([a, _, b]));

  // אבן שיצאה משאירה חור; אבן חדשה נכנסת אחרי האחרונה
  check('sync: מי שיצא משאיר חור', str(L.sync([a, b, c], [a, c])) === str([a, _, c]));
  check('sync: אבן חדשה — אחרי האבן האחרונה', str(L.sync([a, _, c], [a, c, d])) === str([a, _, c, d]));
  check('sync: שני ג\'וקרים נספרים כשניים', str(L.sync([-1, _, -1], [-1, -1, a])) === str([-1, _, -1, a]));
  check('sync ממגש ריק: ברצף', str(L.sync([], [a, b, c])) === str([a, b, c]));

  // place: הנחה לחור, והנחה על אבן שדוחפת עד החור הקרוב
  check('place לחור', str(L.place([a, _, c], [b], 1)) === str([a, b, c]));
  check('place על אבן דוחף עד החור הקרוב, לא יותר', str(L.place([a, b, _, c], [d], 0)) === str([d, a, b, c]));
  check('place של שתיים ברצף', str(L.place([a, _, _, b], [c, d], 1)) === str([a, c, d, b]));
  check('place מעבר לסוף משאיר חורים באמצע', str(L.place([a], [b], 3)) === str([a, _, _, b]));

  // הזזה בתוך המגש = lift ואז place
  const moved = L.place(L.lift([a, b, c, _, d], [0]), [a], 3);
  check('הזזה בתוך המגש: האבן עוברת, השאר לא זז', str(moved) === str([_, b, c, a, d]));

  check('packed: חור בין קבוצה לקבוצה', str(L.packed([[a, b], [], [c], [d, e]])) === str([a, b, _, c, _, d, e]));
  check('cellCount: לפחות שתי שורות', L.cellCount([a, b], 8) === 16);
  check('cellCount: שורה נוספת רק כשהמגש מלא', L.cellCount(new Array(16).fill(a), 8) === 24);
  check('cellCount: אבן במשבצת האחרונה לא מוסיפה שורה', L.cellCount([a, ...new Array(14).fill(_), b], 8) === 16);

  // קבוצה שלא נכנסת לסוף השורה עוברת לשורה הבאה — כשיש מקום
  {
    const g1 = [1, 2, 3, 4, 5], g2 = [6, 7, 8], g3 = [9, 10];
    const neat = L.packed([g1, g2, g3], 8);
    // שורה 1: g1 (5) — g2 (3) לא נכנס אחרי חור (5+1+3 > 8) ולכן בשורה 2
    check('packed: קבוצה לא נחצית בין שורות', neat.indexOf(6) === 8 && neat.indexOf(9) === 12);
    // 14 אבנים ב-8 עמודות: אם הסידור היפה צריך 3 שורות — מוותרים עליו
    const big = L.packed([[1, 2, 3, 4, 5, 6], [7, 8, 9], [10, 11, 12], [13, 14]], 8);
    check('packed: לא מוסיף שורה בשביל רווחים', Math.ceil(L.end(big) / 8) <= 2 && L.compact(big).length === 14);
  }
  check('same מתעלם מחורים בסוף', L.same([a, _, b, _], [a, _, b]) && !L.same([a, b], [b, a]));

  // שום פעולה לא מאבדת או מכפילה אבן
  {
    let ok = true;
    const rng = T.mulberry32(77);
    let slots = [];
    let pool = [];
    for (let i = 0; i < 30; i++) pool.push(i);
    let held = [];
    for (let it = 0; it < 500 && ok; it++) {
      const r = rng();
      if (r < 0.3 && pool.length) { held = held.concat([pool.pop()]); slots = L.sync(slots, held); }
      else if (r < 0.5 && held.length) { const k = Math.floor(rng() * held.length); held = held.filter((_, i) => i !== k); slots = L.sync(slots, held); }
      else if (held.length) {
        const pos = L.positions(slots);
        const k = pos[Math.floor(rng() * pos.length)];
        const t = slots[k];
        slots = L.place(L.lift(slots, [k]), [t], Math.floor(rng() * 20));
      }
      if (L.compact(slots).slice().sort((x, y) => x - y).join() !== held.slice().sort((x, y) => x - y).join()) ok = false;
      if (slots.some((t) => t === undefined)) ok = false;
    }
    check('500 פעולות אקראיות: אף אבן לא אבדה ולא הוכפלה', ok);
  }
}

console.log(`\n${passed} עברו, ${failed} נכשלו`);
process.exit(failed ? 1 : 0);
