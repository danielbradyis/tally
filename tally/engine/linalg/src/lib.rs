//! Tally linear algebra: a small C interface over faer for small dense double matrices.
//!
//! Every matrix crosses the boundary in column-major order (element (i, j) of an n-by-p
//! matrix is at index i + j*n). The JavaScript loader (`linalg.mjs`) converts from rows.
//! Return codes: a negative value is bad input (`BAD_INPUT`), `FAILED` is a decomposition
//! that did not succeed. No function panics on any input: sizes and finiteness are checked
//! first, and the caller owns every buffer.
//!
//! Rank tolerance (`la_qr`, `la_lstsq`): with column pivoting the diagonal of R falls in
//! size, and the rank is the number of leading j with |R[j][j]| > tol * |R[0][0]|.
//! A `tol` outside (0, 1) selects the default max(n, p) * 2^-52 (the rule numpy and
//! LAPACK-based tools use for the numerical rank). R's `lm` uses 1e-7; pass that to match it.
#![allow(clippy::missing_safety_doc, clippy::needless_range_loop)]

use faer::{Mat, Side};

pub const BAD_INPUT: i32 = -1;
pub const FAILED: i32 = 1;
/// Largest number of elements accepted in one matrix (16 MB of doubles).
pub const MAX_ELEMENTS: usize = 1 << 21;

/// Allocates room for `len` doubles. Returns null when `len` is zero or too large.
#[no_mangle]
pub extern "C" fn la_alloc(len: usize) -> *mut f64 {
    if len == 0 || len > 4 * MAX_ELEMENTS {
        return core::ptr::null_mut();
    }
    let mut v: Vec<f64> = Vec::new();
    if v.try_reserve_exact(len).is_err() {
        return core::ptr::null_mut();
    }
    v.resize(len, 0.0);
    Box::into_raw(v.into_boxed_slice()) as *mut f64
}

/// Frees a buffer from `la_alloc`; `len` must be the length it was allocated with.
#[no_mangle]
pub unsafe extern "C" fn la_free(ptr: *mut f64, len: usize) {
    if !ptr.is_null() && len != 0 {
        drop(Box::from_raw(core::ptr::slice_from_raw_parts_mut(ptr, len)));
    }
}

fn dims_ok(n: usize, p: usize) -> bool {
    n >= 1 && p >= 1 && n.checked_mul(p).is_some_and(|e| e <= MAX_ELEMENTS)
}

fn to_mat(a: &[f64], n: usize, p: usize) -> Option<Mat<f64>> {
    if a.len() != n * p || a.iter().any(|v| !v.is_finite()) {
        return None;
    }
    Some(Mat::from_fn(n, p, |i, j| a[i + j * n]))
}

/// Column-pivoted Householder QR with the numerical rank.
pub struct PivotedQr {
    pub n: usize,
    pub p: usize,
    /// min(n, p)
    pub k: usize,
    pub rank: usize,
    /// Column j of the pivoted matrix is column `perm[j]` of the input.
    pub perm: Vec<usize>,
    /// k-by-p upper trapezoid, column-major: X[:, perm] = Q R.
    pub r: Vec<f64>,
    /// n-by-k with orthonormal columns, column-major.
    pub q: Vec<f64>,
}

pub fn pivoted_qr(x: &[f64], n: usize, p: usize, tol: f64) -> Option<PivotedQr> {
    if !dims_ok(n, p) {
        return None;
    }
    let m = to_mat(x, n, p)?;
    let k = n.min(p);
    if x.iter().all(|v| *v == 0.0) {
        // Rank 0: answered here, so R is exact zeros whatever faer does with a zero matrix.
        return Some(PivotedQr { n, p, k, rank: 0, perm: (0..p).collect(), r: vec![0.0; k * p], q: vec![0.0; n * k] });
    }
    let qr = m.col_piv_qr();
    let rr = qr.thin_R();
    let qq = qr.compute_thin_Q();
    let (fwd, _) = qr.P().arrays();
    let perm: Vec<usize> = fwd.to_vec();
    let mut r = vec![0.0; k * p];
    for j in 0..p {
        for i in 0..k.min(j + 1) {
            r[i + j * k] = rr[(i, j)];
        }
    }
    let mut q = vec![0.0; n * k];
    for j in 0..k {
        for i in 0..n {
            q[i + j * n] = qq[(i, j)];
        }
    }
    let tol = if tol > 0.0 && tol < 1.0 { tol } else { n.max(p) as f64 * f64::EPSILON };
    let lead = r[0].abs();
    let mut rank = 0;
    if lead > 0.0 {
        while rank < k && r[rank + rank * k].abs() > tol * lead {
            rank += 1;
        }
    }
    Some(PivotedQr { n, p, k, rank, perm, r, q })
}

pub struct LeastSquares {
    /// Basic solution: zero for the columns pivoted out (`perm[rank..]`).
    pub beta: Vec<f64>,
    pub resid: Vec<f64>,
    pub rss: f64,
    /// (X'X)^-1 for the kept columns, p-by-p; NaN in the rows and columns pivoted out.
    pub xtx_inv: Vec<f64>,
}

