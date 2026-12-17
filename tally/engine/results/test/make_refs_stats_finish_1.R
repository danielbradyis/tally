# References for stats-finish-1 (30 Nov 2026): Mauchly's test, the partial eta squared interval of the
# repeated-measures ANOVA (N7) and the Cramer's V interval at a very small chi-square (N10). Base R only.
# Run: TALLY_ROOT=/path/to/repo Rscript make_refs_stats_finish_1.R   (TALLY_ROOT: the folder that holds tally/)
# Writes tally/engine/results/test/refs-stats-finish-1.json, read by stats-finish-1.test.mjs. All data invented.
root <- Sys.getenv("TALLY_ROOT", "/workspace")
out <- file.path(root, "tally", "engine", "results", "test", "refs-stats-finish-1.json")
set.seed(20261130)
num <- function(x) if (length(x) == 1) (if (is.na(x)) "null" else if (is.character(x)) paste0('"', x, '"') else format(x, digits = 15)) else paste0("[", paste(sapply(x, num), collapse = ", "), "]")
mat <- function(M) paste0("[", paste(apply(M, 1, num), collapse = ", "), "]")

# ---- repeated measures: n units (rows) by k occasions (columns) ----
helm <- function(k) { C <- contr.helmert(k); sweep(C, 2, sqrt(colSums(C^2)), "/") }
lim <- function(cdf, target) if (cdf(0) <= target) 0 else uniroot(function(l) cdf(l) - target, c(0, 5000), tol = 1e-13)$root
anderson <- function(W, q, v, three) { rho <- 1 - (2*q^2 + q + 2)/(6*q*v); z <- -v*rho*log(W); f <- q*(q + 1)/2 - 1
  w2 <- (q + 2)*(q - 1)*(q - 2)*(2*q^3 + 6*q^2 + three + 2)/(288*(v*q*rho)^2)
  p1 <- pchisq(z, f, lower.tail = FALSE); p1 + w2*(pchisq(z, f + 4, lower.tail = FALSE) - p1) }
make <- function(n, k, rho, shift, g = NULL) { E <- matrix(rnorm(n*k), n, k); for (j in 2:k) E[, j] <- rho*E[, j - 1] + sqrt(1 - rho^2)*E[, j]
  round(10 + rnorm(n) + E*matrix(seq(1, 1.6, length.out = k), n, k, byrow = TRUE) + matrix(shift*(seq_len(k) - 1), n, k, byrow = TRUE), 2) }
rm_case <- function(id, n, k, rho, shift, groups = NULL) {
  Y <- make(n, k, rho, shift)
  fit <- if (is.null(groups)) lm(Y ~ 1) else lm(Y ~ factor(groups))
  mt <- mauchly.test(fit, X = ~1); v <- fit$df.residual; W <- unname(mt$statistic)
  s <- paste0('{"id": "', id, '", "n": ', n, ', "k": ', k, ', "Y": ', mat(Y), ', "groups": ', if (is.null(groups)) "null" else num(groups),
    ', "mauchly": {"W": ', num(W), ', "p": ', num(mt$p.value), ', "pAnderson3q": ', num(anderson(W, k - 1, v, 3*(k - 1))), ', "errorDf": ', v, '}')
  if (is.null(groups)) {   # one group of units: the F test, both epsilons, and the interval at each epsilon's df
    C <- helm(k); df1 <- k - 1; df2 <- df1*(n - 1); cm <- colMeans(Y); rmn <- rowMeans(Y); gm <- mean(Y)
    ssC <- n*sum((cm - gm)^2); ssE <- sum((Y - outer(rmn, rep(1, k)) - outer(rep(1, n), cm) + gm)^2); F <- (ssC/df1)/(ssE/df2)
    M <- t(C) %*% cov(Y) %*% C; gg <- sum(diag(M))^2/(df1*sum(M*M)); den <- df1*(n - 1 - df1*gg)
    hf <- if (den > 0) min(1, max((n*df1*gg - 2)/den, 1/df1)) else 1
    iv <- function(e) { cdf <- function(l) pf(F, e*df1, e*df2, ncp = l); l <- c(lim(cdf, 0.975), lim(cdf, 0.025)); list(lambda = l, ci = l/(l + e*n*df1)) }
    a <- iv(gg); b <- iv(hf)
    cdfT <- function(l) pf(F, hf*df1, hf*df2, ncp = l); lu <- c(lim(cdfT, 0.975), lim(cdfT, 0.025))   # the usual recipe, for the report only
    s <- paste0(s, ', "F": ', num(F), ', "partialEtaSquared": ', num(ssC/(ssC + ssE)), ', "gg": ', num(gg), ', "hf": ', num(hf),
      ', "pHF": ', num(pf(F, hf*df1, hf*df2, lower.tail = FALSE)),
      ', "intervalGG": {"lambda": ', num(a$lambda), ', "ci": ', num(a$ci), '}, "intervalHF": {"lambda": ', num(b$lambda), ', "ci": ', num(b$ci),
      '}, "usualRecipe": {"ci": ', num(lu/(lu + hf*df1 + hf*df2 + 1)), '}')
  }
  paste0(s, "}")
}
rm <- c(rm_case("k3_n10", 10, 3, 0.6, 1.2), rm_case("k4_n12", 12, 4, 0.7, 0.9), rm_case("k4_n8_weak", 8, 4, 0.5, 0.05),
  rm_case("k5_n9", 9, 5, 0.8, 1), rm_case("k7_n12", 12, 7, 0.7, 0.6), rm_case("k7_n30", 30, 7, 0.4, 0.1),
  rm_case("k4_between3", 15, 4, 0.6, 0.3, rep(c("a", "b", "c"), each = 5)), rm_case("k7_between2", 20, 7, 0.7, 0.2, rep(c("a", "b"), c(9, 11))))

