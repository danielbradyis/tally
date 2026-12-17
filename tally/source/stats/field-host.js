/* The field of research window on this page (design key title-row-b; FLOW.md version 6: "Field window at "Use Tally
   stats", once, when no field is set"). The window itself is Tally's one copy, source/web/field.js, packed after this
   file by build-stats.mjs; this file gives it the two things it asks its page for: the page's tr() and an element
   maker. Text goes in as text, never as markup. The choice is kept as in Tally: localStorage "tally.field". */
(function (g) {
  'use strict';
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else if (k === 'text') n.textContent = v;
      else if (k === 'class') n.className = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) n.append(k instanceof Node ? k : String(k));
    return n;
  }
  g.TALLY_T = { tr: g.TS.tr };
  g.UI = { el };
})(window);
