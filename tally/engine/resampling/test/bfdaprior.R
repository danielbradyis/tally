# R references for bfdaprior.mjs (run in test/): Rscript bfdaprior.R   (R 4.3.3, BayesFactor 0.9.12-4.7, jsonlite).
# Writes refs-bfdaprior-r.json. Reads the priors, points and designs of refs-bfdaprior.json (made by bfda_prior.py).
# 1. One-sided Cauchy priors: BayesFactor ttest.tstat with nullInterval (BF of the truncated prior against the point null).
# 2. Every prior (Cauchy, shifted t, normal; one- or two-sided): R integrate over delta of prior x the noncentral t
#    density (from its definition, nested integrate; not Boost, not R's dt), divided by dt(t, nu) and the kept prior mass. BayesFactor has no shifted prior.
# 3. ttestBF on two synthetic data sets drawn here (set.seed), nullInterval and its complement; the data are stored.
# 4. Regions by uniroot on (2); exact fixed-N rates from R pt with ncp (normal design prior: integrate).
suppressMessages(library(BayesFactor)); library(jsonlite)
ref <- fromJSON("refs-bfdaprior.json", simplifyVector = FALSE)
side <- function(p) if (is.null(p$side)) "two" else p$side
dprior <- function(p) { m <- if (is.null(p$location)) 0 else p$location; s <- p$scale; df <- if (is.null(p$df)) 1 else p$df
  if (p$family == "normal") return(list(d = function(x) dnorm(x, m, s), p = function(x, lower.tail = TRUE) pnorm(x, m, s, lower.tail = lower.tail)))
  list(d = function(x) dt((x - m) / s, df) / s, p = function(x, lower.tail = TRUE) pt((x - m) / s, df, lower.tail = lower.tail)) }
# noncentral t density from its definition, T = (Z + ncp) / sqrt(U / nu), U ~ chi-square(nu):
#   f(t) = int_0^Inf dnorm(t sqrt(u / nu) - ncp) sqrt(u / nu) dchisq(u, nu) du   (R's dt with ncp warns in the tails)
dnct1 <- function(t, nu, ncp) { g <- function(u) dnorm(t * sqrt(u / nu) - ncp) * sqrt(u / nu) * dchisq(u, nu)
  pk <- max(nu - 2, 1); s <- sqrt(2 * nu); e <- c(0, max(0, pk - 8 * s), pk, pk + 8 * s, Inf); v <- 0
  for (k in 1:4) if (e[k + 1] > e[k]) v <- v + integrate(g, e[k], e[k + 1], rel.tol = 1e-12, abs.tol = 0, subdivisions = 1000L, stop.on.error = FALSE)$value
  v }
dnct <- function(t, nu, ncp) sapply(ncp, function(m) dnct1(t, nu, m))
logbf <- function(t, n1, n2, p) {
  nu <- n1 + n2 - 2; rne <- sqrt(n1 * n2 / (n1 + n2)); pr <- dprior(p); sd <- side(p)
  c0 <- t / rne; w <- sqrt(1 + t * t / (2 * nu)) / rne; m <- if (is.null(p$location)) 0 else p$location
  # finite range: the integrand (prior x likelihood) is negligible beyond 30 widths of the likelihood and of the prior;
  # R's dt with a large ncp loses precision, so it is never asked there
  lo <- min(c0 - 30 * w, m - 30 * p$scale); hi <- max(c0 + 30 * w, m + 30 * p$scale)
  if (sd == "positive") lo <- max(lo, 0); if (sd == "negative") hi <- min(hi, 0)
  mass <- switch(sd, two = 1, positive = pr$p(0, lower.tail = FALSE) , negative = pr$p(0))
  den <- dt(t, nu); f <- function(d) pr$d(d) * dnct(t, nu, d * rne) / den
  pts <- sort(unique(pmin(pmax(c(c0 + c(-8, -2, 0, 2, 8) * w, m), lo), hi))); e <- c(lo, pts, hi); v <- 0
  for (k in seq_len(length(e) - 1)) if (e[k + 1] > e[k]) v <- v + integrate(f, e[k], e[k + 1], rel.tol = 1e-11, abs.tol = 0, subdivisions = 1000L)$value
  log(v / mass) }
