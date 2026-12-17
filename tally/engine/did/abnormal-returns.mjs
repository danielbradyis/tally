// Finance event study of abnormal returns (catalogue 9.16; TA-G9-12). Not the difference-in-differences event study
// of event.mjs: this one asks whether share (or other asset) returns around an event differ from what a market model
// fitted before the event predicts.
// Clean-room, from the formulas of: MacKinlay 1997 (J Econ Lit 35:13-39: market model, abnormal and cumulative
// abnormal returns, forecast-error variance); Brown and Warner 1985 (J Financ Econ 14:3-31: market-adjusted returns,
// cross-sectional t); Patell 1976 (J Account Res 14:246-276); Boehmer, Musumeci and Poulsen 1991 (J Financ Econ
// 30:253-272); Kolari and Pynnonen 2010 (Rev Financ Stud 23:3996-4025); Corrado 1989 (J Financ Econ 23:385-395) with
// the standardised ranks of Corrado and Zivney 1992; Dimson 1979 (J Financ Econ 7:197-226). No code of R estudy2,
// eventstudies or EventStudy (GPL) was read; their numbers and NumPy/statsmodels numbers are used in the tests only.
//
// Interface:
//   (events: [{ name, firm?, returns, day0, market? }]; firm: see "Experimental units" below)
//   const ar = createAbnormalReturns({ dist });        // dist: boost-dist.mjs (tTwoSided, normSf)
//   ar.study({ market, events }, opts)
// market: one return per calendar day. events: [{ name, returns, day0, market? }]: returns on the same calendar as
//   market (same length; null or NaN = missing), day0 the position (0-based) of the event day; market? replaces the
//   shared market series for that event (another index on the same calendar).
// opts: estimation [a, b] and event [c, d]: days relative to day0, whole numbers, a <= b < c <= d (the estimation
//     window must end before the event window starts, or the event would shape its own benchmark: refused);
//   windows { name: [lo, hi] } inside the event window (default { event: [c, d] }): each gets its own tests;
//   model 'market' (default: R = alpha + beta Rm + e by least squares on the estimation window) |
//     'dimson' (regressors Rm of the day before, the day and the day after; slope = their sum; for thin trading;
//       needs one day between the windows, b < c - 1, because the last estimation day reads the market of the day after) |
//     'marketAdjusted' (abnormal = R - Rm; nothing fitted);
//   missingEstimation 'refuse' (default) | 'omit' (fit on the estimation days that are present; reported as daysUsed).
//     A missing return inside the event window is always refused: a cumulative return over a gap is not defined here.
//   minSharedDays (default 30): fewest shared estimation days for a pair of events to enter the mean correlation.
// Result, per event: alpha, beta, residSd (s, on df = days used - coefficients), abnormal (AR per event-window day),
//   forecastSd (s sqrt(1 + x'(X'X)^-1 x); 'marketAdjusted': the SD of R - Rm on days used - 1 df), sar = AR / forecastSd,
//   car and scar = sum(sar) / sqrt(L) per window (L days).
// Tests across the n events, per window and per event-window day (byDay), all two-sided:
//   t        mean CAR / (SD of CAR / sqrt(n)), t on n - 1 df (cross-sectional t);
//   patell   sum(SCAR) / sqrt(sum(d_i / (d_i - 2))), normal (d_i = residual df of event i);
//   bmp      mean SCAR / (SD of SCAR / sqrt(n)), t on n - 1 df (robust to a variance change at the event);
//   bmpAdj   bmp * sqrt((1 - rbar) / (1 + (n - 1) rbar)), t on n - 1 df, rbar the mean pairwise correlation of the
//            estimation-window abnormal returns on the calendar days a pair shares. Only when every event has the same
//            day0 (the case it is derived for); notAssessable when 1 + (n - 1) rbar <= 0 or no pair shares enough days;
//   corrado  rank test: K = mid-rank of each abnormal return among the event's estimation and event days, U = K / (1 +
//            days) - 1/2, z = sum over the window of the daily mean U / (sqrt(L) S), S = root mean square of the daily
//            mean U over all days; normal. Only when no estimation day is missing.
// Events sharing calendar days are correlated: t, patell and bmp then reject too often (warning
//   'events-share-calendar-days'); bmpAdj is the statistic to read when the event day is common.
// Experimental units: an event may carry `firm` (a name or number: the asset). With it on every event, two events of
//   one firm on the same day are refused ('repeated-event') and two whose windows (first estimation day to last event
//   day) share a calendar day are refused ('overlapping-events': one event would sit in the other's benchmark, and
//   the two cumulative returns would share days), whatever market series each uses. Names are compared as text without
//   the spaces around them. Without `firm` on every event the check is partial or impossible: warning
//   'units-not-checked', said in conventions.units.
// A statistic that cannot be computed is null, with the reason in `notes`, never NaN. Every refusal is
//   { ok: false, reason, message }.
import { invert } from './did.mjs';

