// Supernodal sparse Cholesky for the mixed model's M = sigma^2 I + G'Z'ZG with crossed or nested
// random terms (tally/engine/mixed, mixed-5). Plain JavaScript, written from the textbook algorithms:
// elimination tree and symbolic factorisation (Liu 1990, SIAM J Matrix Anal Appl 11:134), right-looking
// supernodal factorisation, and the Takahashi recurrence for the selected inverse (Takahashi, Fagan and
// Chin 1973; Erisman and Tinney 1975, Comm ACM 18:177). No code from CHOLMOD, Matrix or lme4.
//
// A node is one level of one random term: a dense block of size[v] columns that share one pattern
// (every effect of a level sits in the same rows of the data). Work is on node blocks, so a term with
// one effect gives a scalar sparse Cholesky and a term with slopes a supernodal one.
//
//   const sym = symbolic(sizeByPosition, upperNeighbours, limit)  // pattern of L for the given elimination order
//   factor(sym, panels)      -> true, or false when M is not positive definite (panels hold M on entry)
//   fwd(sym, panels, x), back(sym, panels, x)              // solve L z = x, L' z = x in place (permuted order)
//   selinv(sym, panels)      -> panels of M^-1 on the pattern of L (diagonal blocks stored in full)
//
// Panels: one Float64Array per position v, h[v] rows by size[v] columns, row-major. Rows 0 .. size[v]-1
// are the diagonal block (lower triangle used), then one block of size[w] rows for each w in R[v]
// (later positions joined to v in the filled graph), at row offset rowOff[v][i].

// Pattern of L for nodes already in elimination order. up[v]: positions w > v with M[w][v] != 0.
// Stops early with { nnz, tooBig: true } once the factor would hold more than `limit` entries.
export function symbolic(size, up, limit = Infinity) {
  const N = size.length, R = new Array(N), kids = Array.from({ length: N }, () => []), mark = new Int32Array(N).fill(-1);
  let nnz = 0;
  for (let v = 0; v < N; v++) {
    const list = [];
    for (const w of up[v]) if (mark[w] !== v) { mark[w] = v; list.push(w); }
    for (const c of kids[v]) for (const w of R[c]) if (w !== v && mark[w] !== v) { mark[w] = v; list.push(w); }
    list.sort((x, y) => x - y);
    R[v] = Int32Array.from(list);
    if (list.length) kids[list[0]].push(v);
    let hv = size[v]; for (const w of list) hv += size[w];
    nnz += hv * size[v];
    if (nnz > limit) return { nnz, tooBig: true };
  }
  const colStart = new Int32Array(N + 1), h = new Int32Array(N), rowOff = new Array(N);
  let flops = 0;
  for (let v = 0; v < N; v++) {
    colStart[v + 1] = colStart[v] + size[v];
    const ro = new Int32Array(R[v].length); let r = size[v];
    R[v].forEach((w, i) => { ro[i] = r; r += size[w]; });
    rowOff[v] = ro; h[v] = r;
    const hb = r - size[v];
    flops += size[v] * (r * size[v] + 1.5 * hb * hb); // factor and selected inverse, multiply-adds
  }
  return { N, size: Int32Array.from(size), R, colStart, h, rowOff, nnz, flops, q: colStart[N], scalar: size.every(v => v === 1) };
}
// R[u] is a clique of the filled graph: for i < j, R[u][j] is in R[R[u][i]]. off(v, w, s) walks R[v]
// from index s to w and returns the index; rowOff[v][index] is then w's row offset in v's panel.
const walk = (Rv, w, s) => { while (s < Rv.length && Rv[s] < w) s++; if (Rv[s] !== w) throw new Error('sparse: pattern is not closed'); return s; };

