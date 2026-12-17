// Proficiency testing scores, catalogue 22.18. ISO 13528:2022 section 9 (cited by number) and the Eurachem
// proficiency-testing leaflet 2024. Per participant result x with assigned value x_pt:
//   z    = (x - x_pt) / s_pt
//   z'   = (x - x_pt) / sqrt(s_pt^2 + u_pt^2)         used instead of z when u_pt > 0.3 s_pt (`recommended`)
//   zeta = (x - x_pt) / sqrt(u_x^2 + u_pt^2)          u_x the participant's standard uncertainty
//   En   = (x - x_pt) / sqrt(U_x^2 + U_pt^2)          U expanded uncertainties (same coverage factor)
// Bands for z, z', zeta: |score| <= 2 'satisfactory', 2 < |score| < 3 'questionable', |score| >= 3 'unsatisfactory';
// En: |En| <= 1 'satisfactory', otherwise 'unsatisfactory'. Codes only; words come from the program's words file.
// Boundaries as ISO/IEC 17043:2023 Annex B.4.1.3 (checked in the FDIS text): |En| <= 1.0 acceptable, > 1.0 action;
// |z| 2 < |z| < 3 warning, >= 3 action. Eurachem 2024 writes |En| < 1; the two differ only at exactly 1.
// Robust assigned values (algorithm A): robust.mjs. Not built: combined scores. Bad input gives { error: code }.

const band = v => { const a = Math.abs(v); return a <= 2 ? 'satisfactory' : a < 3 ? 'questionable' : 'unsatisfactory'; };
const posNum = v => Number.isFinite(v) && v > 0;
const nonneg = v => Number.isFinite(v) && v >= 0;

export function proficiencyScores(xpt, spt, participants, options = {}) {
  const { uPt = 0, UPt = 0 } = options;
  if (!Number.isFinite(xpt) || !posNum(spt) || !nonneg(uPt) || !nonneg(UPt) || !Array.isArray(participants) || participants.length === 0) return { error: 'input_invalid' };
  const usePrime = uPt > 0.3 * spt;
  const rows = [];
  for (const p of participants) {
    if (!p || !Number.isFinite(p.x)) return { error: 'participant_invalid' };
    const d = p.x - xpt, row = { id: p.id ?? null, x: p.x, z: d / spt };
    row.zBand = band(row.z);
    row.zPrime = d / Math.sqrt(spt * spt + uPt * uPt);
    row.zPrimeBand = band(row.zPrime);
    row.recommended = usePrime ? 'zPrime' : 'z';
    row.zeta = null; row.zetaBand = null; row.en = null; row.enBand = null;
    if (p.u !== undefined) {
      if (!nonneg(p.u)) return { error: 'uncertainty_invalid' };
      const den = Math.sqrt(p.u * p.u + uPt * uPt);
      if (den > 0) { row.zeta = d / den; row.zetaBand = band(row.zeta); }
    }
    if (p.U !== undefined) {
      if (!nonneg(p.U)) return { error: 'uncertainty_invalid' };
      const den = Math.sqrt(p.U * p.U + UPt * UPt);
      if (den > 0) { row.en = d / den; row.enBand = Math.abs(row.en) <= 1 ? 'satisfactory' : 'unsatisfactory'; }
    }
    rows.push(row);
  }
  return { xpt, spt, uPt, UPt, zPrimeRule: usePrime, rows };
}
