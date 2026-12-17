# Reference numbers for results/mixed.mjs (growth, holders). Run from tally/engine/results/test:
#   Rscript make_refs_mixed.R   -> refs-mixed.json
# R 4.3.3, lme4 1.1-35.1, lmerTest 3.1-3, pbkrtest 0.5.2, emmeans 1.10.0 (Ubuntu apt). Invented data (seeded).
suppressMessages({ library(lme4); library(pbkrtest); library(emmeans); library(jsonlite) })
emm_options(lmer.df = "kenward-roger")
# lme4 default tolerances stop short on the slope model (REML criterion 3e-8 above its minimum): tight bobyqa for every fit.
lctl <- lmerControl(optimizer = "bobyqa", optCtrl = list(rhobeg = 0.2, rhoend = 1e-12, maxfun = 1e5))
crit <- function(par, X, Zs, y, reml) { # dense REML/ML criterion, independent of lme4 (as mixed/test/make-r-refs.R)
  n <- length(y); V <- diag(par[length(par)], n); for (k in seq_along(Zs)) V <- V + par[k] * tcrossprod(Zs[[k]])
  Vi <- solve(V); XVX <- t(X) %*% Vi %*% X; b <- solve(XVX, t(X) %*% Vi %*% y); r <- y - X %*% b
  as.numeric(determinant(V)$modulus + (if (reml) determinant(XVX)$modulus else 0) + t(r) %*% Vi %*% r + (n - if (reml) ncol(X) else 0) * log(2 * pi))
}
prof <- function(X, Zs, y, reml, which, hat, level = 0.95) {
  cut <- qchisq(level, 1); np <- length(hat); free <- setdiff(seq_len(np), which)
  best <- crit(hat, X, Zs, y, reml)
  rise <- function(v) { f <- function(q) { p <- numeric(np); p[which] <- v; p[free] <- q; tryCatch(crit(p, X, Zs, y, reml), error = function(e) 1e12) }
    o <- nlminb(pmax(hat[free], 1e-3), f, lower = c(rep(0, length(free) - (which != np)), if (which != np) 1e-10), control = list(rel.tol = 1e-15, x.tol = 1e-12, iter.max = 2000, eval.max = 5000))
    min(o$objective, best + 1e12) - best - cut }
  lo <- if (hat[which] < 1e-10 || rise(1e-12) <= 0) 0 else uniroot(rise, c(1e-12, hat[which]), tol = 1e-12)$root
  up <- max(hat[which], 1e-3); while (rise(up) <= 0) up <- up * 1.5
  list(lower = lo, upper = uniroot(rise, c(max(hat[which], 1e-12), up), tol = 1e-12)$root)
}
growthRefs <- function(d, ctl, slope = FALSE, cov = FALSE, log = FALSE, sat = FALSE) {
  d <- d[!is.na(d$y), ]
  d$yy <- if (log) base::log(d$y) else d$y
  d$g <- relevel(factor(d$g), ref = ctl); d$t <- factor(d$t, levels = sort(unique(d$t))); d$tn <- as.numeric(as.character(d$t))
  f <- paste("yy ~ g * t", if (cov) "+ start" else "", if (slope) "+ (1 + tn | s)" else "+ (1 | s)")
  m <- lmer(as.formula(f), data = d, REML = TRUE, control = lctl)
  b <- names(fixef(m)); ii <- grep(":", b); L <- matrix(0, length(ii), length(b)); for (k in seq_along(ii)) L[k, ii[k]] <- 1
  k <- KRmodcomp(m, L)$test["Ftest", ]
  em <- emmeans(m, ~ g | t); es <- as.data.frame(summary(em, infer = TRUE))
  ct <- as.data.frame(summary(contrast(em, "trt.vs.ctrl", ref = 1, adjust = "none"), infer = TRUE))
  ct$pHolm <- p.adjust(ct$p.value, "holm")
  vc <- as.data.frame(VarCorr(m))
  sw <- shapiro.test(resid(m))
  out <- list(fixef = unname(fixef(m)), names = b, sigma2 = sigma(m)^2, vc = setNames(as.list(vc$vcov), paste(vc$var1, vc$var2, sep = ".")),
    singular = isSingular(m), interaction = list(F = k$stat, ndf = k$ndf, ddf = k$ddf, p = k$p.value, scale = k$F.scaling),
    emm = list(g = as.character(es$g), t = as.character(es$t), est = es$emmean, se = es$SE, df = es$df, lo = es$lower.CL, hi = es$upper.CL),
    con = list(contrast = as.character(ct$contrast), t = as.character(ct$t), est = ct$estimate, se = ct$SE, df = ct$df, lo = ct$lower.CL, hi = ct$upper.CL, p = ct$p.value, pHolm = ct$pHolm),
    sw = list(W = unname(sw$statistic), p = sw$p.value), logLik = as.numeric(logLik(m)))
  if (sat) { # the Satterthwaite route (asked for by name): emmeans with lmer.df = "satterthwaite"
    cs <- as.data.frame(summary(contrast(emmeans(m, ~ g | t, lmer.df = "satterthwaite"), "trt.vs.ctrl", ref = 1, adjust = "none"), infer = TRUE))
    out$sat <- list(t = as.character(cs$t), est = cs$estimate, se = cs$SE, df = cs$df, p = cs$p.value) }
  if (!slope) {
    X <- getME(m, "X"); Z <- as.matrix(getME(m, "Z")); hat <- c(vc$vcov[1], sigma(m)^2)
    out$profile <- list(subject = prof(X, list(Z), d$yy, TRUE, 1, hat), residual = prof(X, list(Z), d$yy, TRUE, 2, hat))
  }
  out
}
holderRefs <- function(d, ctl, log = FALSE, pairs = "trt.vs.ctrl") {
  d$yy <- if (log) base::log(d$y) else d$y; d$g <- relevel(factor(d$g), ref = ctl)
  m <- lmer(yy ~ g + (1 | h), data = d, REML = TRUE, control = lctl)
  b <- names(fixef(m)); L <- matrix(0, length(b) - 1, length(b)); for (k in 2:length(b)) L[k - 1, k] <- 1
  k <- KRmodcomp(m, L)$test["Ftest", ]
  em <- emmeans(m, ~ g); es <- as.data.frame(summary(em, infer = TRUE))
  ct <- as.data.frame(summary(contrast(em, pairs, ref = 1, adjust = "none"), infer = TRUE)); ct$pHolm <- p.adjust(ct$p.value, "holm")
  vc <- as.data.frame(VarCorr(m)); sw <- shapiro.test(resid(m))
  X <- getME(m, "X"); Z <- as.matrix(getME(m, "Z")); hat <- c(vc$vcov[1], sigma(m)^2)
  list(fixef = unname(fixef(m)), sigma2 = sigma(m)^2, varHolder = vc$vcov[1], singular = isSingular(m),
    F = list(F = k$stat, ndf = k$ndf, ddf = k$ddf, p = k$p.value),
    emm = list(g = as.character(es$g), est = es$emmean, se = es$SE, df = es$df, lo = es$lower.CL, hi = es$upper.CL),
    con = list(contrast = as.character(ct$contrast), est = ct$estimate, se = ct$SE, df = ct$df, lo = ct$lower.CL, hi = ct$upper.CL, p = ct$p.value, pHolm = ct$pHolm),
    sw = list(W = unname(sw$statistic), p = sw$p.value),
    profile = list(holder = prof(X, list(Z), d$yy, TRUE, 1, hat), residual = prof(X, list(Z), d$yy, TRUE, 2, hat)))
}
# A: two groups, four times, start value, five readings lost (rows kept with y = NA)
set.seed(11); ns <- 16; tt <- 0:3
A <- expand.grid(t = tt, sub = 1:ns); A$s <- paste0("m", A$sub); A$g <- ifelse(A$sub > 8, "fed", "chow")
u <- rnorm(ns, 0, 1.2); st <- rnorm(ns, 20, 2); A$start <- st[A$sub]
A$y <- 20 + 0.4 * (A$start - 20) + u[A$sub] + 1.5 * A$t + ifelse(A$g == "fed", 0.8 * A$t, 0) + rnorm(nrow(A), 0, 1)
A$y[c(4, 15, 22, 40, 63)] <- NA
# B: three groups, control 'b' (not first in sorted order), random slopes
set.seed(5); B <- expand.grid(t = c(0, 2, 4, 7), sub = 1:18); B$s <- paste0("p", B$sub); B$g <- c("a", "b", "c")[(B$sub - 1) %/% 6 + 1]
ui <- rnorm(18, 0, 1.5); us <- rnorm(18, 0, 0.35)
B$y <- 50 + ui[B$sub] + (2 + us[B$sub]) * B$t + ifelse(B$g == "a", 0.6 * B$t, ifelse(B$g == "c", -0.3 * B$t, 0)) + rnorm(nrow(B), 0, 1.3)
# C: no subject effect at all (seed chosen so the REML subject variance is zero)
for (seed in 1:200) { set.seed(seed); C <- expand.grid(t = 1:3, sub = 1:10); C$s <- paste0("q", C$sub); C$g <- ifelse(C$sub > 5, "y", "x")
  C$y <- 5 + 0.5 * C$t + rnorm(nrow(C)); if (isSingular(lmer(y ~ g * factor(t) + (1 | s), data = C))) break }
