# R reference numbers for assoc.mjs, series.mjs, blocks.mjs and strata.mjs (numbers only).
# Run: Rscript make_r_ranks2.R  (writes r_ranks2.json beside it). R 4.3.3 from Ubuntu's archive, with
# jsonlite and epiR (r-cran-epir). R and epiR are GPL: used only to compute reference numbers; no R code is copied.
# Kinds: 'R function' = an R function's own output; 'R delta' = ASE1 by a numerical delta method on the
# multinomial (an independent derivation, not the closed form); 'R formula' = the published formula
# recomputed literally in base R (a second coding, weaker evidence).
suppressMessages({ library(jsonlite); library(epiR) })
set.seed(20261119)
cases <- list()
add <- function(id, fn, kind, args, expect, tol) cases[[length(cases) + 1]] <<- list(id = id, fn = fn, kind = kind, args = args, expect = expect, tol = tol)

# ---- Kendall tau-b test: cor.test ----
kt <- function(id, x, y) {
  ct <- suppressWarnings(cor.test(x, y, method = "kendall"))
  add(id, "kendallTauB", "R function cor.test", list(x = x, y = y),
      list(tauB.estimate = unname(ct$estimate), test.p = ct$p.value), 1e-10)
}
kt("tau.exact.12", c(3.1, 1.2, 5.5, 4.4, 2.0, 6.7, 8.1, 7.2, 9.9, 0.4, 10.2, 11.5), c(2, 1, 6, 3, 4, 5, 9, 8, 7, 0.5, 12, 10))
kt("tau.ties.20", round(runif(20, 0, 5)), round(runif(20, 0, 5)))
x60 <- rnorm(60); kt("tau.normal.60", x60, x60 + rnorm(60))

# ---- ASE1 by numerical delta method on the multinomial ----
meas <- function(p, R, C) {
  P <- matrix(p, R, C); Cc <- 0; Dd <- 0
  for (i in 1:R) for (j in 1:C) for (k in 1:R) for (l in 1:C) {
    if (k > i && l > j) Cc <- Cc + P[i, j] * P[k, l]
    if (k > i && l < j) Dd <- Dd + P[i, j] * P[k, l]
  }
  r <- rowSums(P); cc <- colSums(P)
  c(gamma = (Cc - Dd) / (Cc + Dd), tauB = 2 * (Cc - Dd) / sqrt((1 - sum(r^2)) * (1 - sum(cc^2))),
    dCR = 2 * (Cc - Dd) / (1 - sum(r^2)), dRC = 2 * (Cc - Dd) / (1 - sum(cc^2)))
}
ase <- function(id, tab) {
  R <- nrow(tab); C <- ncol(tab); n <- sum(tab); p <- as.vector(tab) / n
  est <- meas(p, R, C); G <- matrix(0, length(p), 4); h <- 1e-6
  for (q in seq_along(p)) { e <- rep(0, length(p)); e[q] <- h; G[q, ] <- (meas(p + e, R, C) - meas(p - e, R, C)) / (2 * h) }
  V <- t(G) %*% (diag(p) - p %o% p) %*% G / n
  s <- sqrt(diag(V))
  add(id, "ordinalAssociation", "R delta", list(table = lapply(1:R, function(i) tab[i, ])),
      list(gamma.estimate = est[["gamma"]], gamma.ase1 = s[1], tauB.estimate = est[["tauB"]], tauB.ase1 = s[2],
           somersD.colGivenRow.estimate = est[["dCR"]], somersD.colGivenRow.ase1 = s[3],
           somersD.rowGivenCol.estimate = est[["dRC"]], somersD.rowGivenCol.ase1 = s[4]), 1e-6)
}
ase("assoc.3x3", matrix(c(10, 4, 1, 5, 8, 3, 2, 6, 9), 3))
ase("assoc.2x4", matrix(c(12, 3, 9, 7, 5, 10, 2, 14), 2))
ase("assoc.4x3.neg", matrix(c(1, 4, 7, 12, 5, 6, 6, 4, 11, 6, 3, 1), 4))

# ---- Mann-Kendall: cor.test against the order ----
mk <- function(id, y) {
  n <- length(y); ties <- any(duplicated(y)); ex <- !ties && n < 50
  ct <- suppressWarnings(cor.test(seq_len(n), y, method = "kendall", exact = ex, continuity = !ex))
  e <- list(p = ct$p.value)
  if (!ex) e$z <- unname(ct$statistic)
  add(id, "mannKendall", "R function cor.test", list(y = y), e, 1e-10)
}
mk("mk.exact.15", c(5.1, 4.8, 6.2, 5.9, 7.0, 6.1, 7.7, 8.2, 6.9, 8.8, 9.4, 8.1, 9.9, 10.3, 9.6))
mk("mk.ties.30", round(cumsum(rnorm(30, 0.1)), 0))
mk("mk.normal.70", cumsum(rnorm(70)))

