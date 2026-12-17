/* Tally icons for the new-look screens (Oscail Office): line drawings on a 24 x 24 grid, 1.7 stroke, round ends,
   the style of shared/icons/STYLE.md. Provenance: drawn for Tally's own design pictures (sheet M1, plan P2,
   analyse A2, home H2, 21 November 2026) and copied from their build scripts; copy and export drawn for the report
   picture S-1 (round 20, tally/docs/mockups/round20-2026-11-22/S-1-report.html, 22 November 2026) and copied from it;
   the dashboard icons (pin, eye, rows, bang) drawn for the true dashboard (D-1, 1 December 2026);
   the calendar (cal) drawn for the label rows of the datasheet (design title-row-b, 27 November 2026);
   info (the ring and dot that opens a test's one-page sheet, job info-symbol, 2 December 2026) is shared/icons/icons.json "info",
   copied unchanged (provenance: shared/icons/PROVENANCE.md, row info);
   the analysis families of the test bar above the datasheet (fdesc, ftwo, fthree, fassoc, fcount, flist, fguide) drawn for the
   stats-first datasheet (job stats-first-ui, 8 December 2026);
   the dock-side window (the side panel moved to the other side, job ux-dockable-panel-fix, 10 December 2026) is
   shared/icons/icons.json "dock-side", copied unchanged (provenance: shared/icons/PROVENANCE.md, row dock-side);
   no outside icon set.
   TallyIcons.svg(name, cls) gives the markup for UI.el's svg option.
   MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const P = {
    chevr: '<path d="M9 5l7 7-7 7"/>', chevl: '<path d="M15 5l-7 7 7 7"/>', chevd: '<path d="M6 9l6 6 6-6"/>', chevu: '<path d="M6 15l6-6 6 6"/>',
    search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
    undo: '<path d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 0 12"/>',
    doc: '<path d="M7 3.5h8l4 4V20.5H7z"/><path d="M10 12h6M10 16h6"/>',
    grid: '<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="M3.5 9.5h17M3.5 14.5h17M9 4.5v15M15 4.5v15"/>',
    result: '<circle cx="6" cy="17" r="2.5"/><circle cx="18" cy="17" r="2.5"/><path d="M6 14.5V8h12v6.5"/>',
    fig: '<path d="M4 20h16M6 20V10h4v10M12 20V5h4v15"/>',
    page: '<path d="M6 3.5h12v17H6z"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    attn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.2v.1"/>',
    tick: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    pencil: '<path d="M4 20l3-1 11-11-2-2L5 17zM14 6l2 2"/>',
    folder: '<path d="M3.5 6.5h6l2 2h9v10h-17z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    dots: '<path d="M6 12h.01M12 12h.01M18 12h.01"/>',
    graph: '<path d="M4 4v16h16M8 16v-4M12 16V8M16 16v-6"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>',
    save: '<path d="M5 4.5h11l3.5 3.5V19.5H5z"/><path d="M8.5 4.5v5h6.5v-5M8.5 19.5v-5.5h7v5.5"/>',
    export: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14"/>',
    pin: '<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>',
    eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    rows: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    bang: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.3h.01"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="8" r="0.5"/><path d="M12 11v5.5"/>',
    cal: '<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
    fdesc: '<path d="M4 6.5h9M4 12h16M4 17.5h12"/><path d="M13 4.5v4M20 10v4M16 15.5v4"/>',
    ftwo: '<path d="M7.5 7.5V4.5h9v3"/><circle cx="7.5" cy="12" r="1.6"/><circle cx="7.5" cy="17.5" r="1.6"/><circle cx="16.5" cy="11" r="1.6"/><circle cx="16.5" cy="16" r="1.6"/>',
    fthree: '<path d="M5 6.5V4h14v2.5"/><circle cx="5" cy="11.5" r="1.5"/><circle cx="5" cy="17" r="1.5"/><circle cx="12" cy="10" r="1.5"/><circle cx="12" cy="15.5" r="1.5"/><circle cx="19" cy="12.5" r="1.5"/><circle cx="19" cy="18" r="1.5"/>',
    fassoc: '<path d="M4 4v16h16"/><path d="M7 17L19 7"/><circle cx="9.5" cy="12.5" r="1.2"/><circle cx="13.5" cy="13" r="1.2"/><circle cx="16" cy="8.5" r="1.2"/>',
    fcount: '<path d="M4 5.5h16v13H4z"/><path d="M12 5.5v13M4 12h16"/>',
    flist: '<path d="M4 6h11M4 11h11M4 16h6"/><circle cx="16.5" cy="15.5" r="3"/><path d="M18.7 17.7l2 2"/>',
    dock: '<path d="M5.5 16V9.5A1.5 1.5 0 0 1 7 8h3v8z"/><path d="M3 18.5v-10a3 3 0 0 1 3-3h15v10a3 3 0 0 1-3 3z"/>',
    fguide: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.4v.6M12 16.6v.1"/>',
  };
  const svg = (n, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;
  root.TallyIcons = { svg, names: Object.keys(P) };
})(typeof globalThis !== 'undefined' ? globalThis : this);
