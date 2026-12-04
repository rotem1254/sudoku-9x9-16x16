/* =============================================================================
 * tools/make-share.js — איך האתר נראה כשמשתפים קישור אליו
 * -----------------------------------------------------------------------------
 * הרצה:  node tools/make-share.js          תמונות + תגיות + sitemap
 *        node tools/make-share.js --meta   תגיות + sitemap בלבד (בלי דפדפן)
 *        node tools/make-share.js --check  בודק שהתגיות מעודכנות (ל-CI)
 *
 * הבעיה: קישור לאתר בוואטסאפ הופיע כשורת טקסט חשופה — בלי תמונה, בלי
 * כותרת. לאתר שמופץ מפה לאוזן, התצוגה המקדימה היא הפרסומת היחידה שלו.
 *
 * מה נוצר:
 *   og/<משחק>.jpg   תמונת 1200×630 לכל משחק ולמרכז, מצוירת מאותו איור של
 *                   האריח במרכז — אותו עיצוב, בלי עותק שצריך לתחזק
 *   <head>          בלוק תגיות Open Graph / Twitter / canonical בכל דף,
 *                   בין <!-- share:start --> ל-<!-- share:end -->. הכותרת
 *                   והתיאור נלקחים מה-<title> וה-description שכבר בדף —
 *                   מקור אחד, כך שתיאור שמשתנה מתעדכן גם בשיתוף
 *   sitemap.xml, robots.txt
 *
 * ציור התמונות דורש Playwright (כלי פיתוח בלבד, האתר עצמו בלי תלויות).
 * כתובת התמונה כוללת ?v=hash של התוכן: וואטסאפ שומר תצוגה מקדימה לפי
 * כתובת, ותמונה מעודכנת בלי כתובת חדשה פשוט לא הייתה נראית.
 * =========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'og');

/** הכתובת הציבורית. תגיות שיתוף חייבות כתובות מלאות. */
const SITE = 'https://sudoku-9x9-16x16.vercel.app';

const MODE = process.argv.includes('--check') ? 'check'
  : process.argv.includes('--meta') ? 'meta' : 'all';

/**
 * הדפים, השורה הקצרה שמופיעה בתמונה, וצבעי הרקע שלה (בהיר לכהה; ink:
 * 'dark' לרקע בהיר). הצבעים נלקחו מאיורי האריחים ב-hub.css — שם הרקע הוא
 * מעברי צבע ודוגמאות בלי צבע אחיד אחד שאפשר לחלץ. ה-id הוא שם הקובץ בלי .html,
 * וגם הכתובת הנקייה ב-Vercel (cleanUrls).
 */
const PAGES = [
  { id: 'index',      tagline: '13 משחקים בדפדפן — בלי התקנה, בלי חשבון' },
  { id: 'sudoku',     tagline: '9×9, 16×16 ואלכסון — עם פתקים ורמזים', bg: ['#3d7bff', '#1d36a8'] },
  { id: 'solitaire',  tagline: 'קלונדייק קלאסי, מותאם לטלפון', bg: ['#1ea474', '#0b4f37'] },
  { id: 'rummikub',   tagline: '106 אבנים מול יריבים ממוחשבים', bg: ['#e0702f', '#8e3511'] },
  { id: 'blockblast', tagline: 'לוח 8×8, ניקוי שורות וקומבו', bg: ['#7a52f0', '#3f1f9c'] },
  { id: '2048',       tagline: 'מחליקים, ממזגים ומגיעים ל-2048', bg: ['#ffd95a', '#e9a514'], ink: 'dark' },
  { id: 'bubbles',    tagline: 'יורים, מחברים שלוש ומפילים ענפים', bg: ['#6a8cff', '#8a3fe6'] },
  { id: 'mahjong',    tagline: 'פריסת הצב — וכל חלוקה פתירה', bg: ['#27885f', '#0c3f29'] },
  { id: 'tetris',     tagline: 'סיבוב SRS, שמירה וחלק רפאים', bg: ['#1d2357', '#070912'] },
  { id: 'snake',      tagline: 'אוכלים, גדלים ולא נתקעים', bg: ['#6fa832', '#2f5d14'] },
  { id: 'chess',      tagline: 'מול המחשב בארבע רמות, או מול חבר', bg: ['#8b5e3c', '#33200f'] },
  { id: 'blackjack',  tagline: 'ארבע רמות, עם המלצה בכל מהלך', bg: ['#2b8268', '#0f3d33'] },
  { id: 'poker',      tagline: 'טקסס הולדם מול עד 5 יריבים', bg: ['#a7404f', '#43131d'] },
  { id: 'backgammon', tagline: 'מול רשת נוירונים, או מול חבר', bg: ['#9a6c3a', '#4a2a17'] },
];