# ---- Theil-Sen interval with tied y: Sen's formula as trend::sens.slope documents it ----
ts <- function(id, y, conf = 0.95) {
  n <- length(y); x <- seq_len(n); d <- c()
  for (i in 1:(n - 1)) for (j in (i + 1):n) d <- c(d, (y[j] - y[i]) / (x[j] - x[i]))
  d <- sort(d); N <- length(d); tt <- table(y); tt <- tt[tt > 1]
  varS <- (n * (n - 1) * (2 * n + 5) - sum(tt * (tt - 1) * (2 * tt + 5))) / 18
  C <- qnorm(1 - (1 - conf) / 2) * sqrt(varS)
  add(id, "theilSen", "R formula", list(y = y, conf = conf),
      list(slope = median(d), ci.0 = d[round((N - C) / 2)], ci.1 = d[round((N + C) / 2) + 1]), 1e-12)
}
ts("ts.ties.25", round(cumsum(rnorm(25, 0.3)), 0))
ts("ts.ties.40.c90", round(1:40 * 0.2 + rnorm(40), 1), 0.90)

# ---- Pettitt: the double sum literally ----
pt_ <- function(id, y) {
  n <- length(y); U <- sapply(1:(n - 1), function(t) sum(sign(outer(y[1:t], y[(t + 1):n], "-"))))
  K <- max(abs(U))
  add(id, "pettitt", "R formula", list(y = y),
      list(K = K, changePoint = which.max(abs(U)), p = min(1, 2 * exp(-6 * K^2 / (n^3 + n^2)))), 1e-12)
}
pt_("pettitt.shift.40", c(rnorm(22, 0), rnorm(18, 1.2)))
pt_("pettitt.ties.30", round(c(rnorm(10, 3), rnorm(20, 4)), 0))

# ---- Quade: quade.test ----
qd <- function(id, m) {
  q <- quade.test(m)
  add(id, "quade", "R function quade.test", list(data = lapply(1:nrow(m), function(i) m[i, ])),
      list(F = unname(q$statistic), p = q$p.value), 1e-10)
}
qd("quade.7x4", matrix(c(5, 4, 7, 10, 12, 1, 3, 1, 0, 2, 16, 12, 22, 22, 35, 5, 4, 3, 5, 4, 10, 9, 7, 13, 10, 19, 18, 28, 37, 58, 10, 7, 6, 8, 7), 7, byrow = FALSE)[, 1:4])
qd("quade.ties.10x3", matrix(round(runif(30, 0, 6)), 10))

# ---- Friedman post hoc: formulas in base R (ptukey, pt) ----
ph <- function(id, m) {
  b <- nrow(m); k <- ncol(m); r <- t(apply(m, 1, rank)); R <- colSums(r); A <- sum(r^2)
  pr <- combn(k, 2); dif <- R[pr[1, ]] - R[pr[2, ]]
  nem <- ptukey(abs(dif) / sqrt(b * k * (k + 1) / 12), k, Inf, lower.tail = FALSE) # studentized range; Demsar q = this / sqrt(2)
  df <- (b - 1) * (k - 1); tt <- dif / sqrt(2 * (b * A - sum(R^2)) / df)
  con <- ptukey(abs(tt) * sqrt(2), k, df, lower.tail = FALSE)
  hol <- p.adjust(2 * pt(abs(tt), df, lower.tail = FALSE), "holm")
  dat <- lapply(1:b, function(i) m[i, ])
  add(paste0(id, ".nemenyi"), "friedmanPosthoc", "R formula", list(data = dat, options = list(method = "nemenyi")), list(p = nem), 1e-8)
  add(paste0(id, ".conover"), "friedmanPosthoc", "R formula", list(data = dat, options = list(method = "conover")), list(p = con, statistic = tt), 1e-8)
  add(paste0(id, ".conover.holm"), "friedmanPosthoc", "R formula", list(data = dat, options = list(method = "conover", adjust = "holm")), list(p = hol), 1e-10)
}
ph("posthoc.12x4", matrix(round(rnorm(48, rep(c(0, 0.3, 0.8, 1.2), each = 12)), 1), 12))
ph("posthoc.ties.9x3", matrix(round(runif(27, 0, 4)), 9))

# ---- Breslow-Day: epiR epi.2by2 bOR.homog ----
bd <- function(id, arr) {
  r <- epi.2by2(as.table(arr), method = "cohort.count")
  K <- dim(arr)[3]
  add(id, "breslowDay", "R function epiR::epi.2by2 bOR.homog", list(strata = lapply(1:K, function(k) lapply(1:2, function(i) arr[i, , k]))),
      list(bOR = r$massoc.detail$bOR.homog$test.statistic, p.bOR = r$massoc.detail$bOR.homog$p.value), 1e-8)
}
bd("bd.3", array(c(20, 10, 15, 25, 12, 8, 10, 20, 30, 12, 9, 14), dim = c(2, 2, 3)))
bd("bd.5", array(c(5, 12, 9, 20, 18, 4, 7, 11, 3, 9, 10, 8, 14, 2, 6, 15, 22, 11, 13, 9), dim = c(2, 2, 5)))

writeLines(toJSON(list(meta = list(r = R.version.string, epiR = as.character(packageVersion("epiR")), made = "2026-11-19"), cases = cases),
  auto_unbox = TRUE, digits = NA, pretty = TRUE), "r_ranks2.json")