pub fn least_squares(f: &PivotedQr, x: &[f64], y: &[f64]) -> Option<LeastSquares> {
    let (n, p, k, r) = (f.n, f.p, f.k, f.rank);
    if y.len() != n || y.iter().any(|v| !v.is_finite()) {
        return None;
    }
    // z solves R11 z = Q1' y by back substitution.
    let mut z = vec![0.0; r];
    for j in 0..r {
        z[j] = (0..n).map(|i| f.q[i + j * n] * y[i]).sum();
    }
    for j in (0..r).rev() {
        for t in j + 1..r {
            z[j] -= f.r[j + t * k] * z[t];
        }
        z[j] /= f.r[j + j * k];
    }
    let mut beta = vec![0.0; p];
    for j in 0..r {
        beta[f.perm[j]] = z[j];
    }
    let mut resid = y.to_vec();
    for j in 0..p {
        if beta[j] != 0.0 {
            for i in 0..n {
                resid[i] -= x[i + j * n] * beta[j];
            }
        }
    }
    let rss = resid.iter().map(|e| e * e).sum();
    // W = R11^-1 (upper triangular), column by column; then (X'X)^-1 = P W W' P'.
    let mut w = vec![0.0; r * r];
    for c in 0..r {
        w[c + c * r] = 1.0 / f.r[c + c * k];
        for i in (0..c).rev() {
            let mut s = 0.0;
            for t in i + 1..=c {
                s += f.r[i + t * k] * w[t + c * r];
            }
            w[i + c * r] = -s / f.r[i + i * k];
        }
    }
    let mut xtx_inv = vec![f64::NAN; p * p];
    for a in 0..r {
        for b in a..r {
            let s: f64 = (b..r).map(|t| w[a + t * r] * w[b + t * r]).sum();
            xtx_inv[f.perm[a] + f.perm[b] * p] = s;
            xtx_inv[f.perm[b] + f.perm[a] * p] = s;
        }
    }
    Some(LeastSquares { beta, resid, rss, xtx_inv })
}

/// Pivoted QR. `out` has p + min(n,p)*p doubles: perm (as doubles), then R column-major.
/// Returns the rank, or `BAD_INPUT`.
#[no_mangle]
pub unsafe extern "C" fn la_qr(x: *const f64, n: usize, p: usize, tol: f64, out: *mut f64) -> i32 {
    if x.is_null() || out.is_null() || !dims_ok(n, p) {
        return BAD_INPUT;
    }
    let Some(f) = pivoted_qr(core::slice::from_raw_parts(x, n * p), n, p, tol) else {
        return BAD_INPUT;
    };
    let o = core::slice::from_raw_parts_mut(out, p + f.k * p);
    for j in 0..p {
        o[j] = f.perm[j] as f64;
    }
    o[p..].copy_from_slice(&f.r);
    f.rank as i32
}

/// Least squares by pivoted QR. `out` has 1 + 2p + n + min(n,p)*p + p*p doubles:
/// rss, perm (p), beta (p), residuals (n), R (min(n,p)*p), (X'X)^-1 (p*p).
/// Returns the rank, or `BAD_INPUT`.
#[no_mangle]
pub unsafe extern "C" fn la_lstsq(
    x: *const f64,
    n: usize,
    p: usize,
    y: *const f64,
    tol: f64,
    out: *mut f64,
) -> i32 {
    // p*p is bounded as well: on wasm32 an unchecked p*p wraps (p = 65536 gives 0).
    if x.is_null() || y.is_null() || out.is_null() || !dims_ok(n, p) || !dims_ok(p, p) {
        return BAD_INPUT;
    }
    let xs = core::slice::from_raw_parts(x, n * p);
    let Some(f) = pivoted_qr(xs, n, p, tol) else {
        return BAD_INPUT;
    };
    let Some(s) = least_squares(&f, xs, core::slice::from_raw_parts(y, n)) else {
        return BAD_INPUT;
    };
    let o = core::slice::from_raw_parts_mut(out, 1 + 2 * p + n + f.k * p + p * p);
    o[0] = s.rss;
    for j in 0..p {
        o[1 + j] = f.perm[j] as f64;
    }
    let mut at = 1 + p;
    for part in [&s.beta, &s.resid, &f.r, &s.xtx_inv] {
        o[at..at + part.len()].copy_from_slice(part);
        at += part.len();
    }
    f.rank as i32
}

/// Cholesky A = L L' from the lower triangle of A (the upper triangle is not read).
/// `out` has n*n doubles: L column-major, zeros above the diagonal.
/// Returns 0, `FAILED` when A is not positive definite, or `BAD_INPUT`.
#[no_mangle]
pub unsafe extern "C" fn la_chol(a: *const f64, n: usize, out: *mut f64) -> i32 {
    if a.is_null() || out.is_null() || !dims_ok(n, n) {
        return BAD_INPUT;
    }
    let Some(m) = to_mat(core::slice::from_raw_parts(a, n * n), n, n) else {
        return BAD_INPUT;
    };
    let Ok(llt) = m.llt(Side::Lower) else {
        return FAILED;
    };
    let l = llt.L();
    let o = core::slice::from_raw_parts_mut(out, n * n);
    for j in 0..n {
        for i in 0..n {
            o[i + j * n] = if i >= j { l[(i, j)] } else { 0.0 };
        }
    }
    // A factor with a non-finite or non-positive diagonal is a failure, never a result.
    if (0..n).any(|j| !(o[j + j * n] > 0.0 && o[j + j * n].is_finite())) {
        return FAILED;
    }
    0
}