const W = 1200;
const H = 630;

const fileOf = (p) => p.id + '.html';
const urlOf = (p) => SITE + (p.id === 'index' ? '/' : '/' + p.id);
const imgFile = (p) => path.join(OUT, p.id + '.jpg');

const esc = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unesc = (s) => String(s)
  .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/* --------------------------------------------------------------------- */
/* ציור התמונות                                                            */
/* --------------------------------------------------------------------- */

async function renderImages() {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch (e) {
    console.error('ציור התמונות דורש Playwright. בלי דפדפן אפשר להריץ עם --meta.');
    process.exit(1);
  }
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await page.goto('file://' + path.join(ROOT, 'index.html'));
  // אנימציות הכניסה של הדף (דהייה, אריחים) היו נתפסות באמצע בצילום
  await page.addStyleTag({ content: '*, *::before, *::after { animation: none !important; transition: none !important; }' });
  await page.evaluate(() => document.fonts.ready);

  for (const p of PAGES) {
    await page.evaluate(compose, { id: p.id, tagline: p.tagline, bg: p.bg, ink: p.ink, W, H });
    await page.waitForTimeout(60);
    await page.screenshot({ path: imgFile(p), type: 'jpeg', quality: 86 });
    const kb = Math.round(fs.statSync(imgFile(p)).size / 1024);
    console.log('  og/' + p.id + '.jpg  ' + kb + ' KB');
  }
  await browser.close();
}

/**
 * רץ בתוך הדף של המרכז: בונה את הקומפוזיציה מעל הכול. האיורים משוכפלים
 * מהאריחים עצמם, כך ש-hub.css מצייר אותם — אין כאן העתק של שום איור.
 */
