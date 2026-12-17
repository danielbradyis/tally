/* Tally words (Oscail Office): TALLY_T.tr(text, vars) and TALLY_T.trn(n, one, other, vars), the pattern of
   office/i18n/README.md. English (en-GB) is the source language: the key is the English text itself, with
   {name} placeholders. No other language ships yet, so tr returns the English with the placeholders filled.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const fill = (s, vars) => vars ? String(s).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : String(s);
  const tr = (text, vars) => fill(text, vars);
  const trn = (n, one, other, vars) => fill(n === 1 ? one : other, Object.assign({ n }, vars || {}));
  root.TALLY_T = { tr, trn };
})(typeof globalThis !== 'undefined' ? globalThis : this);
