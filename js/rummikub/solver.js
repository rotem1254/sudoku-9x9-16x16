/* =============================================================================
 * rummikub/solver.js — סידור מחדש מדויק של השולחן + היד
 * -----------------------------------------------------------------------------
 * ללא תלות ב-DOM. דורש את engine.js.
 *
 * השאלה: בהינתן השולחן והיד, איך לסדר את *כל* אבני השולחן ואת חלק מאבני
 * היד בצירופים חוקיים, כך שיונח מהיד כמה שיותר (או כמה שיותר נקודות)?
 *
 * החיפוש הקודם (set-packing עם גיזום) מדויק, אבל עלותו מתפוצצת על שולחן
 * גדול ולכן הוגבל בתקציב — ובדיוק בסוף המשחק, כשהשולחן מלא וכל אבן קובעת,
 * הוא נעצר באמצע. כאן נעשה מה שהספרות מציעה (van Rijn, Takes & Vis,
 * "The Complexity of Rummikub Problems", 2015): תכנון דינמי על המספרים
 * 1..13 לפי הסדר.
 *
 * המצב אחרי מספר n: לכל צבע, אורכי שתי הסדרות "הפתוחות" שלו (0, 1, 2 או
 * 3 ומעלה — יותר מזה לא משנה), וכמה ג'וקרים כבר שימשו. 10 צירופי אורכים
 * לצבע, 4 צבעים, 3 מצבי ג'וקר: לכל היותר 30,000 מצבים, ובפועל הרבה פחות.
 * במעבר ממספר למספר מחליטים לכל אבן: ממשיכה סדרה, פותחת סדרה, או נכנסת
 * לקבוצה של המספר הזה. סדרה שלא ממשיכה חייבת להיות באורך 3 לפחות.
 *
 * כל אבני השולחן חייבות להיכנס; אבני היד — לפי שיקול. התוצאה מדויקת,
 * בלי תקציב, ובזמן של מילישניות בודדות.
 *
 * מגבלה ידועה: עד שתי סדרות פתוחות לצבע. שלוש סדרות באותו צבע שעוברות
 * דרך אותו מספר דורשות את שני העותקים *וגם* ג'וקר במקום שלישי — נדיר
 * מספיק כדי לוותר עליו. הפתרון תמיד חוקי; לכל היותר לא מושלם במקרה כזה.
 * =========================================================================== */