points <- lapply(ref$points, function(q) { p <- ref$priors[[q$prior]]
  o <- list(prior = q$prior, t = q$t, n1 = q$n1, n2 = q$n2, logbf10Integrate = logbf(q$t, q$n1, q$n2, p))
  if (p$family == "cauchy" && side(p) != "two") {
    ni <- if (side(p) == "positive") c(0, Inf) else c(-Inf, 0)
    tb <- ttest.tstat(q$t, q$n1, q$n2, nullInterval = ni, rscale = p$scale); o$logbf10BayesFactor <- tb$bf; o$properror <- tb$properror }
  o })
set.seed(20261119); datasets <- list()
for (k in 1:2) { n1 <- c(18, 30)[k]; n2 <- c(18, 22)[k]; x <- round(rnorm(n1, c(0.6, -0.2)[k]), 6); y <- round(rnorm(n2), 6)
  for (ni in list(c(0, Inf), c(-Inf, 0))) for (rs in c(sqrt(2) / 2, 1)) {
    b <- ttestBF(x, y, nullInterval = ni, rscale = rs); e <- extractBF(b)$bf
    datasets[[length(datasets) + 1]] <- list(x = x, y = y, side = if (ni[1] == 0) "positive" else "negative", scale = rs,
      t = unname(t.test(x, y, var.equal = TRUE)$statistic), bf10 = e[1], bf10Complement = e[2], properror = extractBF(b)$error[1]) } }
designs <- lapply(ref$designs, function(dz) { p <- ref$priors[[dz$prior]]; n1 <- dz$n1; n2 <- dz$n2
  L <- function(t) logbf(t, n1, n2, p); r <- function(f, a, b) uniroot(f, c(a, b), tol = 1e-13)$root
  g <- seq(-8, 8, by = 0.5); v <- sapply(g, L); i <- which.min(v); f10 <- function(t) L(t) - log(10); f01 <- function(t) L(t) + log(6)
  reg <- list(h1 = list(NA, NA), h0 = NA)
  if (i > 1 && i < length(g)) { tm <- optimize(L, c(g[i - 1], g[i + 1]), tol = 1e-10)$minimum
    reg$h1 <- list(r(f10, -40, tm), r(f10, tm, 40)); if (L(tm) < -log(6)) reg$h0 <- list(r(f01, -40, tm), r(f01, tm, 40))
  } else if (i == 1) { reg$h1 <- list(NA, r(f10, -8, 40)); reg$h0 <- list(NA, r(f01, -40, 8))
  } else { reg$h1 <- list(r(f10, -40, 8), NA); reg$h0 <- list(r(f01, -8, 40), NA) }
  nu <- n1 + n2 - 2; rne <- sqrt(n1 * n2 / (n1 + n2)); u <- function(x) !is.null(x) && !is.na(x)
  at <- function(d) { a <- reg$h1[[1]]; b <- reg$h1[[2]]
    ph1 <- (if (u(a)) pt(a, nu, d * rne) else 0) + (if (u(b)) pt(b, nu, d * rne, lower.tail = FALSE) else 0); ph0 <- 0
    if (is.list(reg$h0)) { c1 <- reg$h0[[1]]; e1 <- reg$h0[[2]]
      ph0 <- (if (u(e1)) pt(e1, nu, d * rne) else 1) - (if (u(c1)) pt(c1, nu, d * rne) else 0) }
    c(ph1, ph0) }
  rates <- lapply(dz$rates, function(rt) { e <- rt$effect
    v <- if (is.list(e)) sapply(1:2, function(k) integrate(function(d) sapply(d, function(z) dnorm(z, e$mean, e$sd) * at(z)[k]),
      e$mean - 10 * e$sd, e$mean + 10 * e$sd, rel.tol = 1e-10)$value) else at(e)
    list(effect = e, h1 = v[1], h0 = v[2]) })
  list(prior = dz$prior, n1 = n1, n2 = n2, regions = reg, rates = rates) })
write_json(list(made_by = paste0("R ", R.version$major, ".", R.version$minor, ", BayesFactor ", packageVersion("BayesFactor"), " (test/bfdaprior.R)"),
  points = points, datasets = datasets, designs = designs), "refs-bfdaprior-r.json", digits = NA, auto_unbox = TRUE, na = "null", null = "null")
