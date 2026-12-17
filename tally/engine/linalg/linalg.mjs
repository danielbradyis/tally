// Loader for Tally's linear algebra (faer in WebAssembly). Hand-written: no eval, no
// generated glue, no imports. Under a content security policy it needs 'wasm-unsafe-eval'.
// Matrices go in and come out as arrays of rows (plain arrays or Float64Array).
// Usage: const la = await loadLinalg(bytes | Response | Promise<Response> | URL);

const BAD_INPUT = -1, FAILED = 1;
const SYMMETRY_TOL = 1e-10; // relative to the largest |entry|
const MAX_ELEMENTS = 2 ** 21; // per matrix, as in src/lib.rs

function shape(m, what) {
  if (!Array.isArray(m) || m.length === 0) throw new TypeError(what + ': expected a non-empty array of rows');
  const n = m.length, p = m[0] == null ? 0 : m[0].length;
  if (!(p >= 1)) throw new TypeError(what + ': rows must not be empty');
  for (const row of m) {
    if (row == null || row.length !== p) throw new TypeError(what + ': rows differ in length');
    for (let j = 0; j < p; j++) if (typeof row[j] !== 'number' || !Number.isFinite(row[j])) throw new TypeError(what + ': every entry must be a finite number');
  }
  if (n * p > MAX_ELEMENTS) throw new RangeError(what + ': matrix too large');
  return [n, p];
}
function symmetric(a, what) {
  const [n, p] = shape(a, what);
  if (n !== p) throw new TypeError(what + ': expected a square matrix');
  // Each pair is judged on its own size: the gap must be within the tolerance of the larger of the two entries, or of
  // the scale of that row and column (sqrt |a_ii a_jj|, so rounding noise in an entry that should be 0 passes). One
  // large entry elsewhere (a diagonal of 1e6) no longer hides an asymmetric pair of order 1.
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
    const gap = Math.abs(a[i][j] - a[j][i]);
    if (gap > SYMMETRY_TOL * Math.max(Math.abs(a[i][j]), Math.abs(a[j][i])) && gap > SYMMETRY_TOL * Math.sqrt(Math.abs(a[i][i] * a[j][j]))) throw new TypeError(what + ': the matrix is not symmetric');
  }
  return n;
}