const refuse = (reason, message) => ({ ok: false, reason, message });
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => Number.isInteger(v);
const isName = (u) => (typeof u === 'string' && u.trim() !== '') || typeof u === 'boolean' || isNum(u);
const T_REF = 't, n - 1 df';   // named in every result: bmp and bmpAdj are often read against the normal; t on n - 1 df is the more cautious
const MODELS = { market: [0], dimson: [-1, 0, 1], marketAdjusted: null };

function midRanks(a) {
  const idx = a.map((_, i) => i).sort((i, j) => a[i] - a[j]), r = new Array(a.length);
  for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && a[idx[j + 1]] === a[idx[i]]) j++; const rank = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[idx[k]] = rank; i = j + 1; }
  return r;
}
const meanSd = (a) => { const n = a.length; let m = 0; for (const v of a) m += v; m /= n; let s = 0; for (const v of a) s += (v - m) ** 2; return { m, sd: n > 1 ? Math.sqrt(s / (n - 1)) : NaN }; };

export function createAbnormalReturns({ dist } = {}) {
  if (!dist || typeof dist.tTwoSided !== 'function' || typeof dist.normSf !== 'function') throw new Error('createAbnormalReturns needs the distributions adapter (loadDist)');
  const pZ = (z) => 2 * dist.normSf(Math.abs(z));

  function study(data, opts = {}) {
    const model = opts.model ?? 'market', missing = opts.missingEstimation ?? 'refuse', minShared = opts.minSharedDays ?? 30;
    if (!(model in MODELS)) return refuse('bad-option', 'The model must be "market", "dimson" or "marketAdjusted".');
    if (missing !== 'refuse' && missing !== 'omit') return refuse('bad-option', 'missingEstimation must be "refuse" or "omit".');
    if (!isInt(minShared) || minShared < 3) return refuse('bad-option', 'minSharedDays must be a whole number, at least 3.');
    const est = opts.estimation, evw = opts.event;
    const okWin = (w) => Array.isArray(w) && w.length === 2 && isInt(w[0]) && isInt(w[1]) && w[0] <= w[1];
    if (!okWin(est) || !okWin(evw)) return refuse('bad-window', 'The estimation and event windows must each be two whole numbers [first day, last day] relative to the event day.');
    const [a, b] = est, [c, d] = evw;
    if (b >= c && a <= d) return refuse('overlapping-windows', 'The estimation window (days ' + a + ' to ' + b + ') overlaps the event window (days ' + c + ' to ' + d + '): the event would shape its own benchmark. The estimation window must end before the event window starts.');
    if (a > d) return refuse('overlapping-windows', 'The estimation window (days ' + a + ' to ' + b + ') lies after the event window (days ' + c + ' to ' + d + '): it must end before the event window starts.');
    if (model === 'dimson' && b >= c - 1) return refuse('overlapping-windows', 'With the Dimson model the last estimation day uses the market return of the day after it, so there must be one day between the estimation window (ends on day ' + b + ') and the event window (starts on day ' + c + '): end the estimation window on day ' + (c - 2) + ' or earlier.');
    const L = d - c + 1, Te = b - a + 1;
    const windows = opts.windows ?? { event: [c, d] };
    if (!windows || typeof windows !== 'object' || Array.isArray(windows) || !Object.keys(windows).length) return refuse('bad-window', 'windows must be { name: [first day, last day] }.');
    for (const [k, w] of Object.entries(windows)) if (!okWin(w) || w[0] < c || w[1] > d) return refuse('bad-window', 'Window "' + k + '" must be two whole numbers inside the event window (days ' + c + ' to ' + d + ').');
    if (!data || !Array.isArray(data.events) || !data.events.length) return refuse('bad-input', 'Data need events = [{ name, returns, day0 }] and a market series.');
    const lags = MODELS[model], k = lags ? lags.length : 0, pad = model === 'dimson' ? 1 : 0;
    const p = lags ? k + 1 : 1;                      // coefficients fitted (market-adjusted: the mean is not fitted, the SD uses n - 1)
    if (Te < p + 3) return refuse('too-few-estimation-days', 'The estimation window has ' + Te + ' days; at least ' + (p + 3) + ' are needed.');

    // Experimental units: one firm may not enter twice with the same event day, nor with windows that share days.
    let allFirms = true;
    const byFirm = new Map();
    for (let i = 0; i < data.events.length; i++) {
      const ev = data.events[i];
      if (!ev || !isName(ev.firm)) { allFirms = false; continue; }
      if (!isInt(ev.day0)) continue;                    // refused below with its own message
      const key = String(ev.firm).trim(), prev = byFirm.get(key) ?? [];
      for (const j of prev) {
        const gap = Math.abs(data.events[j].day0 - ev.day0);
        if (gap === 0) return refuse('repeated-event', 'Firm "' + key + '" has the same event day twice (events ' + (j + 1) + ' and ' + (i + 1) + '). Each event may enter once: a repeated event is not a new observation and would make every test too confident.');
        if (gap <= d - a) return refuse('overlapping-events', 'Firm "' + key + '" has two events ' + gap + ' days apart (events ' + (j + 1) + ' and ' + (i + 1) + '), so their windows share calendar days: one event would sit inside the other\'s windows and the two results would not be independent. Keep one, or shorten the windows.');
      }
      prev.push(i); byFirm.set(key, prev);
    }
    const events = [], n = data.events.length;
    for (let i = 0; i < n; i++) {
      const ev = data.events[i], label = 'Event ' + (i + 1) + (ev && ev.name != null ? ' (' + ev.name + ')' : '');
      const mk = ev?.market ?? data.market;
      if (!ev || !Array.isArray(ev.returns) || !Array.isArray(mk)) return refuse('bad-input', label + ': returns and a market series are needed.');
      if (ev.returns.length !== mk.length) return refuse('bad-input', label + ': the returns (' + ev.returns.length + ' days) and the market series (' + mk.length + ' days) must cover the same calendar.');
      if (!isInt(ev.day0)) return refuse('bad-input', label + ': day0 must be the position of the event day (a whole number).');
      const N = mk.length, r = ev.returns;
      if (ev.day0 + a - pad < 0 || ev.day0 + d + pad > N - 1) return refuse('window-outside-data', label + ': the windows need days ' + (ev.day0 + a - pad) + ' to ' + (ev.day0 + d + pad) + ' of the series, which has days 0 to ' + (N - 1) + '.');
      const xrow = (t) => lags.map((l) => mk[t + l]);
      const present = (t) => isNum(r[t]) && (lags ? lags.every((l) => isNum(mk[t + l])) : isNum(mk[t]));
      for (let t = ev.day0 + c; t <= ev.day0 + d; t++) if (!present(t)) return refuse('missing-return', label + ': a return (the asset\'s or the market\'s) is missing on event-window day ' + (t - ev.day0) + '. A cumulative abnormal return cannot be summed over a gap.');
      const days = [];
      for (let t = ev.day0 + a; t <= ev.day0 + b; t++) {
        if (present(t)) days.push(t);
        else if (missing === 'refuse') return refuse('missing-return', label + ': a return (the asset\'s or the market\'s) is missing on estimation-window day ' + (t - ev.day0) + '. Fill the gap, move the window, or set missingEstimation to "omit" to fit on the days present.');
      }
      const m = days.length, df = m - p;
      if (df < 3) return refuse('too-few-estimation-days', label + ': only ' + m + ' estimation days have a return; at least ' + (p + 3) + ' are needed.');
      const o = { name: ev.name ?? null, day0: ev.day0, daysUsed: m, df, estDays: days, model };
      const evDays = []; for (let t = ev.day0 + c; t <= ev.day0 + d; t++) evDays.push(t);
      let scale;                                       // spread of the returns, to tell an exact fit from rounding
      if (!lags) {
        const diff = days.map((t) => r[t] - mk[t]), s = meanSd(diff);
        scale = meanSd(days.map((t) => r[t])).sd;
        o.alpha = null; o.beta = null; o.residSd = s.sd;
        o.arEst = diff; o.abnormal = evDays.map((t) => r[t] - mk[t]); o.forecastSd = evDays.map(() => s.sd);
      } else {
        // Least squares on centred regressors (well conditioned: returns are small beside the constant).
        const xb = new Array(k).fill(0); let yb = 0;
        for (const t of days) { const x = xrow(t); for (let j = 0; j < k; j++) xb[j] += x[j] / m; yb += r[t] / m; }
        const C = Array.from({ length: k }, () => new Array(k).fill(0)), g = new Array(k).fill(0); let syy = 0;
        for (const t of days) { const x = xrow(t), dy = r[t] - yb; syy += dy * dy; for (let j = 0; j < k; j++) { g[j] += (x[j] - xb[j]) * dy; for (let l = 0; l < k; l++) C[j][l] += (x[j] - xb[j]) * (x[l] - xb[l]); } }
        // A market series with no spread, or lags that repeat each other, cannot give a slope. Compare on the correlation scale.
        const raw = new Array(k).fill(0); for (const t of days) { const x = xrow(t); for (let j = 0; j < k; j++) raw[j] += x[j] * x[j]; }
        if (C.some((row, j) => !(row[j] > 1e-20 * raw[j]))) return refuse('market-constant', label + ': the market return is the same on every estimation day, so no market model can be fitted.');
        const sc = C.map((row, j) => Math.sqrt(row[j])), Cs = C.map((row, j) => row.map((v, l) => v / (sc[j] * sc[l])));
        const Ci0 = invert(Cs);
        if (!Ci0 || Ci0.some((row, j) => !(row[j] > 0) || row[j] > 1e10)) return refuse('market-constant', label + ': the market regressors repeat each other on the estimation days, so the model cannot be fitted.');
        const Ci = Ci0.map((row, j) => row.map((v, l) => v / (sc[j] * sc[l])));
        const beta = Ci.map((row) => row.reduce((s, v, l) => s + v * g[l], 0));
        const alpha = yb - beta.reduce((s, v, j) => s + v * xb[j], 0);
        const resid = (t) => { const x = xrow(t); return r[t] - alpha - beta.reduce((s, v, j) => s + v * x[j], 0); };
        o.arEst = days.map(resid);
        let sse = 0; for (const v of o.arEst) sse += v * v;
        scale = Math.sqrt(syy / (m - 1));
        o.exactFit = !(sse > 1e-22 * syy);                // the returns lie on the fitted line: no residual spread to standardise by
        const s = o.exactFit ? 0 : Math.sqrt(sse / df);
        o.alpha = alpha; o.residSd = s;
        if (model === 'dimson') { o.betaLag = beta[0]; o.betaCurrent = beta[1]; o.betaLead = beta[2]; o.beta = beta[0] + beta[1] + beta[2]; } else o.beta = beta[0];
        o.abnormal = evDays.map(resid);
        o.forecastSd = evDays.map((t) => { const x = xrow(t).map((v, j) => v - xb[j]); let q = 0; for (let j = 0; j < k; j++) for (let l = 0; l < k; l++) q += x[j] * Ci[j][l] * x[l]; return s * Math.sqrt(1 + 1 / m + q); });
      }
      o.scale = scale;
      if (!lags) o.exactFit = !(o.residSd > 1e-11 * (scale || 1));
      o.sar = o.exactFit ? null : o.abnormal.map((v, j) => v / o.forecastSd[j]);
      events.push(o);
    }

    const notes = [], warnings = [];
    const anyExact = events.some((e) => e.exactFit), allUsed = events.every((e) => e.daysUsed === Te);
    if (anyExact) notes.push('no-residual-variation: an estimation window is fitted exactly, so standardised returns and the tests built on them (patell, bmp, bmpAdj) do not exist.');
    const sameDay = events.every((e) => e.day0 === events[0].day0);
    let shares = false;
    for (let i = 0; i < n && !shares; i++) for (let j = i + 1; j < n; j++) if (Math.abs(events[i].day0 - events[j].day0) < L) { shares = true; break; }
    if (shares) warnings.push('events-share-calendar-days');
    if (!allFirms) warnings.push('units-not-checked');
    const conventions = { tests: 't, bmp and bmpAdj are read against t on n - 1 df (n events), which is more cautious than the normal with few events; patell and corrado against the normal; all two-sided', units: allFirms ? 'one event per firm and day, checked: no firm has two events whose windows share a day' : 'each event is taken as a separate unit; no firm was named for every event, so repeated or overlapping events of one firm could not be checked' };

    // Mean pairwise correlation of the estimation-window abnormal returns, on the calendar days each pair shares.
    let rbar = null, pairsUsed = 0, pairsLeftOut = 0, adjReason = null;
    if (n < 2) adjReason = 'one event';
    else if (!sameDay) adjReason = 'the events do not share one event day';
    else if (anyExact) adjReason = 'no residual variation';
    else {
      const maps = events.map((e) => { const mp = new Map(); e.estDays.forEach((t, j) => mp.set(t, e.arEst[j])); return mp; });
      let tot = 0;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const x = [], y = [];
        for (const [t, v] of maps[i]) { const u = maps[j].get(t); if (u !== undefined) { x.push(v); y.push(u); } }
        if (x.length < minShared) { pairsLeftOut++; continue; }
        const mx = meanSd(x).m, my = meanSd(y).m; let sxy = 0, sxx = 0, syy = 0;
        for (let q = 0; q < x.length; q++) { sxy += (x[q] - mx) * (y[q] - my); sxx += (x[q] - mx) ** 2; syy += (y[q] - my) ** 2; }
        if (!(sxx > 0 && syy > 0)) { pairsLeftOut++; continue; }
        tot += sxy / Math.sqrt(sxx * syy); pairsUsed++;
      }
      if (pairsUsed) rbar = tot / pairsUsed; else adjReason = 'no pair of events shares ' + minShared + ' estimation days';
      if (rbar !== null && !(1 + (n - 1) * rbar > 0 && rbar < 1)) adjReason = '1 + (n - 1) x mean correlation is not above zero (mean correlation ' + rbar.toPrecision(3) + ')';
    }
    // Corrado ranks over the estimation days then the event days of each event.
    let dailyU = null, rankSd = null, rankReason = null;
    if (n < 2) rankReason = 'one event';
    else if (!allUsed) rankReason = 'an estimation day is missing';
    else {
      const M = Te + L; dailyU = new Array(M).fill(0);
      for (const e of events) { const K = midRanks([...e.arEst, ...e.abnormal]); for (let q = 0; q < M; q++) dailyU[q] += (K[q] / (1 + M) - 0.5) / n; }
      let s2 = 0; for (const v of dailyU) s2 += v * v; rankSd = Math.sqrt(s2 / M);
      if (!(rankSd > 0)) { dailyU = null; rankReason = 'the ranks have no spread'; }
    }

    const tiny = 1e-10 * Math.sqrt(events.reduce((s, e) => s + (e.scale || 0) ** 2, 0) / n);
    function tests(lo, hi) {
      const i0 = lo - c, i1 = hi - c, len = i1 - i0 + 1;
      const car = events.map((e) => { let s = 0; for (let q = i0; q <= i1; q++) s += e.abnormal[q]; return s; });
      const out = { days: len, n, meanCar: meanSd(car).m, sdCar: null, t: null, patell: null, bmp: null, rbar, pairsUsed, pairsLeftOut, bmpAdj: { t: null, p: null, reference: T_REF, notAssessable: true, reason: adjReason }, corrado: null };
      if (n < 2) return out;
      const cs = meanSd(car); out.sdCar = cs.sd;
      if (cs.sd > tiny * Math.sqrt(len)) { const t = cs.m / (cs.sd / Math.sqrt(n)); out.t = { stat: t, df: n - 1, p: dist.tTwoSided(t, n - 1), reference: T_REF }; }
      if (!anyExact) {
        const scar = events.map((e) => { let s = 0; for (let q = i0; q <= i1; q++) s += e.sar[q]; return s / Math.sqrt(len); });
        let ss = 0, dd = 0; for (let i = 0; i < n; i++) { ss += scar[i]; dd += events[i].df / (events[i].df - 2); }
        const z = ss / Math.sqrt(dd); out.patell = { z, p: pZ(z), reference: 'normal' };
        const sc = meanSd(scar);
        if (sc.sd > 0) {
          const bt = sc.m / (sc.sd / Math.sqrt(n)); out.bmp = { t: bt, df: n - 1, p: dist.tTwoSided(bt, n - 1), reference: T_REF };
          if (rbar !== null && adjReason === null) { const at = bt * Math.sqrt((1 - rbar) / (1 + (n - 1) * rbar)); out.bmpAdj = { t: at, df: n - 1, p: dist.tTwoSided(at, n - 1), reference: T_REF, notAssessable: false, reason: null }; }
        }
      }
      if (dailyU) { let s = 0; for (let q = Te + i0; q <= Te + i1; q++) s += dailyU[q]; const z = s / (Math.sqrt(len) * rankSd); out.corrado = { z, p: pZ(z), reference: 'normal' }; }
      return out;
    }
    if (n < 2) notes.push('one event: tests across events need at least two.');
    if (rankReason && n >= 2) notes.push('corrado not computed: ' + rankReason + '.');
    if (adjReason && n >= 2) notes.push('bmpAdj not computed: ' + adjReason + '.');

    const win = {}; for (const [nm, w] of Object.entries(windows)) win[nm] = { window: [...w], ...tests(w[0], w[1]) };
    const byDay = []; let cum = 0;
    for (let q = 0; q < L; q++) { const t = tests(c + q, c + q); cum += t.meanCar; byDay.push({ day: c + q, meanAbnormal: t.meanCar, cumulativeMeanAbnormal: cum, t: t.t, patell: t.patell, bmp: t.bmp, bmpAdj: t.bmpAdj, corrado: t.corrado }); }
    return {
      ok: true, model, estimation: [a, b], event: [c, d], n, sameEventDay: sameDay,
      events: events.map((e) => {
        const car = {}, scar = {};
        for (const [nm, w] of Object.entries(windows)) {
          let s = 0, z = 0; for (let q = w[0] - c; q <= w[1] - c; q++) { s += e.abnormal[q]; if (e.sar) z += e.sar[q]; }
          car[nm] = s; scar[nm] = e.sar ? z / Math.sqrt(w[1] - w[0] + 1) : null;
        }
        const o = { name: e.name, day0: e.day0, daysUsed: e.daysUsed, df: e.df, alpha: e.alpha, beta: e.beta, residSd: e.residSd, abnormal: e.abnormal, forecastSd: e.forecastSd, sar: e.sar, car, scar, estimationAbnormal: e.arEst };
        if (model === 'dimson') Object.assign(o, { betaLag: e.betaLag, betaCurrent: e.betaCurrent, betaLead: e.betaLead });
        return o;
      }),
      windows: win, byDay, conventions, notes, warnings,
    };
  }
  return { study };
}
