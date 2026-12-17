# Reference values for the gauge R&R Average-and-Range method (gauge.mjs, method 'averageRange'). R 4.3.3, base only.
# Synthetic studies from fixed seeds (no book or package data). d2 and d3 by R's integrate(), so the constants are
# independent of the engine's quadrature and of mpmath. Formulas written from the AIAG MSA (4th ed.) definitions.
# Run: Rscript make_refs_qc5.R > refs-qc5.json
library(jsonlite)
d2 <- function(m) integrate(function(x) 1 - pnorm(x)^m - pnorm(-x)^m, -Inf, Inf, rel.tol = 1e-13)$value
er2 <- function(m) m * (m - 1) * integrate(function(x) sapply(x, function(a) dnorm(a) *
  integrate(function(y) (y - a)^2 * dnorm(y) * (pnorm(y) - pnorm(a))^(m - 2), a, Inf, rel.tol = 1e-12)$value), -Inf, Inf, rel.tol = 1e-12)$value
study <- function(seed, p, o, r, sdPart, sdOp, sdInt, sdErr) {
  set.seed(seed)
  pe <- rnorm(p, 0, sdPart); oe <- rnorm(o, 0, sdOp); ie <- matrix(rnorm(p * o, 0, sdInt), p)
  d <- expand.grid(rep = 1:r, operator = 1:o, part = 1:p)
  d$value <- round(20 + pe[d$part] + oe[d$operator] + ie[cbind(d$part, d$operator)] + rnorm(nrow(d), 0, sdErr), 3)
  cr <- tapply(d$value, list(d$part, d$operator), function(v) max(v) - min(v))
  rbar <- mean(cr); xdiff <- diff(range(tapply(d$value, d$operator, mean))); rp <- diff(range(tapply(d$value, d$part, mean)))
  K1 <- 1 / d2(r); K2 <- 1 / sqrt(er2(o)); K3 <- 1 / sqrt(er2(p))
  ev <- rbar * K1; avsq <- (xdiff * K2)^2 - ev^2 / (p * r); av <- sqrt(max(0, avsq))
  grr <- sqrt(ev^2 + av^2); pv <- rp * K3; tv <- sqrt(grr^2 + pv^2)
  list(seed = seed, parts = d$part, operators = d$operator, values = d$value, rbar = rbar, xdiff = xdiff, rp = rp,
       K1 = K1, K2 = K2, K3 = K3, ev = ev, av = av, avsq = avsq, grr = grr, pv = pv, tv = tv, ndcRaw = 1.41 * pv / grr,
       pctEV = 100 * ev / tv, pctAV = 100 * av / tv, pctGRR = 100 * grr / tv, pctPV = 100 * pv / tv, tolerance = 2.5, pctTolGRR = 100 * 6 * grr / 2.5, pctContribGRR = 100 * grr^2 / tv^2)
}
out <- list(ar_10_3_3 = study(20261121, 10, 3, 3, 1, 0.3, 0.15, 0.25),
            ar_5_2_2 = study(20261122, 5, 2, 2, 0.8, 0.2, 0, 0.3),
            ar_12_4_2 = study(20261123, 12, 4, 2, 0.5, 0, 0, 0.4))
# Ratio interval for theta = part/GRR (crossed, interaction): MLS bounds (Ting et al. 1990) on delta(R) = part - R GRR,
# written here from the published formulas, inverted by uniroot; mean squares from aov.
mlsR <- function(cf, ms, df, a) {
  est <- sum(cf * ms); P <- which(cf > 0 & ms > 0); Q <- which(cf < 0 & ms > 0)
  G <- 1 - df / qchisq(1 - a, df); H <- df / qchisq(a, df) - 1
  term <- function(i) cf[i] * ms[i]
  vl <- sum((G[P] * term(P))^2) + sum((H[Q] * term(Q))^2); vu <- sum((H[P] * term(P))^2) + sum((G[Q] * term(Q))^2)
  for (q in P) for (r in Q) {
    F1 <- qf(1 - a, df[q], df[r]); F2 <- qf(a, df[q], df[r]); cc <- term(q) * -term(r)
    vl <- vl + ((F1 - 1)^2 - (G[q] * F1)^2 - H[r]^2) / F1 * cc
    vu <- vu + ((1 - F2)^2 - (H[q] * F2)^2 - G[r]^2) / F2 * cc
  }
  gstar <- function(S, i, j) { n <- df[i] + df[j]; ((1 - n / qchisq(1 - a, n))^2 * n^2 / (df[i] * df[j]) - G[i]^2 * df[i] / df[j] - G[j]^2 * df[j] / df[i]) / (length(S) - 1) }
  if (length(P) > 1 && length(Q) > 0) for (i in P) for (j in P) if (i < j) vl <- vl + gstar(P, i, j) * term(i) * term(j)
  if (length(Q) > 1 && length(P) > 0) for (i in Q) for (j in Q) if (i < j) vu <- vu + gstar(Q, i, j) * term(i) * term(j)
  c(lower = est - sqrt(max(0, vl)), upper = est + sqrt(max(0, vu)))
}
ratio <- function(st) {
  d <- data.frame(value = st$values, part = factor(st$parts), operator = factor(st$operators))
  p <- nlevels(d$part); o <- nlevels(d$operator); r <- nrow(d) / (p * o)
  a <- summary(aov(value ~ part * operator, data = d))[[1]]; ms <- a$`Mean Sq`; df <- a$Df # part, operator, interaction, error
  cfs <- function(R) c(1 / (o * r), -R / (p * r), -1 / (o * r) - R * (p - 1) / (p * r), -R * (r - 1) / r)
  lo <- function(R) mlsR(cfs(R), ms, df, 0.025)[["lower"]]; up <- function(R) mlsR(cfs(R), ms, df, 0.025)[["upper"]]
  L <- if (lo(0) <= 0) 0 else uniroot(lo, c(0, 1e6), tol = 1e-13)$root
  U <- if (up(0) <= 0) 0 else uniroot(up, c(0, 1e6), tol = 1e-13)$root
  list(ms = ms, lower = L, upper = U)
}
for (k in names(out)) out[[k]]$ratio <- ratio(out[[k]])
cat(toJSON(list(source = "make_refs_qc5.R", R = R.version.string, cases = out), digits = NA, auto_unbox = TRUE))