function compose({ id, tagline, bg, ink, W, H }) {
  document.documentElement.setAttribute('data-theme', 'light');
  document.querySelectorAll('.app, .modal, .toast, .skip-link').forEach((n) => { n.style.display = 'none'; });
  let stage = document.getElementById('ogStage');
  if (stage) stage.remove();
  stage = document.createElement('div');
  stage.id = 'ogStage';
  document.body.appendChild(stage);

  const artOf = (gid) => {
    const card = document.querySelector('a.game-card[href^="' + gid + '.html"]');
    return card && card.querySelector('.game-art').cloneNode(true);
  };

  /* גודל האיור נקבע לפי המידה הטבעית שלו, כי כל איור בנוי בגודל אחר */
  const fit = (art, box, fill) => {
    art.style.setProperty('--art-scale', '1');
    const span = art.querySelector(':scope > span');
    if (!span) return;
    const r = span.getBoundingClientRect();
    const k = (box * fill) / Math.max(r.width, r.height, 1);
    art.style.setProperty('--art-scale', String(k));
  };

  const css = `
    #ogStage, #ogStage * { transition: none !important; animation: none !important; }
    #ogStage { position: fixed; inset: 0; width: ${W}px; height: ${H}px; z-index: 9999; overflow: hidden;
      display: flex; align-items: center; gap: 56px; padding: 0 72px; direction: rtl; font-family: Rubik, sans-serif; }
    #ogStage .og-text { flex: 1; min-width: 0; }
    #ogStage .og-brand { display: inline-flex; align-items: center; gap: 12px; padding: 9px 20px 9px 16px;
      border-radius: 999px; font-size: 26px; font-weight: 800; margin-bottom: 30px; }
    #ogStage .og-brand .logo-mark { width: 34px; height: 34px; }
    #ogStage h1 { margin: 0; font-size: 112px; line-height: 1; font-weight: 900; letter-spacing: -.03em; }
    #ogStage h1 em { font-style: normal; background: linear-gradient(120deg, #4d7cff, #8a4dff 50%, #ff5c9a);
      -webkit-background-clip: text; background-clip: text; color: transparent; }
    #ogStage p { margin: 22px 0 0; font-size: 34px; line-height: 1.3; font-weight: 600; }
    #ogStage .og-chips { display: flex; gap: 12px; margin-top: 38px; }
    #ogStage .og-chips span { white-space: nowrap; padding: 10px 20px; border-radius: 999px; font-size: 24px; font-weight: 700; }
    #ogStage .og-art { flex: none; width: 440px; height: 440px; border-radius: 56px; aspect-ratio: auto;
      box-shadow: 0 40px 80px -30px rgba(0,0,0,.55), inset 0 2px 0 rgba(255,255,255,.3); }
    #ogStage .og-art::before { opacity: .35; }
    #ogStage.is-hub h1 { font-size: 96px; }
    #ogStage.is-hub p { font-size: 30px; }
    #ogStage .og-collage { flex: none; width: 430px; height: 430px; display: grid;
      grid-template-columns: repeat(3, 1fr); gap: 18px; transform: rotate(-6deg); }
    #ogStage .og-collage .game-art { aspect-ratio: 1; border-radius: 30px; box-shadow: 0 20px 40px -20px rgba(0,0,0,.5); }
  `;
  const style = document.createElement('style');
  style.textContent = css;
  stage.appendChild(style);

  const text = document.createElement('div');
  text.className = 'og-text';
  const chips = ['בחינם', 'בלי התקנה', 'עובד גם בלי אינטרנט'];

  if (id === 'index') {
    stage.classList.add('is-hub');
    stage.style.background =
      'radial-gradient(700px 500px at 85% 10%, rgba(138,77,255,.22), transparent 70%),' +
      'radial-gradient(600px 500px at 10% 100%, rgba(77,124,255,.25), transparent 70%), #eef0f7';
    stage.style.color = '#16181d';
    text.innerHTML =
      '<div class="og-brand"><span class="logo-mark"></span>מרכז המשחקים</div>' +
      '<h1>מה <em>משחקים</em><br>היום?</h1><p></p><div class="og-chips"></div>';
    text.querySelector('p').textContent = tagline;
    stage.appendChild(text);
    const collage = document.createElement('div');
    collage.className = 'og-collage';
    ['sudoku', 'chess', 'solitaire', 'tetris', '2048', 'backgammon', 'blockblast', 'mahjong', 'snake']
      .forEach((g) => { const a = artOf(g); if (a) collage.appendChild(a); });
    stage.appendChild(collage);
    collage.querySelectorAll('.game-art').forEach((a) => fit(a, 131, 0.62));
  } else {
    const art = artOf(id);
    const dark = ink === 'dark';
    stage.style.background =
      'radial-gradient(900px 700px at 100% 0%, rgba(255,255,255,' + (dark ? '.35' : '.14') + '), transparent 65%),' +
      'linear-gradient(200deg, ' + bg[0] + ', ' + bg[1] + ')';
    stage.style.color = dark ? '#16181d' : '#fff';
    const title = document.querySelector('a.game-card[href^="' + id + '.html"] .game-title').textContent;
    text.innerHTML = '<div class="og-brand"><span class="logo-mark"></span>מרכז המשחקים</div><h1></h1><p></p><div class="og-chips"></div>';
    text.querySelector('h1').textContent = title;
    text.querySelector('p').textContent = tagline;
    text.querySelector('p').style.opacity = '.86';
    stage.appendChild(text);
    art.classList.add('og-art');
    stage.appendChild(art);
    fit(art, 440, 0.62);
  }

  const glass = stage.style.color === 'rgb(255, 255, 255)'
    ? 'background: rgba(255,255,255,.16); border: 2px solid rgba(255,255,255,.22);'
    : 'background: rgba(255,255,255,.7); border: 2px solid rgba(22,24,29,.08);';
  text.querySelector('.og-brand').setAttribute('style', glass);
  const chipBox = text.querySelector('.og-chips');
  chips.forEach((c) => {
    const s = document.createElement('span');
    s.textContent = c;
    s.setAttribute('style', glass);
    chipBox.appendChild(s);
  });
}

