/* =============================================================================
 * chess/pieces.js — סט כלי שחמט מקורי ב-SVG
 * -----------------------------------------------------------------------------
 * עד עכשיו הכלים היו תווי יוניקוד (♚♛♜…), ולכן נראו אחרת בכל מכשיר: דק
 * באחד, עבה באחר, ובאנדרואיד לפעמים אמוג'י. כאן כל כלי מצויר בעצמו, כך
 * שהוא זהה בכל מקום ונראה כמו סט אמיתי — מילוי בהדרגה, קו מתאר אחיד ובסיס.
 *
 * כל כלי בנוי משלוש שכבות, ב-viewBox של 100×100:
 *   1. "צללית" — כל הצורות יחד, ממולאות ומשורטטות בצבע הקו בעובי כפול.
 *      כך מתקבל קו מתאר אחד סביב האיחוד שלהן, בלי קווים פנימיים במקום
 *      שבו צורות חופפות.
 *   2. "מילוי" — אותן צורות בדיוק, בהדרגה, מעל הצללית.
 *   3. "פרטים" — קווים ונקודות (עין הפרש, חריץ הרץ, פסי הצריח).
 *
 * כל SVG מקבל מזהה הדרגה ייחודי משלו: אותו מזהה בשני SVG בדף היה גורם
 * לאחד מהם לצייר עם ההדרגה של השני, או בלי הדרגה בכלל כשהראשון נמחק.
 * =========================================================================== */
(function (root) {
  'use strict';

  /* בסיס משותף לכל הכלים: טבעת ומעמד */
  const BASE =
    '<rect x="21" y="80" width="58" height="11" rx="4.5"/>' +
    '<rect x="27" y="72" width="46" height="10" rx="3.5"/>';

  const SHAPES = {
    p:
      '<circle cx="50" cy="27" r="12.5"/>' +
      '<rect x="36" y="40" width="28" height="7.5" rx="3.75"/>' +
      '<path d="M41 46 Q42.5 62 33 74 H67 Q57.5 62 59 46 Z"/>' + BASE,

    r:
      '<path d="M27 13 H38.5 V20.5 H44.5 V13 H55.5 V20.5 H61.5 V13 H73 V29 Q73 34 68 34 H32 Q27 34 27 29 Z"/>' +
      '<path d="M34 33 H66 L63 73 H37 Z"/>' + BASE,

    b:
      '<circle cx="50" cy="11.5" r="5.5"/>' +
      '<path d="M50 15 C64 26 67.5 41 60.5 53 H39.5 C32.5 41 36 26 50 15 Z"/>' +
      '<rect x="34" y="51.5" width="32" height="7.5" rx="3.75"/>' +
      '<path d="M41.5 58 Q44 66 35 73 H65 Q56 66 58.5 58 Z"/>' + BASE,

    n:
      '<path d="M69 74 C72 55 71 36 60 23 L62.5 10 L52.5 17.5 C42 16.5 31 23 25.5 33 L17.5 45 C15 49.5 18.5 56 25 54.5 L35.5 50.5 C39.5 50 43 48.5 46.5 45.5 C44 56 35 62 32 74 Z"/>' +
      BASE,

    q:
      '<path d="M31 65 L20 27 L36.5 46 L34.5 18 L46.5 42 L50 13 L53.5 42 L65.5 18 L63.5 46 L80 27 L69 65 Z"/>' +
      '<circle cx="20" cy="26" r="5.5"/>' +
      '<circle cx="34.5" cy="17" r="5.5"/>' +
      '<circle cx="50" cy="12" r="5.5"/>' +
      '<circle cx="65.5" cy="17" r="5.5"/>' +
      '<circle cx="80" cy="26" r="5.5"/>' +
      '<rect x="29" y="63" width="42" height="9" rx="3.5"/>' + BASE,

    k:
      '<path d="M46 4 H54 V11 H61 V18.5 H54 V27 H46 V18.5 H39 V11 H46 Z"/>' +
      '<path d="M50 26 C59 26 63 31.5 63.5 37 C71 30.5 84.5 34 83 47 C81.5 57.5 71.5 61 70.5 66 H29.5 C28.5 61 18.5 57.5 17 47 C15.5 34 29 30.5 36.5 37 C37 31.5 41 26 50 26 Z"/>' +
      '<rect x="29" y="63" width="42" height="9" rx="3.5"/>' + BASE
  };

  /* קווי פרט — בצבע הקו על לבן, בהיר ועדין על שחור */
  const DETAILS = {
    p: '',
    r: '<path d="M33.5 34 H66.5 M36.5 66 H63.5"/>',
    b: '<path d="M55.5 27 L46 39.5"/>',
    n:
      '<path d="M61.5 26 C67 40 67.5 56 65.5 71" />' +
      '<circle class="dot" cx="41" cy="30.5" r="3"/>' +
      '<circle class="dot" cx="22.5" cy="48" r="1.8"/>',
    q: '<path d="M33 57 Q50 52 67 57"/>',
    k: '<path d="M50 30 V61 M28.5 56 Q50 49 71.5 56"/>'
  };

  /* פס האור משמאל — מוסיף נפח בלי צל כבד */
  const SHINE = {
    p: '<path d="M43 20 Q45 16 49 15.5" />',
    r: '<path d="M38 38 L36.5 64" />',
    b: '<path d="M44 26 Q40.5 34 41.5 44" />',
    n: '<path d="M33 29 Q38 22.5 46 20.5" />',
    q: '<path d="M37.5 52 L34 60" />',
    k: '<path d="M24 42 Q24.5 37 29 36" />'
  };

  const PALETTE = {
    w: { top: '#ffffff', bottom: '#e3d7c2', line: '#26211c', detail: '#26211c', dot: '#26211c', shine: 'rgba(255,255,255,.95)' },
    b: { top: '#55575f', bottom: '#16171b', line: '#0a0a0c', detail: 'rgba(255,255,255,.32)', dot: '#e9e4d8', shine: 'rgba(255,255,255,.28)' }
  };

  let uid = 0;

  /**
   * מחזיר מחרוזת SVG של כלי.
   * @param {'w'|'b'} color
   * @param {'p'|'n'|'b'|'r'|'q'|'k'} type
   */
  function svg(color, type) {
    const shapes = SHAPES[type];
    const c = PALETTE[color];
    if (!shapes || !c) return '';
    const id = 'cpg' + (++uid);
    return (
      '<svg class="cp" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' +
        '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2=".35" y2="1">' +
          '<stop offset="0" stop-color="' + c.top + '"/>' +
          '<stop offset="1" stop-color="' + c.bottom + '"/>' +
        '</linearGradient></defs>' +
        '<g fill="' + c.line + '" stroke="' + c.line + '" stroke-width="7" stroke-linejoin="round">' + shapes + '</g>' +
        '<g fill="url(#' + id + ')" stroke="none">' + shapes + '</g>' +
        '<g fill="none" stroke="' + c.detail + '" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">' +
          DETAILS[type].replace(/<circle class="dot"/g, '<circle fill="' + c.dot + '" stroke="none"') +
        '</g>' +
        '<g fill="none" stroke="' + c.shine + '" stroke-width="3" stroke-linecap="round">' + SHINE[type] + '</g>' +
      '</svg>'
    );
  }

  const api = { svg: svg, TYPES: Object.keys(SHAPES) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ChessPieces = api;
})(typeof window !== 'undefined' ? window : this);
