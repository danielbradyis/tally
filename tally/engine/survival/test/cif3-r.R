# Reference values for cif.mjs `crr` (worker claude/tally-engine-cif-3): the prediction se on tied times against a
# numerical infinitesimal jackknife, and a designed case pinning the censoring-group variance decision
# (pipeline/tally-v1/QUESTIONS.md, 19 November, crr cengroup variance).
# Run: Rscript cif3-r.R  (from this folder; writes cif3-r.json). R cmprsk (GPL) and survival (LGPL) are run as
# references only; their numbers are stored, none of their code is copied. crr with gtol 1e-12.
suppressMessages({ library(cmprsk); library(survival); library(jsonlite) })
set.seed(20261121)
fmt <- function(x) signif(x, 15)
G <- function(...) crr(..., gtol = 1e-12, maxiter = 100)
out <- function(f) list(coef = fmt(unname(f$coef)), var = fmt(c(f$var)), loglik = fmt(f$loglik), loglik_null = fmt(f$loglik.null), names = names(f$coef), converged = f$converged)

# fgW and ijcase as in cif2-r.R (written for these checks), plus the sandwich variance without the term for
# estimating G: coxph's robust variance (cluster = row) on the weighted counting-process rebuild, weights fixed.
fgW <- function(t, s, x, w, z0, g = rep(1, length(t))) {
  ut <- sort(unique(t)); m <- length(ut); k <- match(t, ut); lv <- unique(g); Gm <- matrix(0, length(lv), m)
  for (j in seq_along(lv)) { wg <- w * (g == lv[j]) # per censoring group; 0 after the group's last time, as crr
    nr <- rev(cumsum(rev(tapply(wg, factor(k, 1:m), sum, default = 0)))); nc <- tapply(wg * (s == 0), factor(k, 1:m), sum, default = 0)
    Gm[j, ] <- ifelse(nr > 0, c(1, cumprod(1 - ifelse(nr > 0, nc / nr, 0)))[1:m], 0) }
  gi <- match(g, lv)
  et <- which(tapply(s == 1, factor(k, 1:m), any, default = FALSE))
  rows <- list()
  for (i in seq_along(t)) {
    if (s[i] != 2) { rows[[length(rows) + 1]] <- c(0, t[i], s[i] == 1, w[i], x[i], i); next }
    rows[[length(rows) + 1]] <- c(0, t[i], 0, w[i], x[i], i); prev <- t[i]
    for (e in et[et > k[i]]) { ww <- w[i] * Gm[gi[i], e] / Gm[gi[i], k[i]]
      if (ww > 0) rows[[length(rows) + 1]] <- c(prev, ut[e], 0, ww, x[i], i); prev <- ut[e] }
  }
  D <- as.data.frame(do.call(rbind, rows)); names(D) <- c("a", "b", "d", "w", "x", "id")
  f <- coxph(Surv(a, b, d) ~ x, weights = w, data = D, ties = "breslow", cluster = id)
  sf <- survfit(f, newdata = data.frame(x = z0), se.fit = FALSE)
  list(coef = unname(coef(f)), robust = unname(f$var[1, 1]), time = sf$time[sf$n.event > 0], cumhaz = sf$cumhaz[sf$n.event > 0]) }
ijcase <- function(t, s, x, z0, g = rep(1, length(t)), fitter = G) {
  n <- length(t); h0 <- fgW(t, s, x, rep(1, n), z0, g); eps <- 1e-6
  W <- sapply(1:n, function(i) { w1 <- rep(1, n); w1[i] <- 1 + eps; w2 <- rep(1, n); w2[i] <- 1 - eps
    a <- fgW(t, s, x, w1, z0, g); b <- fgW(t, s, x, w2, z0, g); c(a$coef - b$coef, a$cumhaz - b$cumhaz) / (2 * eps) })
  f <- fitter(t, s, cbind(x = x), cengroup = g, failcode = 1)
  list(data = list(time = t, status = s, x = x, cg = g), z0 = z0, coef_fg = fmt(h0$coef), crr = out(f), var_ij = fmt(sum(W[1, ]^2)), var_noG = fmt(h0$robust),
    time = fmt(h0$time), cumhaz = fmt(h0$cumhaz), se_cumhaz = fmt(sqrt(rowSums(W[-1, ]^2)))) }
cases <- list()

# 1: tied times, n 300 (rounded to 0.5: ties among events of both causes and censoring), one censoring group.
n <- 300; x <- round(rnorm(n), 4); t1 <- rexp(n, 0.2 * exp(0.6 * x)); t2 <- rexp(n, 0.15); cc <- rexp(n, 0.12)
tt <- ceiling(pmin(t1, t2, cc) * 2) / 2; st <- ifelse(cc < pmin(t1, t2), 0, ifelse(t1 < t2, 1, 2))
cases$tied <- ijcase(tt, st, x, 0.4)

# 2: two censoring groups that are identical copies of one data set. Each group's G equals the pooled G, so the
# all-events variance (the engine's) must equal crr's one-group variance on the same rows; crr's cengroup
# variance, whose G term per group uses only that group's events, keeps about half the G term.
n <- 40; x <- round(rnorm(n), 2); t1 <- rexp(n, 0.3 * exp(0.6 * x)); t2 <- rexp(n, 0.3); cc <- rexp(n, 0.4)
t <- round(pmin(t1, t2, cc), 3); s <- ifelse(cc < pmin(t1, t2), 0, ifelse(t1 < t2, 1, 2))
# gtol 1e-9 here: at 1e-12 crr stops at maxiter with the gradient at rounding level (converged FALSE)
G9 <- function(...) crr(..., gtol = 1e-9, maxiter = 100)
cases$copies <- ijcase(c(t, t), c(s, s), c(x, x), 0.5, rep(c("copy 1", "copy 2"), each = n), fitter = G9)
cases$copies$crr_onegroup <- out(G9(c(t, t), c(s, s), cbind(x = c(x, x)), failcode = 1))
cases$copies$crr_single <- out(G9(t, s, cbind(x = x), failcode = 1))

writeLines(toJSON(list(made_by = paste("R", getRversion(), "cmprsk", packageVersion("cmprsk"), "survival", packageVersion("survival")),
  cases = cases), digits = NA, auto_unbox = TRUE), "cif3-r.json")