# D: two groups of holders (vials), 2 to 5 flies each; E: three groups, control 'veh'
set.seed(21); nh <- 12; sz <- sample(2:5, nh, TRUE); D <- data.frame(h = rep(paste0("v", 1:nh), sz)); D$hi <- as.integer(sub("v", "", D$h))
D$g <- ifelse(D$hi > 6, "drug", "ctrl"); D$y <- exp(1.2 + ifelse(D$g == "drug", 0.25, 0) + rnorm(nh, 0, 0.15)[D$hi] + rnorm(nrow(D), 0, 0.2))
set.seed(8); nh <- 15; sz <- sample(3:6, nh, TRUE); E <- data.frame(h = rep(paste0("c", 1:nh), sz)); E$hi <- as.integer(sub("c", "", E$h))
E$g <- c("hi", "lo", "veh")[(E$hi - 1) %/% 5 + 1]; E$y <- 10 + ifelse(E$g == "hi", 2, ifelse(E$g == "lo", 0.7, 0)) + rnorm(nh, 0, 1)[E$hi] + rnorm(nrow(E), 0, 1.5)
col <- function(d, keep) lapply(d[keep], function(v) if (is.factor(v)) as.character(v) else v)
out <- list(
  A = list(data = col(A, c("y", "g", "t", "s", "start")), ref = growthRefs(A, "chow", cov = TRUE), refPlain = growthRefs(A, "chow", sat = TRUE), refLog = growthRefs(A, "chow", log = TRUE)),
  B = list(data = col(B, c("y", "g", "t", "s")), ref = growthRefs(B, "b", slope = TRUE), seed = 5),
  C = list(data = col(C, c("y", "g", "t", "s")), ref = growthRefs(C, "x"), seed = seed),
  D = list(data = col(D, c("y", "g", "h")), ref = holderRefs(D, "ctrl"), refLog = holderRefs(D, "ctrl", log = TRUE)),
  E = list(data = col(E, c("y", "g", "h")), ref = holderRefs(E, "veh"), refAll = holderRefs(E, "hi", pairs = "pairwise")))
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, na = "null"), "refs-mixed.json")