# ---- Cramer's V: r x c tables of counts, Pearson chi-square without continuity correction ----
cv_case <- function(id, tab) {
  t <- chisq.test(tab, correct = FALSE); X2 <- unname(t$statistic); df <- unname(t$parameter); N <- sum(tab); m <- min(dim(tab))
  stopifnot(min(t$expected) >= 5)   # Cochran's rule passes, so the engine gives an interval when one is defined
  c0 <- pchisq(X2, df); defined <- c0 > 0.025   # at or below 0.025 no noncentrality solves pchisq(X2, df, ncp) = 0.025: the cdf only falls as ncp rises
  if (defined) { cdf <- function(l) pchisq(X2, df, ncp = l); l <- c(lim(cdf, 0.975), lim(cdf, 0.025)); ci <- pmin(1, sqrt(l/(N*(m - 1)))) }
  else stopifnot(all(sapply(c(1e-6, 0.01, 1, 10, 100), function(l) pchisq(X2, df, ncp = l)) < 0.025))
  paste0('{"id": "', id, '", "table": ', mat(tab), ', "chi2": ', num(X2), ', "df": ', df, ', "cdfAtZero": ', num(c0), ', "defined": ', tolower(defined),
    if (defined) paste0(', "lambda": ', num(l), ', "ci": ', num(ci)) else "", "}")
}
cv <- c(cv_case("chi2_zero_3x3", rbind(c(10, 20, 30), c(20, 40, 60), c(5, 10, 15))),
  cv_case("chi2_zero_2x3", rbind(c(12, 18, 30), c(8, 12, 20))),
  cv_case("below_cut_3x3", rbind(c(20, 21, 19), c(21, 19, 20), c(19, 20, 21))),
  cv_case("below_cut_2x3", rbind(c(30, 30, 31), c(30, 31, 30))),
  cv_case("above_cut_3x3", rbind(c(22, 20, 18), c(19, 21, 20), c(19, 19, 22))),
  cv_case("lower_zero_3x3", rbind(c(25, 20, 15), c(18, 22, 20), c(17, 18, 25))),
  cv_case("clear_3x3", rbind(c(40, 15, 5), c(15, 30, 15), c(5, 15, 40))),
  cv_case("clear_2x4", rbind(c(30, 20, 10, 8), c(9, 12, 22, 31))))
stopifnot(sum(grepl('"defined": false', cv)) == 4, sum(grepl('"defined": true', cv)) == 4)

writeLines(c("{", '  "format": "stats-finish-1 references",', paste0('  "made_by": "', R.version.string, ', base R: mauchly.test, pf and pchisq with ncp, uniroot",'),
  '  "tolerance": 1e-6,', '  "repeated": [', paste0("    ", rm, collapse = ",\n"), "  ],", '  "cramersV": [', paste0("    ", cv, collapse = ",\n"), "  ]", "}"), out)
cat("wrote", out, "\n")
