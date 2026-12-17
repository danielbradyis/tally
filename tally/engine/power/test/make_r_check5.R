# References for power-7: kappa with 3+ categories and 3+ raters. MIT, Copyright (c) 2026 Daniel Brady.
# Own R code (independent of power.mjs) for the common-kappa agreement model, plus a seeded simulation of the tests on synthetic data.
# kappaSize 1.2 (GPL >= 2) is run as a reference only (its N stored; no code read or copied).
# Run: R_LIBS=<lib> Rscript test/make_r_check5.R > test/r_check5.json   (R 4.3.3, kappaSize 1.2)
suppressMessages(library(kappaSize))
pats <- function(c, R) { m <- as.matrix(expand.grid(rep(list(0:R), c))); m[rowSums(m) == R, , drop = FALSE] }
modelX <- function(X, p, R) list(ind = exp(lfactorial(R) - rowSums(lfactorial(X)) + (X %*% log(p))[, 1]), ag = ((X == R) %*% p)[, 1])
model <- function(p, R) modelX(pats(length(p), R), p, R)
Pk <- function(m, k) (1 - k) * m$ind + k * m$ag
S <- function(m, kd, kn) { a <- Pk(m, kd); b <- Pk(m, kn); sum((b - a)^2 / a) }   # denominator at kd
pow2 <- function(s, n, al) { r <- sqrt(n * s); pnorm(r - qnorm(1 - al / 2)) + pnorm(-r - qnorm(1 - al / 2)) }
klo <- function(p, R) max(-p^(R - 1) / (1 - p^(R - 1))) + 1e-9       # smallest kappa with all chances >= 0
ll <- function(cnt, P) sum(ifelse(cnt > 0, cnt * log(P), 0))
lrKnown <- function(cnt, m, p, R, k0) { f <- function(k) -ll(cnt, Pk(m, k)); o <- optimize(f, c(klo(p, R), 1 - 1e-9), tol = 1e-10)
  list(stat = 2 * (f(k0) - o$objective), khat = o$minimum, f = f, fmin = o$objective) }
sm <- function(t) { e <- exp(c(0, t)); e / sum(e) }
lrEst <- function(cnt, p, R, k0) {   # LR test of kappa = k0 with the category chances estimated (both fits by optim)
  X <- pats(length(p), R); M <- function(q) modelX(X, q, R)
  t0 <- log(p[-1] / p[1])
  n0 <- optim(t0, function(t) -ll(cnt, Pk(M(sm(t)), k0)), method = "BFGS")$value
  f1 <- function(v) { q <- sm(v[-1]); k <- v[1]; if (k < klo(q, R) || k >= 1) return(1e10); -ll(cnt, Pk(M(q), k)) }
  n1 <- min(optim(c(k0, t0), f1)$value, optim(c(0.5, t0), f1)$value)
  2 * (n0 - min(n1, n0)) }
out <- c(); set.seed(20261119)
pc <- list(list(0.4, 0.6, c(0.2, 0.3, 0.5), 3), list(0.4, 0.6, c(0.2, 0.3, 0.5), 4), list(0.2, 0.4, c(0.25, 0.25, 0.25, 0.25), 6),
           list(0.4, 0.5, c(0.3, 0.6, 0.1), 3), list(0.6, 0.75, c(0.1, 0.2, 0.3, 0.4), 5), list(0.1, 0.3, c(0.5, 0.3, 0.2), 4), list(0.2, 0.6, c(0.25, 0.25, 0.25, 0.25), 6))
for (c in pc) { p <- c[[3]]; R <- c[[4]]; m <- model(p, R); s <- S(m, c[[1]], c[[2]])
  nEx <- uniroot(function(n) pow2(s, n, 0.05) - 0.8, c(1, 1e6), tol = 1e-12)$root; n <- ceiling(nEx)
  ks <- suppressWarnings(switch(as.character(length(p)), "3" = Power3Cats, "4" = Power4Cats)(c[[1]], c[[2]], p, R, 0.05, 0.8))$N
  P1 <- Pk(m, c[[2]]); B <- 20000; rk <- 0; rkP <- 0
  for (i in 1:B) { cnt <- rmultinom(1, n, P1)[, 1]; rk <- rk + (lrKnown(cnt, m, p, R, c[[1]])$stat > qchisq(0.95, 1)) }
  Be <- 2000; re <- 0
  for (i in 1:Be) { cnt <- rmultinom(1, n, P1)[, 1]; re <- re + (lrEst(cnt, p, R, c[[1]]) > qchisq(0.95, 1)) }
  out <- c(out, sprintf('{"kind":"power","kappa0":%s,"kappa1":%s,"props":[%s],"raters":%d,"S":%.12g,"nExact":%.10g,"n":%d,"power":%.12g,"kappaSizeN":%.10g,"simKnown":%.6g,"simKnownTrials":%d,"simEstimated":%.6g,"simEstimatedTrials":%d}',
    c[[1]], c[[2]], paste(p, collapse = ","), R, s, nEx, n, pow2(s, n, 0.05), ks, rk / B, B, re / Be, Be)) }
