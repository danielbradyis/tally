# R reference numbers for exact Kendall S with ties (tiedS.mjs) and exact Pettitt P (series.mjs); numbers only.
# Run: R_LIBS=/tmp/Rlib Rscript make_r_ties4.R  (writes r_ties4.json beside it; about 1 min). R 4.3.3 from Ubuntu's
# archive with jsonlite; trend 1.1.10 from CRAN into /tmp/Rlib. R and trend are GPL: used only to compute reference
# numbers; no R code is copied. Data: synthetic, from the fixed seed below.
# Kinds: 'R brute force' = every distinct arrangement of the permuted values listed and counted in R (exact
# integer counts); 'R function' = cor.test or trend::pettitt.test output; 'R Monte Carlo' = 1e6 random
# permutations in R (P and its standard error), for sizes past brute force.
suppressMessages({ library(jsonlite); library(trend) })
set.seed(20261120)
cases <- list()
add <- function(id, fn, kind, args, expect, tol) cases[[length(cases) + 1]] <<- list(id = id, fn = fn, kind = kind, args = args, expect = expect, tol = tol)

# every distinct arrangement of a multiset (one row each)
arrangements <- function(v) {
  u <- sort(unique(v)); cnt <- as.integer(table(factor(v, levels = u)))
  rec <- function(cnt) {
    if (sum(cnt) == 0) return(matrix(numeric(0), 1, 0))
    out <- NULL
    for (g in which(cnt > 0)) { c2 <- cnt; c2[g] <- c2[g] - 1; m <- rec(c2); out <- rbind(out, cbind(u[g], m)) }
    out
  }
  rec(cnt)
}
two <- function(lo, hi, tot) min(1, 2 * min(lo, hi) / tot)

# ---- Kendall S with ties: brute force over every arrangement of y, x fixed ----
Sof <- function(x, M) { n <- length(x); s <- numeric(nrow(M))
  for (i in 1:(n - 1)) for (j in (i + 1):n) s <- s + sign(x[j] - x[i]) * sign(M[, j] - M[, i]); s }
kt <- function(id, x, y, fn = "kendallTauB") {
  M <- arrangements(y); s <- Sof(x, M); S0 <- Sof(x, matrix(y, 1))
  lo <- sum(s <= S0); hi <- sum(s >= S0); tot <- nrow(M)
  ct <- suppressWarnings(cor.test(x, y, method = "kendall", exact = FALSE))
  args <- if (fn == "mannKendall") list(y = y) else list(x = x, y = y)
  add(id, fn, "R brute force", args, list(test.S = S0, test.pLess = lo / tot, test.pGreater = hi / tot, test.p = two(lo, hi, tot)), 1e-12)
  add(paste0(id, ".cor"), fn, "R function cor.test", args, list(tauB = unname(ct$estimate), z = unname(ct$statistic)), 1e-10)
}
kt("tau.ties.both.8", c(1, 1, 2, 2, 2, 3, 4, 4), c(2, 1, 1, 3, 3, 2, 4, 3))
kt("tau.ties.both.10", round(runif(10, 0, 3)), round(runif(10, 0, 3)))
kt("tau.ties.both.11", round(runif(11, 0, 4)), round(runif(11, 0, 2)))
kt("tau.ties.y.9", c(5.2, 1.1, 3.3, 8.4, 2.2, 7.7, 4.4, 6.6, 9.1), c(1, 1, 2, 2, 2, 3, 3, 4, 4))
kt("tau.ties.x.10", round(runif(10, 0, 2)), rnorm(10))
kt("tau.ties.strong.10", c(1, 1, 1, 2, 2, 3, 3, 4, 4, 4), c(1, 2, 1, 2, 3, 3, 4, 4, 5, 5))
kt("mk.ties.11", 1:11, c(3, 1, 3, 2, 4, 4, 5, 3, 6, 6, 7), "mannKendall")
kt("mk.ties.10", 1:10, round(seq(0, 3, length.out = 10) + runif(10, -1, 1)), "mannKendall")

# past brute force: R Monte Carlo, 1e6 permutations
ktmc <- function(id, x, y, B = 1e6) {
  S0 <- Sof(x, matrix(y, 1)); lo <- 0; hi <- 0
  for (k in 1:(B / 1e5)) { M <- t(replicate(1e5, sample(y))); s <- Sof(x, M); lo <- lo + sum(s <= S0); hi <- hi + sum(s >= S0) }
  p <- min(1, 2 * min(lo, hi) / B); se <- 2 * sqrt((min(lo, hi) / B) * (1 - min(lo, hi) / B) / B)
  add(id, "kendallTauB", "R Monte Carlo", list(x = x, y = y), list(test.p = p, se = se, test.S = S0), 0)
}
x40 <- round(runif(40, 0, 5)); ktmc("tau.ties.mc.40", x40, round(x40 / 2 + runif(40, 0, 3)))

# ---- Pettitt: brute force over every arrangement; trend::pettitt.test for the approximation ----
Kof <- function(M) { n <- ncol(M); K <- numeric(nrow(M))
  for (t in 1:(n - 1)) { u <- numeric(nrow(M))
    for (i in 1:t) for (j in (t + 1):n) u <- u + sign(M[, i] - M[, j]); K <- pmax(K, abs(u)) }
  K }
pt_ <- function(id, y) {
  M <- arrangements(y); K <- Kof(M); K0 <- Kof(matrix(y, 1))
  pr <- pettitt.test(y)
  add(id, "pettitt", "R brute force", list(y = y), list(K = K0, p = sum(K >= K0) / nrow(M)), 1e-12)
  add(paste0(id, ".approx"), "pettitt", "R function trend::pettitt.test", list(y = y),
      list(K = unname(pr$statistic), pApprox = unname(pr$p.value), changePoint = unname(pr$estimate)), 1e-12)
}
pt_("pettitt.exact.8", c(1.2, 0.4, 2.2, 1.9, 3.8, 4.1, 3.3, 5.0))
pt_("pettitt.exact.9", round(c(rnorm(5, 0), rnorm(4, 1.5)), 3))
pt_("pettitt.null.9", round(rnorm(9), 3))
pt_("pettitt.ties.10", c(1, 2, 1, 2, 2, 3, 3, 4, 3, 4))
pt_("pettitt.ties.11", round(c(rnorm(6, 2), rnorm(5, 3.5))))
pt_("pettitt.ties.heavy.12", c(0, 0, 1, 0, 1, 1, 1, 2, 1, 2, 2, 2))

ptmc <- function(id, y, B = 1e6) {
  K0 <- Kof(matrix(y, 1)); r <- rank(y); n <- length(y); hits <- 0
  for (k in 1:(B / 1e5)) { M <- t(replicate(1e5, sample(r))); U <- t(apply(2 * M - n - 1, 1, cumsum))[, 1:(n - 1)]
    hits <- hits + sum(apply(abs(U), 1, max) >= K0 - 1e-9) }
  add(id, "pettitt", "R Monte Carlo", list(y = y), list(p = hits / B, se = sqrt(hits / B * (1 - hits / B) / B), K = K0), 0)
}
ptmc("pettitt.mc.20", round(c(rnorm(12, 0), rnorm(8, 0.8)), 3))
ptmc("pettitt.mc.ties.30", round(c(rnorm(15, 2), rnorm(15, 2.8))))

writeLines(toJSON(list(source = paste("R", R.version$major, R.version$minor, "trend", packageVersion("trend")), cases = cases),
  auto_unbox = TRUE, digits = NA), file.path(dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE))), "r_ties4.json"))