/* --------------------------------------------------------------------- */
/* תגיות ב-<head>                                                          */
/* --------------------------------------------------------------------- */

function metaBlock(p, html) {
  const title = unesc((html.match(/<title>([^<]*)<\/title>/) || [])[1] || 'מרכז המשחקים');
  const desc = unesc((html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '');
  const img = imgFile(p);
  const v = fs.existsSync(img)
    ? '?v=' + crypto.createHash('sha256').update(fs.readFileSync(img)).digest('hex').slice(0, 8)
    : '';
  const image = SITE + '/og/' + p.id + '.jpg' + v;
  const alt = p.id === 'index' ? 'מרכז המשחקים — ' + p.tagline : title.split(' · ')[0] + ' — ' + p.tagline;

  const tags = [
    ['link', 'canonical', urlOf(p)],
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', 'מרכז המשחקים'],
    ['property', 'og:locale', 'he_IL'],
    ['property', 'og:url', urlOf(p)],
    ['property', 'og:title', title],
    ['property', 'og:description', desc],
    ['property', 'og:image', image],
    ['property', 'og:image:type', 'image/jpeg'],
    ['property', 'og:image:width', String(W)],
    ['property', 'og:image:height', String(H)],
    ['property', 'og:image:alt', alt],
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'twitter:title', title],
    ['name', 'twitter:description', desc],
    ['name', 'twitter:image', image],
  ];
  const lines = tags.map(([kind, key, val]) => kind === 'link'
    ? `  <link rel="canonical" href="${esc(val)}">`
    : `  <meta ${kind}="${key}" content="${esc(val)}">`);
  return '  <!-- share:start — נוצר ע"י tools/make-share.js, לא לערוך ידנית -->\n' +
    lines.join('\n') + '\n  <!-- share:end -->\n';
}

const BLOCK_RE = /  <!-- share:start[\s\S]*?<!-- share:end -->\n/;

function withMeta(p, html) {
  const block = metaBlock(p, html);
  if (BLOCK_RE.test(html)) return html.replace(BLOCK_RE, () => block);
  // בפעם הראשונה — מיד אחרי ה-description, כדי שכל תגיות התיאור יישבו יחד
  return html.replace(/(  <meta name="description" content="[^"]*">\n)/, (m) => m + block);
}

function sitemap() {
  const urls = PAGES.map((p) => `  <url><loc>${urlOf(p)}</loc></url>`).join('\n');
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls + '\n</urlset>\n';
}

const robots = () => 'User-agent: *\nAllow: /\n\nSitemap: ' + SITE + '/sitemap.xml\n';

/* --------------------------------------------------------------------- */

(async () => {
  if (MODE === 'all') {
    console.log('תמונות שיתוף:');
    await renderImages();
  }

  const stale = [];
  const put = (rel, next) => {
    const abs = path.join(ROOT, rel);
    const prev = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
    if (prev === next) return;
    stale.push(rel);
    if (MODE !== 'check') fs.writeFileSync(abs, next);
  };

  for (const p of PAGES) {
    const rel = fileOf(p);
    const html = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const next = withMeta(p, html);
    if (next === html && !BLOCK_RE.test(html)) {
      console.error('לא נמצא <meta name="description"> ב-' + rel);
      process.exit(1);
    }
    put(rel, next);
    if (!fs.existsSync(imgFile(p))) {
      console.error('חסרה תמונת שיתוף: og/' + p.id + '.jpg — יש להריץ node tools/make-share.js');
      process.exit(1);
    }
  }
  put('sitemap.xml', sitemap());
  put('robots.txt', robots());

  if (MODE === 'check') {
    if (stale.length) {
      console.error('תגיות השיתוף לא מעודכנות. יש להריץ: node tools/make-share.js --meta');
      stale.forEach((s) => console.error('  - ' + s));
      process.exit(1);
    }
    console.log('תגיות השיתוף מעודכנות.');
    return;
  }
  console.log(stale.length ? 'עודכנו:\n' + stale.map((s) => '  - ' + s).join('\n') : 'הכול מעודכן.');
})();