/// Eigen decomposition of a symmetric matrix, from its lower triangle.
/// `out` has n + n*n doubles: eigenvalues in ascending order, then the eigenvectors as
/// columns (column-major). Returns 0, `FAILED` (no convergence) or `BAD_INPUT`.
#[no_mangle]
pub unsafe extern "C" fn la_eigh(a: *const f64, n: usize, out: *mut f64) -> i32 {
    if a.is_null() || out.is_null() || !dims_ok(n, n) {
        return BAD_INPUT;
    }
    let Some(m) = to_mat(core::slice::from_raw_parts(a, n * n), n, n) else {
        return BAD_INPUT;
    };
    let Ok(e) = m.self_adjoint_eigen(Side::Lower) else {
        return FAILED;
    };
    let (u, s) = (e.U(), e.S().column_vector());
    let o = core::slice::from_raw_parts_mut(out, n + n * n);
    for j in 0..n {
        o[j] = s[j];
        for i in 0..n {
            o[n + i + j * n] = u[(i, j)];
        }
    }
    if o.iter().any(|v| !v.is_finite()) {
        return FAILED;
    }
    0
}

/// Thin singular value decomposition A = U diag(s) V', k = min(n, p).
/// `out` has k + n*k + p*k doubles: s in descending order, U (n-by-k), V (p-by-k).
/// Returns 0, `FAILED` (no convergence) or `BAD_INPUT`.
#[no_mangle]
pub unsafe extern "C" fn la_svd(a: *const f64, n: usize, p: usize, out: *mut f64) -> i32 {
    if a.is_null() || out.is_null() || !dims_ok(n, p) {
        return BAD_INPUT;
    }
    let Some(m) = to_mat(core::slice::from_raw_parts(a, n * p), n, p) else {
        return BAD_INPUT;
    };
    let Ok(d) = m.thin_svd() else {
        return FAILED;
    };
    let k = n.min(p);
    let (u, v, s) = (d.U(), d.V(), d.S().column_vector());
    let o = core::slice::from_raw_parts_mut(out, k + n * k + p * k);
    for j in 0..k {
        o[j] = s[j];
        for i in 0..n {
            o[k + i + j * n] = u[(i, j)];
        }
        for i in 0..p {
            o[k + n * k + i + j * p] = v[(i, j)];
        }
    }
    if o.iter().any(|v| !v.is_finite()) {
        return FAILED;
    }
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pivot_convention_and_rank() {
        // 4-by-3, third column = first + second: rank 2.
        let x = [1.0, 1.0, 1.0, 1.0, 1.0, 2.0, 3.0, 5.0, 2.0, 3.0, 4.0, 6.0];
        let f = pivoted_qr(&x, 4, 3, 0.0).unwrap();
        assert_eq!(f.rank, 2);
        for j in 0..3 {
            for i in 0..4 {
                let qr: f64 = (0..3).map(|t| f.q[i + t * 4] * f.r[t + j * 3]).sum();
                assert!((qr - x[i + f.perm[j] * 4]).abs() < 1e-13);
            }
        }
        let y = [1.0, 2.0, 2.0, 4.0];
        let s = least_squares(&f, &x, &y).unwrap();
        assert_eq!(s.beta[f.perm[2]], 0.0);
        assert!(s.xtx_inv[f.perm[2] * 4].is_nan());
    }

    #[test]
    fn bad_input_is_refused() {
        assert!(pivoted_qr(&[1.0, f64::NAN], 2, 1, 0.0).is_none());
        assert!(pivoted_qr(&[1.0], 2, 1, 0.0).is_none());
        let z = pivoted_qr(&[0.0; 4], 2, 2, 0.0).unwrap();
        assert!(z.rank == 0 && z.r.iter().all(|v| *v == 0.0));
        let wide = vec![1.0; 65536];
        let mut o = [0.0; 1];
        unsafe {
            assert_eq!(la_lstsq(wide.as_ptr(), 1, 65536, [1.0].as_ptr(), 0.0, o.as_mut_ptr()), BAD_INPUT);
        }
        let mut out = [0.0; 4];
        unsafe {
            assert_eq!(la_chol([1.0, 2.0, 2.0, 1.0].as_ptr(), 2, out.as_mut_ptr()), FAILED);
            assert_eq!(la_chol([4.0, 2.0, 2.0, 3.0].as_ptr(), 2, out.as_mut_ptr()), 0);
            assert_eq!(la_chol(core::ptr::null(), 2, out.as_mut_ptr()), BAD_INPUT);
        }
        assert!((out[0] - 2.0).abs() < 1e-15 && out[2] == 0.0);
    }
}
