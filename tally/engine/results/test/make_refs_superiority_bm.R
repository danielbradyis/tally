# R reference for the default probability-of-superiority interval 'newcombe_5_bm' (superiority.mjs; owed since
# results-19: the earlier session had no R, test/make_refs_superiority.py was its only check).
# Written here from the papers, with no code from superiority.mjs or the Python reference:
# - theta-hat = P(Y > X) + 0.5 P(Y = X) from mid-ranks (Brunner and Munzel 2000, p-hat = (mean pooled rank of Y - (nY + 1)/2) / nX);
# - V_BM from the rank form (Brunner and Munzel 2000, eq. for sigma_i^2 from pooled minus internal ranks), checked against
#   brunnermunzel::brunnermunzel.test (its se recovered from the t interval) and pROC::var(roc, method = "delong");
# - df: Brunner-Munzel Satterthwaite df, checked against brunnermunzel.test's parameter;
# - Newcombe (2006, Stat Med 25:543-557) method 5 variance with N* = (m + n)/2, limits by uniroot (tol 1e-14);
# - kappa = max(1, V_BM / V_N5(theta-hat)) when 0 < theta-hat < 1, else 1; quantile qt(a, max(df, 1)), or qnorm when V_BM = 0.
# Cases: the a and b of refs-superiority-py.json (synthetic, seeded). Y = b, X = a.
# Run from tally/engine/results/test:  Rscript make_refs_superiority_bm.R   (writes refs-superiority-bm-r.json)
suppressMessages({ library(brunnermunzel); library(pROC); library(jsonlite) })
P <- fromJSON("refs-superiority-py.json", simplifyVector = FALSE)
vN5 <- function(t, m, n) { Ns <- (m + n) / 2; t * (1 - t) / (m * n) * (1 + (Ns - 1) * (1 - t) / (2 - t) + (Ns - 1) * t / (1 + t)) }
lim <- function(th, m, n, q, k) {
  f <- function(t) (t - th)^2 - q^2 * k * vN5(t, m, n)
  # at theta-hat 0 or 1, V_N5(theta-hat) = 0, so f(theta-hat) = 0 is the trivial root: start just inside instead
  lo <- if (th <= 0) 0 else uniroot(f, c(0, if (th >= 1) 1 - 1e-12 else th), tol = 1e-14)$root
  hi <- if (th >= 1) 1 else uniroot(f, c(if (th <= 0) 1e-12 else th, 1), tol = 1e-14)$root
  c(lo, hi)
}
one <- function(cc) {
  x <- unlist(cc$a); y <- unlist(cc$b); m <- length(y); n <- length(x)
  r <- rank(c(y, x)); ry <- r[1:m]; rx <- r[(m + 1):(m + n)]
  th <- (mean(ry) - (m + 1) / 2) / n
  dy <- ry - rank(y); dx <- rx - rank(x)          # pooled minus internal ranks = placements times the other size
  s2y <- var(dy) / n^2; s2x <- var(dx) / m^2        # variance of the placements
  v <- s2y / m + s2x / n
  df <- if (v > 0) v^2 / ((s2y / m)^2 / (m - 1) + (s2x / n)^2 / (n - 1)) else NA
  bm <- tryCatch(brunnermunzel.test(x, y), error = function(e) NULL)
  bmse <- if (!is.null(bm) && v > 0) unname(diff(bm$conf.int) / (2 * qt(0.975, bm$parameter))) else NA
  dl <- if (v > 0 && th > 0 && th < 1) var(roc(c(rep(0, n), rep(1, m)), c(x, y), direction = "<", quiet = TRUE), method = "delong") else NA
  out <- list(estimate = th, var_bm = v, df = df, bm_package_se = bmse, bm_package_df = if (is.null(bm)) NA else unname(bm$parameter),
              bm_package_estimate = if (is.null(bm)) NA else unname(bm$estimate), delong_var = dl)
  for (lev in c(0.95, 0.9)) {
    a <- (1 + lev) / 2; vn <- vN5(th, m, n)
    k <- if (th > 0 && th < 1 && vn > 0) max(1, v / vn) else 1
    q <- if (v > 0) qt(a, max(df, 1)) else qnorm(a)
    out[[if (lev == 0.95) "ci95" else "ci90"]] <- lim(th, m, n, q, k)
    if (lev == 0.95) { out$kappa <- k; out$q <- q }
  }
  out
}
res <- lapply(P, one)
writeLines(toJSON(list(made = "Rscript make_refs_superiority_bm.R", R = R.version.string,
  brunnermunzel = as.character(packageVersion("brunnermunzel")), pROC = as.character(packageVersion("pROC")), cases = res),
  auto_unbox = TRUE, digits = NA, pretty = TRUE, na = "null"), "refs-superiority-bm-r.json")