export async function loadLinalg(source) {
  let instance;
  source = await source;
  if (typeof Response !== 'undefined' && source instanceof Response) {
    ({ instance } = await WebAssembly.instantiateStreaming(source, {}));
  } else if (typeof URL !== 'undefined' && (source instanceof URL || typeof source === 'string')) {
    ({ instance } = await WebAssembly.instantiateStreaming(fetch(source), {}));
  } else {
    ({ instance } = await WebAssembly.instantiate(source, {}));
  }
  const w = instance.exports;
  const f64 = () => new Float64Array(w.memory.buffer);

  // Runs fn with wasm buffers of the given lengths (in doubles); always frees them.
  function withBuffers(lengths, fn) {
    const ptrs = [];
    try {
      for (const len of lengths) {
        const ptr = w.la_alloc(len) >>> 0;
        if (ptr === 0) throw new RangeError('linalg: matrix too large');
        ptrs.push(ptr);
      }
      return fn(...ptrs.map(ptr => ptr / 8));
    } finally {
      ptrs.forEach((ptr, i) => w.la_free(ptr, lengths[i]));
    }
  }
  // Rows to column-major, written at double offset `at`.
  function put(m, n, p, at) {
    const mem = f64();
    for (let i = 0; i < n; i++) for (let j = 0; j < p; j++) mem[at + i + j * n] = m[i][j];
  }
  // Column-major n-by-p at double offset `at`, as rows.
  function rows(at, n, p) {
    const mem = f64();
    return Array.from({ length: n }, (_, i) => Array.from({ length: p }, (_, j) => mem[at + i + j * n]));
  }
  const vec = (at, len) => Array.from(f64().subarray(at, at + len));
  const tolOf = o => (o && typeof o.tol === 'number' ? o.tol : 0);
  function refuse(code, what) {
    if (code === BAD_INPUT) throw new TypeError(what + ': input refused');
  }

  return {
    /** Column-pivoted QR: X[:, pivot] = Q R. Returns { rank, pivot, R } (R is min(n,p) by p). */
    qr(X, options) {
      const [n, p] = shape(X, 'qr'), k = Math.min(n, p);
      return withBuffers([n * p, p + k * p], (x, out) => {
        put(X, n, p, x);
        const rank = w.la_qr(x * 8, n, p, tolOf(options), out * 8);
        refuse(rank, 'qr');
        return { rank, pivot: vec(out, p), R: rows(out + p, k, p) };
      });
    },
    /**
     * Least squares by pivoted QR. Returns { rank, pivot, aliased, coefficients, residuals,
     * rss, R, xtxInv }. Columns in `aliased` were pivoted out as linearly dependent: their
     * coefficient is NaN (taken as 0 in the fit) and their rows and columns of xtxInv are NaN.
     */
    lstsq(X, y, options) {
      const [n, p] = shape(X, 'lstsq'), k = Math.min(n, p);
      if (p * p > MAX_ELEMENTS) throw new RangeError('lstsq: too many columns');
      if (y == null || y.length !== n) throw new TypeError('lstsq: y must have one value per row');
      for (let i = 0; i < n; i++) if (typeof y[i] !== 'number' || !Number.isFinite(y[i])) throw new TypeError('lstsq: every y must be a finite number');
      return withBuffers([n * p, n, 1 + 2 * p + n + k * p + p * p], (x, yy, out) => {
        put(X, n, p, x);
        f64().set(y, yy);
        const rank = w.la_lstsq(x * 8, n, p, yy * 8, tolOf(options), out * 8);
        refuse(rank, 'lstsq');
        const pivot = vec(out + 1, p), aliased = pivot.slice(rank).sort((a, b) => a - b);
        const coefficients = vec(out + 1 + p, p);
        for (const j of aliased) coefficients[j] = NaN;
        return {
          rank, pivot, aliased, coefficients,
          residuals: vec(out + 1 + 2 * p, n),
          rss: f64()[out],
          R: rows(out + 1 + 2 * p + n, k, p),
          xtxInv: rows(out + 1 + 2 * p + n + k * p, p, p),
        };
      });
    },
    /** Cholesky A = L L'. Returns { ok: true, L } or { ok: false, L: null } (not positive definite). */
    cholesky(A) {
      const n = symmetric(A, 'cholesky');
      return withBuffers([n * n, n * n], (a, out) => {
        put(A, n, n, a);
        const code = w.la_chol(a * 8, n, out * 8);
        refuse(code, 'cholesky');
        return code === 0 ? { ok: true, L: rows(out, n, n) } : { ok: false, L: null };
      });
    },
    /** Symmetric eigen: { values (ascending), vectors } with eigenvector j in column j. */
    eigSym(A) {
      const n = symmetric(A, 'eigSym');
      return withBuffers([n * n, n + n * n], (a, out) => {
        put(A, n, n, a);
        const code = w.la_eigh(a * 8, n, out * 8);
        refuse(code, 'eigSym');
        if (code === FAILED) throw new Error('eigSym: did not converge');
        return { values: vec(out, n), vectors: rows(out + n, n, n) };
      });
    },
    /** Thin SVD A = U diag(s) V': { s (descending), U (n by k), V (p by k) }, k = min(n, p). */
    svd(A) {
      const [n, p] = shape(A, 'svd'), k = Math.min(n, p);
      return withBuffers([n * p, k + n * k + p * k], (a, out) => {
        put(A, n, p, a);
        const code = w.la_svd(a * 8, n, p, out * 8);
        refuse(code, 'svd');
        if (code === FAILED) throw new Error('svd: did not converge');
        return { s: vec(out, k), U: rows(out + k, n, k), V: rows(out + k + n * k, p, k) };
      });
    },
  };
}
