#!/usr/bin/env node
/* =============================================================================
 * tools/rummikub-arena.js — זירת קרבות בין רמות היריב ברמי קוב
 * -----------------------------------------------------------------------------
 *   node tools/rummikub-arena.js expert hard            300 משחקים, 2 שחקנים
 *   node tools/rummikub-arena.js expert hard --games 1000 --players 4
 *   node tools/rummikub-arena.js expert hard --lock      עם נעילת ג'וקר
 *
 * ברמי קוב השונות עצומה: 103:97 נראה כמו יתרון וזה רעש. לכן:
 *   - כל seed משוחק פעמיים, פעם בכל מושב (זוגות מזווגים) — מבטל את מזל החלוקה
 *   - בארבעה שחקנים: הנבדק מול שלושה עותקים של היריב, במושב מתחלף
 *   - התוצאה מדווחת עם רווח סמך 95%, ויש גם הפרש ניקוד ממוצע
 *   - רץ על כל הליבות (worker_threads)
 *
 * רמה "אמיתית" נחשבת טובה יותר רק כשהרווח כולו מעל 50% (או 25% בארבעה).
 * =========================================================================== */
'use strict';

const path = require('path');
const os = require('os');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

const ROOT = path.join(__dirname, '..');

function loadAI() {
  require(path.join(ROOT, 'js', 'rummikub', 'engine.js'));
  require(path.join(ROOT, 'js', 'rummikub', 'solver.js'));
  require(path.join(ROOT, 'js', 'rummikub', 'ai.js'));
  return { Rummikub: globalThis.Rummikub, AI: globalThis.RummikubAI };
}

/** משחק אחד. seats[i] = הרמה של מושב i. מחזיר מנצח, ניקוד וזמנים */
function playGame(Rummikub, AI, seed, seats, lock) {
  const game = new Rummikub({ seed, players: seats.length, rules: { jokerLock: lock } });
  let turns = 0;
  let worst = 0;
  let total = 0;
  const per = seats.map(() => ({ ms: 0, n: 0 }));
  while (!game.finished && turns < 1000) {
    const p = game.turn;
    const t0 = process.hrtime.bigint();
    AI.playTurn(game, seats[p]);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    per[p].ms += ms;
    per[p].n++;
    worst = Math.max(worst, ms);
    total += ms;
    turns++;
  }
  return { winner: game.winner, scores: game.finalScores(), turns, worst, per, stuck: !game.finished };
}

if (!isMainThread) {
  const { Rummikub, AI } = loadAI();
  const { jobs, lock, tweak } = workerData;
  for (const [level, params] of Object.entries(tweak || {})) {
    AI.LEVELS[level] = Object.assign({}, AI.LEVELS[level.replace(/\+.*$/, '')], params);
  }
  const out = [];
  for (const j of jobs) {
    const r = playGame(Rummikub, AI, j.seed, j.seats, lock);
    out.push({ ...j, ...r });
  }
  parentPort.postMessage(out);
} else {
  main();
}

function main() {
  const args = process.argv.slice(2);
  const flag = (name, def) => {
    const i = args.indexOf('--' + name);
    return i >= 0 ? args[i + 1] : def;
  };
  const [A, B] = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && args[i - 1] !== '--lock'));
  /* --a key=val,key=val / --b ...: גרסה של הרמה עם פרמטרים אחרים. הרמה
     מקבלת שם חדש (expert+1) כדי שלא תתבלבל עם המקורית */
  const parse = (str) => Object.fromEntries((str || '').split(',').filter(Boolean).map((kv) => {
    const [k, v] = kv.split('=');
    return [k, v === 'true' ? true : v === 'false' ? false : v === 'null' ? null : Number(v)];
  }));
  const tweak = {};
  let levelA = A;
  let levelB = B;
  if (flag('a')) { levelA = A + '+a'; tweak[levelA] = parse(flag('a')); }
  if (flag('b')) { levelB = B + '+b'; tweak[levelB] = parse(flag('b')); }
  if (!A || !B) {
    console.log('usage: node tools/rummikub-arena.js <levelA> <levelB> [--games N] [--players 2|3|4] [--seed S] [--lock]');
    process.exit(1);
  }
  const games = Number(flag('games', 300));
  const players = Number(flag('players', 2));
  const seed0 = Number(flag('seed', 1));
  const lock = args.includes('--lock');

  // כל seed: A בכל מושב בתורו, וכל השאר B
  const jobs = [];
  for (let g = 0; g < games; g++) {
    const seat = g % players;
    const seats = new Array(players).fill(levelB);
    seats[seat] = levelA;
    jobs.push({ seed: seed0 + Math.floor(g / players), seat, seats });
  }

  const threads = Math.min(os.cpus().length, jobs.length);
  const chunks = Array.from({ length: threads }, () => []);
  jobs.forEach((j, i) => chunks[i % threads].push(j));

  const t0 = Date.now();
  Promise.all(chunks.map((c) => new Promise((resolve, reject) => {
    const w = new Worker(__filename, { workerData: { jobs: c, lock, tweak } });
    w.on('message', resolve);
    w.on('error', reject);
  }))).then((parts) => report([].concat(...parts), { A: levelA + (flag('a') ? '(' + flag('a') + ')' : ''), B: levelB + (flag('b') ? '(' + flag('b') + ')' : ''), players, lock, ms: Date.now() - t0 }));
}

function report(results, o) {
  let wins = 0;
  let draws = 0;
  let diff = 0;
  let worst = 0;
  let stuck = 0;
  const time = { A: { ms: 0, n: 0 }, B: { ms: 0, n: 0 } };
  for (const r of results) {
    if (r.winner === r.seat) wins++;
    if (r.winner < 0) draws++;
    if (r.stuck) stuck++;
    // הפרש: הנבדק מול ממוצע היריבים
    const others = r.scores.filter((_, i) => i !== r.seat);
    diff += r.scores[r.seat] - others.reduce((a, b) => a + b, 0) / others.length;
    worst = Math.max(worst, r.worst);
    r.per.forEach((p, i) => {
      const k = i === r.seat ? 'A' : 'B';
      time[k].ms += p.ms;
      time[k].n += p.n;
    });
  }
  const n = results.length;
  const p = wins / n;
  const se = Math.sqrt((p * (1 - p)) / n);
  const base = 1 / o.players;
  const lo = p - 1.96 * se;
  const hi = p + 1.96 * se;
  const pct = (x) => (100 * x).toFixed(1) + '%';
  console.log(`${o.A} מול ${o.B} · ${o.players} שחקנים${o.lock ? ' · נעילת ג\'וקר' : ''} · ${n} משחקים · ${(o.ms / 1000).toFixed(1)}s`);
  console.log(`  ניצחונות ${o.A}: ${wins} (${pct(p)}, רווח סמך 95%: ${pct(lo)}–${pct(hi)}; בסיס ${pct(base)})`);
  console.log(`  הפרש ניקוד ממוצע למשחק: ${(diff / n).toFixed(1)}   ·   בלי מנצח: ${draws}   ·   תקועים: ${stuck}`);
  console.log(`  זמן תור ממוצע: ${o.A} ${(time.A.ms / Math.max(1, time.A.n)).toFixed(2)}ms, ${o.B} ${(time.B.ms / Math.max(1, time.B.n)).toFixed(2)}ms · הגרוע ביותר ${worst.toFixed(0)}ms`);
  const verdict = lo > base ? 'עדיף — מובהק' : hi < base ? 'גרוע — מובהק' : 'לא מובהק';
  console.log(`  ${verdict}`);
}