(function (global) {
  'use strict';

  const T = global.RummikubTiles;
  const COLORS = T.COLORS.length;
  const MAX = T.MAX_NUMBER;

  /* זוגות אורכים (a ≤ b) ← אינדקס 0..9, ולהפך */
  const PAIRS = [];
  const PAIR_INDEX = [];
  for (let a = 0; a <= 3; a++) {
    PAIR_INDEX.push([]);
    for (let b = 0; b <= 3; b++) PAIR_INDEX[a].push(-1);
  }
  for (let a = 0; a <= 3; a++) {
    for (let b = a; b <= 3; b++) {
      PAIR_INDEX[a][b] = PAIR_INDEX[b][a] = PAIRS.length;
      PAIRS.push([a, b]);
    }
  }
  const POW = [1, 10, 100, 1000];
  const digit = (cs, c) => Math.floor(cs / POW[c]) % 10;

  /* פעולה לכל משבצת סדרה: 0 = לא ממשיכה, 1 = אבן אמיתית, 2 = ג'וקר */
  const ACTIONS = [];
  for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) ACTIONS.push([x, y]);

  /** האורך החדש של משבצת, או -1 אם הסדרה נשברת לפני 3 */
  function step(len, act) {
    if (act === 0) return len === 0 || len === 3 ? 0 : -1;
    return Math.min(len + 1, 3);
  }

  /** האם אבני הקבוצות של מספר אחד מתחלקות לקבוצות חוקיות */
  function groupsFit(total, has2) {
    if (total === 0) return true;
    if (!has2 && total >= 3 && total <= 4) return true;
    return total >= 6 && total <= 8;
  }

  /**
   * @param {number[]} tableTiles  אבנים שחייבות להיכנס
   * @param {number[]} hand        אבנים שמותר להכניס
   * @param {object} [opts] { points: boolean } — לשקול לפי נקודות (ג'וקר 30)
   * @returns {{sets:number[][], placed:number[], rack:number[], score:number}|null}
   *          null אם אי אפשר לסדר את השולחן בכלל (לא אמור לקרות בשולחן חוקי)
   */
  function solve(tableTiles, hand, opts) {
    const points = !!(opts && opts.points);

    // tiles[c][n] = { table: [ids], hand: [ids] }
    const tiles = [];
    for (let c = 0; c < COLORS; c++) {
      tiles.push([]);
      for (let n = 0; n <= MAX; n++) tiles[c].push({ table: [], hand: [] });
    }
    let jt = 0;
    let jh = 0;
    for (const t of tableTiles) {
      if (T.isJoker(t)) jt++;
      else tiles[T.tileColorIndex(t)][T.tileNumber(t)].table.push(t);
    }
    for (const t of hand) {
      if (T.isJoker(t)) jh++;
      else tiles[T.tileColorIndex(t)][T.tileNumber(t)].hand.push(t);
    }
    const J = jt + jh;
    const wTile = (n) => (points ? n : 1);
    const wJoker = points ? 30 : 1;

    /*
     * שכבה אחת לכל (מספר, צבע) ועוד אחת לסוף כל מספר (ג'וקרים בקבוצות).
     * מפתח בתוך מספר: ((cs * 3 + j) * 9 + g) * 2 + h
     *   cs — מצב הצבעים, j — ג'וקרים שנוצלו, g — אבנים אמיתיות בקבוצות,
     *   h — האם צבע כלשהו תרם שתי אבנים לקבוצות
     *
     * מערכים צפופים לפי מפתח ולא Map: על שולחן מלא עוברים כאן מיליון מצבים
     * ועשרות מיליוני עדכונים, ו-Map היה איטי פי כמה (700ms מול עשרות)
     */
    const enc = (cs, j, g, h) => ((cs * 3 + j) * 9 + g) * 2 + h;
    const SPACE = 10000 * 3 * 9 * 2;
    const val = new Int32Array(SPACE);
    const stamp = new Int32Array(SPACE).fill(-1);
    const pos = new Int32Array(SPACE);
    let layerId = 0;

    /* שכבה: המפתחות שהגיעו אליה, ולכל אחד ההורה והבחירה */
    const layers = [];
    const newLayer = () => ({ keys: [], parent: [], choice: [], v: [] });
    let cur = newLayer();
    cur.keys.push(enc(0, 0, 0, 0)); cur.parent.push(-1); cur.choice.push(0); cur.v.push(0);

    let nextL = null;
    const relax = (key, v, p, ch) => {
      if (stamp[key] !== layerId) {
        stamp[key] = layerId;
        pos[key] = nextL.keys.length;
        val[key] = v;
        nextL.keys.push(key); nextL.parent.push(p); nextL.choice.push(ch); nextL.v.push(v);
      } else if (v > val[key]) {
        val[key] = v;
        const i = pos[key];
        nextL.parent[i] = p; nextL.choice[i] = ch; nextL.v[i] = v;
      }
    };

    for (let n = 1; n <= MAX; n++) {
      for (let c = 0; c < COLORS; c++) {
        const cell = tiles[c][n];
        const tCount = cell.table.length;
        const hCount = cell.hand.length;
        const w = wTile(n);
        nextL = newLayer();
        layerId++;
        const P = POW[c];
        for (let idx = 0; idx < cur.keys.length; idx++) {
          const key = cur.keys[idx];
          const v0 = cur.v[idx];
          const h2 = key % 2;
          const g = ((key / 2) | 0) % 9;
          const j = ((key / 18) | 0) % 3;
          const cs = (key / 54) | 0;
          const d = ((cs / P) | 0) % 10;
          const a = PAIRS[d][0];
          const b = PAIRS[d][1];
          for (let ai = 0; ai < 9; ai++) {
            const x = (ai / 3) | 0;
            const y = ai % 3;
            const na = step(a, x);
            if (na < 0) continue;
            const nb = step(b, y);
            if (nb < 0) continue;
            const jokers = (x === 2 ? 1 : 0) + (y === 2 ? 1 : 0);
            if (j + jokers > J) continue;
            const realRuns = (x === 1 ? 1 : 0) + (y === 1 ? 1 : 0);
            const ncs = cs + (PAIR_INDEX[na][nb] - d) * P;
            for (let r = Math.max(tCount, realRuns); r <= tCount + hCount; r++) {
              const grp = r - realRuns;
              relax(enc(ncs, j + jokers, g + grp, h2 || grp === 2 ? 1 : 0),
                v0 + (r - tCount) * w, idx, r * 9 + ai);
            }
          }
        }
        layers.push(nextL);
        cur = nextL;
      }
      // סוף המספר: ג'וקרים בקבוצות, ובדיקה שהקבוצות מתחלקות
      nextL = newLayer();
      layerId++;
      for (let idx = 0; idx < cur.keys.length; idx++) {
        const key = cur.keys[idx];
        const h2 = key % 2;
        const g = ((key / 2) | 0) % 9;
        const j = ((key / 18) | 0) % 3;
        const cs = (key / 54) | 0;
        for (let gj = 0; j + gj <= J; gj++) {
          // קבוצה צריכה לפחות אבן אמיתית אחת — ג'וקרים לבדם אינם קבוצה
          if (gj && !g) break;
          if (!groupsFit(g + gj, h2)) continue;
          relax(enc(cs, j + gj, 0, 0), cur.v[idx], idx, gj);
        }
      }
      layers.push(nextL);
      cur = nextL;
    }

    // סוף: כל סדרה פתוחה חייבת להיות באורך 3+, וג'וקרי השולחן נוצלו
    let bestIdx = -1;
    let bestV = -Infinity;
    for (let idx = 0; idx < cur.keys.length; idx++) {
      const key = cur.keys[idx];
      const j = ((key / 18) | 0) % 3;
      const cs = (key / 54) | 0;
      let ok = j >= jt;
      for (let c = 0; c < COLORS && ok; c++) {
        const [a, b] = PAIRS[digit(cs, c)];
        if ((a && a < 3) || (b && b < 3)) ok = false;
      }
      if (!ok) continue;
      const v = cur.v[idx] + (j - jt) * wJoker;
      if (v > bestV) { bestV = v; bestIdx = idx; }
    }
    if (bestIdx < 0) return null;

    /* --- שחזור: אוספים את הבחירות מהסוף להתחלה, ומריצים אותן קדימה --- */
    const choices = new Array(layers.length);
    let at = bestIdx;
    for (let k = layers.length - 1; k >= 0; k--) {
      const ch = layers[k].choice[at];
      choices[k] = k % (COLORS + 1) === COLORS
        ? { gj: ch }
        : { r: (ch / 9) | 0, x: ((ch % 9) / 3) | 0, y: ch % 3 };
      at = layers[k].parent[at];
    }

    const sets = [];
    const placed = [];
    const runs = []; // runs[c] = [slotA, slotB] — מערכי אבנים
    for (let c = 0; c < COLORS; c++) runs.push([[], []]);
    const cap = (s) => Math.min(s.length, 3);
    let jokersLeftTable = jt;
    const takeJoker = () => {
      if (jokersLeftTable > 0) jokersLeftTable--;
      else placed.push(T.JOKER);
      return T.JOKER;
    };

    let k = 0;
    for (let n = 1; n <= MAX; n++) {
      const groupPool = []; // [color, tile]
      for (let c = 0; c < COLORS; c++) {
        const { r, x, y } = choices[k++];
        const cell = tiles[c][n];
        const real = cell.table.slice();
        for (let i = 0; real.length < r; i++) {
          real.push(cell.hand[i]);
          placed.push(cell.hand[i]);
        }
        // אותו סדר כמו ב-DP: המשבצת הקצרה ראשונה
        const slots = runs[c].slice().sort((p, q) => cap(p) - cap(q));
        [x, y].forEach((act, i) => {
          const slot = slots[i];
          if (act === 0) {
            if (slot.length >= 3) sets.push(slot.slice());
            slot.length = 0;
          } else {
            slot.push(act === 1 ? real.pop() : takeJoker());
          }
        });
        runs[c] = slots;
        for (const t of real) groupPool.push([c, t]);
      }
      const { gj } = choices[k++];
      if (groupPool.length + gj) sets.push(...splitGroups(groupPool, gj, takeJoker));
    }
    for (const pair of runs) for (const slot of pair) if (slot.length >= 3) sets.push(slot.slice());

    // אבני היד שלא נכנסו
    const used = placed.slice();
    const rack = [];
    for (const t of hand) {
      const i = used.indexOf(t);
      if (i >= 0) used.splice(i, 1);
      else rack.push(t);
    }
    return { sets, placed, rack, score: bestV };
  }

  /** מחלק אבנים של מספר אחד (וג'וקרים) לקבוצה אחת או שתיים */
  function splitGroups(pool, gj, takeJoker) {
    const total = pool.length + gj;
    const m = total >= 6 ? 2 : 1;
    const groups = Array.from({ length: m }, () => []);
    const colorsIn = groups.map(() => new Set());
    // צבעים שמופיעים פעמיים קודם — לכל קבוצה אחד
    pool.sort((p, q) => pool.filter((z) => z[0] === q[0]).length - pool.filter((z) => z[0] === p[0]).length);
    for (const [c, t] of pool) {
      let target = -1;
      for (let i = 0; i < m; i++) {
        if (colorsIn[i].has(c)) continue;
        if (target < 0 || groups[i].length < groups[target].length) target = i;
      }
      groups[target].push(t);
      colorsIn[target].add(c);
    }
    for (let i = 0; i < gj; i++) {
      let target = 0;
      for (let q = 1; q < m; q++) if (groups[q].length < groups[target].length) target = q;
      groups[target].push(takeJoker());
    }
    return groups;
  }

  global.RummikubSolver = { solve };
})(typeof window !== 'undefined' ? window : globalThis);
