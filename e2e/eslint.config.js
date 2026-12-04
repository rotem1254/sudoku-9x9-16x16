/* בדיקה סטטית לקוד האתר (מריצים משורש המאגר: npm run lint בתוך e2e). העיקר: no-undef — שם
   שלא הוגדר נופל רק כשהשורה הזאת רצה, ובמשחקים יש מסלולים שבדיקה לא תמיד
   מגיעה אליהם. */
'use strict';

const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  {
    files: ['js/**/*.js', 'sw.js'],
    ...js.configs.recommended,
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: { ...globals.browser, ...globals.serviceworker, module: 'readonly' },
    },
    rules: {
      ...js.configs.recommended.rules,
      // catch ריק הוא דפוס מכוון כאן: אחסון חסום, שיתוף שבוטל — ממשיכים בלי
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-unused-vars': ['error', { caughtErrors: 'none', args: 'after-used' }],
    },
  },
];