// One column per node (every term a single effect): left-looking scalar Cholesky. Column v of L is P[v]
// (diagonal, then the rows R[v]); work holds column v by position while the earlier columns u that reach
// it (rows[v]: u and the index of v in R[u]) are subtracted, so no relative indices are needed.
function factorScalar(sym, P) {
  const { N, R } = sym, work = sym.work || (sym.work = new Float64Array(N));
  if (!sym.rows) { // built once per pattern
    const cnt = new Int32Array(N + 1);
    for (let u = 0; u < N; u++) for (const v of R[u]) cnt[v + 1]++;
    for (let v = 0; v < N; v++) cnt[v + 1] += cnt[v];
    const ru = new Int32Array(cnt[N]), ri = new Int32Array(cnt[N]), fill = cnt.slice(0, N);
    for (let u = 0; u < N; u++) R[u].forEach((v, i) => { ru[fill[v]] = u; ri[fill[v]++] = i; });
    sym.rows = { ptr: cnt, ru, ri };
  }
  const { ptr, ru, ri } = sym.rows;
  for (let v = 0; v < N; v++) {
    const Lv = P[v], Rv = R[v], m = Rv.length;
    let d = Lv[0];
    for (let s = 0; s < m; s++) work[Rv[s]] = Lv[s + 1];
    for (let e = ptr[v]; e < ptr[v + 1]; e++) {
      const Lu = P[ru[e]], Ru = R[ru[e]], i = ri[e], li = Lu[i + 1];
      d -= li * li;
      for (let j = i + 1; j < Ru.length; j++) work[Ru[j]] -= Lu[j + 1] * li;
    }
    if (!(d > 0) || !Number.isFinite(d)) return false;
    d = Math.sqrt(d); Lv[0] = d;
    for (let s = 0; s < m; s++) Lv[s + 1] = work[Rv[s]] / d;
  }
  return true;
}
// Right-looking supernodal Cholesky in place. Returns false if a pivot is not positive.
export function factor(sym, P) {
  if (sym.scalar) return factorScalar(sym, P);
  const { N, size, R, rowOff, h } = sym;
  for (let u = 0; u < N; u++) {
    const qu = size[u], L = P[u], hu = h[u];
    for (let j = 0; j < qu; j++) { // column Cholesky down the whole panel: diagonal block and the rows below
      let s = L[j * qu + j];
      for (let k = 0; k < j; k++) s -= L[j * qu + k] * L[j * qu + k];
      if (!(s > 0) || !Number.isFinite(s)) return false;
      const d = Math.sqrt(s); L[j * qu + j] = d;
      for (let i = j + 1; i < hu; i++) { let t = L[i * qu + j]; for (let k = 0; k < j; k++) t -= L[i * qu + k] * L[j * qu + k]; L[i * qu + j] = t / d; }
      for (let i = j + 1; i < qu; i++) L[j * qu + i] = 0;
    }
    const Ru = R[u], m = Ru.length, ro = rowOff[u];
    for (let i = 0; i < m; i++) {
      const v = Ru[i], qv = size[v], Pv = P[v], ri = ro[i], Rv = R[v], rv = rowOff[v];
      let s = 0;
      for (let j = i; j < m; j++) {
        const qw = size[Ru[j]], rj = ro[j];
        let dst = 0;
        if (j > i) { s = walk(Rv, Ru[j], s); dst = rv[s]; }
        for (let a = 0; a < qw; a++) {
          const la = (rj + a) * qu, da = (dst + a) * qv;
          for (let b = 0; b < qv; b++) {
            const lb = (ri + b) * qu; let t = 0;
            for (let k = 0; k < qu; k++) t += L[la + k] * L[lb + k];
            Pv[da + b] -= t;
          }
        }
      }
    }
  }
  return true;
}
export function logdet(sym, P) {
  let s = 0;
  for (let v = 0; v < sym.N; v++) { const q = sym.size[v]; for (let j = 0; j < q; j++) s += 2 * Math.log(P[v][j * q + j]); }
  return s;
}
export function fwd(sym, P, x) {
  const { N, size, R, rowOff, colStart } = sym;
  if (sym.scalar) { // one column per node: column v of L is P[v] (diagonal first)
    for (let v = 0; v < N; v++) { const L = P[v], Rv = R[v], xv = x[v] / L[0]; x[v] = xv; if (xv !== 0) for (let i = 0; i < Rv.length; i++) x[Rv[i]] -= L[i + 1] * xv; }
    return;
  }
  for (let v = 0; v < N; v++) {
    const q = size[v], L = P[v], c0 = colStart[v];
    for (let j = 0; j < q; j++) { let s = x[c0 + j]; for (let k = 0; k < j; k++) s -= L[j * q + k] * x[c0 + k]; x[c0 + j] = s / L[j * q + j]; }
    const Rv = R[v], ro = rowOff[v];
    for (let i = 0; i < Rv.length; i++) {
      const w = Rv[i], qw = size[w], cw = colStart[w];
      for (let a = 0; a < qw; a++) { const la = (ro[i] + a) * q; let s = 0; for (let k = 0; k < q; k++) s += L[la + k] * x[c0 + k]; x[cw + a] -= s; }
    }
  }
}
export function back(sym, P, x) {
  const { N, size, R, rowOff, colStart } = sym;
  if (sym.scalar) {
    for (let v = N - 1; v >= 0; v--) { const L = P[v], Rv = R[v]; let s = x[v]; for (let i = 0; i < Rv.length; i++) s -= L[i + 1] * x[Rv[i]]; x[v] = s / L[0]; }
    return;
  }
  for (let v = N - 1; v >= 0; v--) {
    const q = size[v], L = P[v], c0 = colStart[v], Rv = R[v], ro = rowOff[v];
    for (let i = 0; i < Rv.length; i++) {
      const w = Rv[i], qw = size[w], cw = colStart[w];
      for (let a = 0; a < qw; a++) { const la = (ro[i] + a) * q, xa = x[cw + a]; if (xa !== 0) for (let k = 0; k < q; k++) x[c0 + k] -= L[la + k] * xa; }
    }
    for (let j = q - 1; j >= 0; j--) { let s = x[c0 + j]; for (let k = j + 1; k < q; k++) s -= L[k * q + j] * x[c0 + k]; x[c0 + j] = s / L[j * q + j]; }
  }
}
// Selected inverse: Z = M^-1 on the pattern of L, by the Takahashi recurrence from the last node back:
// U = L_Rv L_vv^-1, Z_Rv = -Z_RR U, Z_vv = L_vv^-T L_vv^-1 - U' Z_Rv.
function selinvScalar(sym, P) {
  const { N, R } = sym, Z = new Array(N), at = new Int32Array(N).fill(-1);
  for (let v = N - 1; v >= 0; v--) {
    const L = P[v], Rv = R[v], m = Rv.length, d = L[0], U = new Float64Array(m), Zv = new Float64Array(m + 1);
    for (let x = 0; x < m; x++) { U[x] = L[x + 1] / d; at[Rv[x]] = x; }
    for (let x = 0; x < m; x++) { // Z_Rv = -Z_RR U: diagonal of w1, then the pairs (w1, w2 later) found in w1's column
      const w1 = Rv[x], Z1 = Z[w1], R1 = R[w1];
      Zv[x + 1] -= Z1[0] * U[x];
      for (let s = 0; s < R1.length; s++) { const y = at[R1[s]]; if (y > x && Rv[y] === R1[s]) { const z = Z1[s + 1]; Zv[x + 1] -= z * U[y]; Zv[y + 1] -= z * U[x]; } }
    }
    let z0 = 1 / (d * d);
    for (let x = 0; x < m; x++) z0 -= U[x] * Zv[x + 1];
    Zv[0] = z0;
    for (let x = 0; x < m; x++) at[Rv[x]] = -1;
    Z[v] = Zv;
  }
  return Z;
}
export function selinv(sym, P) {
  if (sym.scalar) return selinvScalar(sym, P);
  const { N, size, R, rowOff, h } = sym, Z = new Array(N);
  for (let v = N - 1; v >= 0; v--) {
    const q = size[v], L = P[v], hb = h[v] - q, Rv = R[v], m = Rv.length, ro = rowOff[v];
    const Li = new Float64Array(q * q); // inverse of the lower-triangular diagonal block
    for (let c = 0; c < q; c++) {
      Li[c * q + c] = 1 / L[c * q + c];
      for (let r = c + 1; r < q; r++) { let s = 0; for (let k = c; k < r; k++) s -= L[r * q + k] * Li[k * q + c]; Li[r * q + c] = s / L[r * q + r]; }
    }
    const U = new Float64Array(hb * q);
    for (let x = 0; x < hb; x++) for (let c = 0; c < q; c++) { let s = 0; for (let k = c; k < q; k++) s += L[(q + x) * q + k] * Li[k * q + c]; U[x * q + c] = s; }
    const Zv = new Float64Array(h[v] * q);
    // Z_Rv = -Z_RR U, block by block; Z[w2][w1] (w1 before w2) sits in w1's panel at w2's rows.
    const acc = (zget, q1, q2, r1, r2) => { // rows r1.. of Z_Rv -= Z[w1][w2] U[rows r2..]
      for (let a = 0; a < q1; a++) for (let b = 0; b < q2; b++) {
        const z = zget(a, b); if (z === 0) continue;
        const o = (q + r1 + a) * q, ub = (r2 + b) * q;
        for (let c = 0; c < q; c++) Zv[o + c] -= z * U[ub + c];
      }
    };
    for (let i = 0; i < m; i++) {
      const w1 = Rv[i], q1 = size[w1], r1 = ro[i] - q, Zw = Z[w1], R1 = R[w1], ro1 = rowOff[w1];
      acc((a, b) => Zw[a * q1 + b], q1, q1, r1, r1);
      let s = 0;
      for (let j = i + 1; j < m; j++) {
        const w2 = Rv[j], q2 = size[w2], r2 = ro[j] - q;
        s = walk(R1, w2, s); const d = ro1[s];
        acc((a, b) => Zw[(d + b) * q1 + a], q1, q2, r1, r2); // Z[w1][w2]
        acc((a, b) => Zw[(d + a) * q1 + b], q2, q1, r2, r1); // Z[w2][w1]
      }
    }
    for (let a = 0; a < q; a++) for (let b = 0; b <= a; b++) {
      let s = 0;
      for (let k = a; k < q; k++) s += Li[k * q + a] * Li[k * q + b];
      for (let x = 0; x < hb; x++) s -= U[x * q + a] * Zv[(q + x) * q + b];
      Zv[a * q + b] = Zv[b * q + a] = s;
    }
    Z[v] = Zv;
  }
  return Z;
}