# Size of the LR test (chances as planned): data at kappa0, 20,000 trials; includes sparse cells (84 patterns, n 30).
sc <- list(list(0.4, c(0.2, 0.3, 0.5), 3, 60), list(0.2, c(0.25, 0.25, 0.25, 0.25), 6, 30), list(0.6, c(0.1, 0.2, 0.3, 0.4), 5, 40))
for (c in sc) { p <- c[[2]]; R <- c[[3]]; m <- model(p, R); P0 <- Pk(m, c[[1]]); B <- 20000; rk <- 0
  for (i in 1:B) { cnt <- rmultinom(1, c[[4]], P0)[, 1]; rk <- rk + (lrKnown(cnt, m, p, R, c[[1]])$stat > qchisq(0.95, 1)) }
  out <- c(out, sprintf('{"kind":"size","kappa0":%s,"props":[%s],"raters":%d,"n":%d,"alpha":0.05,"simKnown":%.6g,"simKnownTrials":%d}', c[[1]], paste(p, collapse = ","), R, c[[4]], rk / B, B)) }
# CI approach (Donner and Rotondi 2010; Rotondi and Donner 2012): n = ceiling(crit / S), S with its denominator at the limit;
# crit = chi2_1 quantile at 1 - 2 alpha (one limit) or 1 - alpha (both limits; the larger n). kappaSize CI* for every shape it covers.
cc <- list(list(0.6, 0.4, NA, c(0.2, 0.3, 0.5), 2), list(0.6, 0.4, NA, c(0.3, 0.7), 3), list(0.5, 0.3, 0.7, c(0.3, 0.7), 4),
           list(0.7, 0.5, 0.85, c(0.1, 0.2, 0.3, 0.4), 2), list(0.8, 0.6, 0.9, c(0.2, 0.2, 0.2, 0.2, 0.2), 2), list(0.4, 0.2, NA, c(0.15, 0.85), 6),
           list(0.6, 0.4, NA, c(0.2, 0.3, 0.5), 3), list(0.6, 0.4, 0.8, c(0.2, 0.3, 0.5), 4), list(0.5, 0.35, 0.65, c(0.25, 0.25, 0.25, 0.25), 3))
for (c in cc) { p <- c[[4]]; R <- c[[5]]; m <- model(p, R); al <- 0.05; two <- !is.na(c[[3]])
  crit <- qchisq(if (two) 1 - al else 1 - 2 * al, 1)
  nL <- crit / S(m, c[[2]], c[[1]]); nU <- if (two) crit / S(m, c[[3]], c[[1]]) else 0; nEx <- max(nL, nU); n <- ceiling(nEx - 1e-9)
  f <- switch(as.character(length(p)), "2" = function(...) CIBinary(..., props = p[1], raters = R, alpha = al), "3" = function(...) CI3Cats(..., props = p, raters = R, alpha = al),
              "4" = function(...) CI4Cats(..., props = p, raters = R, alpha = al), "5" = function(...) CI5Cats(..., props = p, raters = R, alpha = al))
  ks <- suppressWarnings(f(kappa0 = c[[1]], kappaL = c[[2]], kappaU = c[[3]]))$n
  sim <- '"simMedianLower":null'
  if (length(p) > 2 && R > 2) {   # median limits of the profile-likelihood interval (chances known) on 4000 data sets of n subjects at kappa0
    P0 <- Pk(m, c[[1]]); lo <- hi <- numeric(4000)
    for (i in 1:4000) { cnt <- rmultinom(1, n, P0)[, 1]; L <- lrKnown(cnt, m, p, R, c[[1]]); g <- function(k) 2 * (L$f(k) - L$fmin) - crit
      lo[i] <- if (g(klo(p, R)) < 0) klo(p, R) else uniroot(g, c(klo(p, R), L$khat), tol = 1e-10)$root
      hi[i] <- if (g(1 - 1e-9) < 0) 1 else uniroot(g, c(L$khat, 1 - 1e-9), tol = 1e-10)$root }
    sim <- sprintf('"simMedianLower":%.6g,"simMedianUpper":%.6g,"simTrials":4000', median(lo), median(hi)) }
  out <- c(out, sprintf('{"kind":"ci","kappa0":%s,"kappaL":%s,"kappaU":%s,"props":[%s],"raters":%d,"nExact":%.10g,"n":%d,"kappaSizeN":%d,%s}',
    c[[1]], c[[2]], if (two) c[[3]] else "null", paste(p, collapse = ","), R, nEx, n, ks, sim)) }
cat("[\n", paste(out, collapse = ",\n"), "\n]\n", sep = "")
