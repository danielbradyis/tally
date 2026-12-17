# Reference numbers for emmeans 'cells' and 'outer' weights, the general crossover with missing
# periods (crossover.mjs), TOST on one-sample, paired and model data (tost-lm.mjs) and the
# Type III intercept row (numbers only; no code taken).
# Run from this folder: Rscript lm3-refs.R -> lm3-refs.json
# Needs: emmeans, car, jsonlite (R 4.3.3, Ubuntu archive packages r-cran-emmeans r-cran-car).
suppressPackageStartupMessages({ library(emmeans); library(car); library(jsonlite) })
emm_options(rg.limit = 1e6)
set.seed(20261120)
r3 <- function(v) round(v, 3)
num <- function(v) unname(as.numeric(v))
tab <- function(e) { s <- summary(e); list(est = num(s$emmean), se = num(s$SE), df = num(s$df)) }
ctab <- function(cc) { s <- summary(cc, infer = c(TRUE, TRUE)); list(est = num(s$estimate), se = num(s$SE), df = num(s$df), t = num(s$t.ratio), p = num(s$p.value)) }
out <- list(); data <- list()

# 1. weights 'cells' and 'outer' (and proportional, equal for comparison)
n <- 60
A <- sample(c("a1", "a2", "a3"), n, TRUE, c(0.5, 0.3, 0.2))
B <- sample(c("b1", "b2", "b3"), n, TRUE, c(0.2, 0.3, 0.5))
C <- sample(c("c1", "c2"), n, TRUE, c(0.65, 0.35))
x <- r3(rnorm(n, 3, 1))
w <- r3(runif(n, 0.5, 2))
y <- r3(10 + (A == "a2") * 2 - (A == "a3") + (B == "b3") * 1.5 + (C == "c2") * 0.7 + 0.5 * x + 1.2 * (A == "a2") * (B == "b2") + rnorm(n))
d1 <- data.frame(y, A, B, C, x, w)
data$w <- list(y = y, A = A, B = B, C = C, x = x, w = w)
m1 <- lm(y ~ A * B + C + x, d1)
for (wt in c("equal", "proportional", "outer", "cells")) {
  out[[paste0("w.A.", wt)]] <- tab(emmeans(m1, ~ A, weights = wt))
  out[[paste0("w.B.", wt)]] <- tab(emmeans(m1, ~ B, weights = wt))
  out[[paste0("w.AC.", wt)]] <- tab(emmeans(m1, ~ A * C, weights = wt))
  out[[paste0("w.1.", wt)]] <- tab(emmeans(m1, ~ 1, weights = wt))
}
out$w.A.cells.pairs <- ctab(pairs(emmeans(m1, ~ A, weights = "cells"), adjust = "holm"))
out$w.B.outer.byC <- tab(emmeans(m1, ~ B | C, weights = "outer"))
out$w.A.cells.at <- tab(emmeans(m1, ~ A, weights = "cells", at = list(B = c("b1", "b3"))))
out$w.A.outer.at <- tab(emmeans(m1, ~ A, weights = "outer", at = list(B = c("b2", "b3"))))
m1w <- lm(y ~ A * B + C + x, d1, weights = w)
for (wt in c("outer", "cells")) out[[paste0("ww.A.", wt)]] <- tab(emmeans(m1w, ~ A, weights = wt))
# an empty cell: equal weights give a non-estimable mean, cells weights do not
keep <- !(d1$A == "a3" & d1$B == "b1")
m1e <- lm(y ~ A * B + C, d1[keep, ])
data$keepEmpty <- keep
for (wt in c("equal", "cells", "outer")) {
  s <- summary(emmeans(m1e, ~ A, weights = wt))
  out[[paste0("we.A.", wt)]] <- list(est = num(s$emmean), se = num(s$SE))
}

# 2. crossover: Williams design, 3 treatments, 3 periods, 6 sequences, 18 subjects, 7 values missing
seqs <- c("ABC", "BCA", "CAB", "ACB", "BAC", "CBA")
rows <- list()
for (s in 1:18) {
  sq <- seqs[(s - 1) %% 6 + 1]
  for (p in 1:3) rows[[length(rows) + 1]] <- data.frame(subject = sprintf("s%02d", s), sequence = sq, period = p, treatment = substr(sq, p, p))
}
cx <- do.call(rbind, rows)
cx$prev <- ave(cx$treatment, cx$subject, FUN = function(t) c("none", head(t, -1)))
subjEff <- rnorm(18, 0, 0.4)
cx$y <- r3(exp(3 + subjEff[as.integer(substr(cx$subject, 2, 3))] + 0.05 * (cx$period - 1) +
  c(A = 0, B = 0.12, C = -0.08)[cx$treatment] + c(none = 0, A = 0, B = 0.05, C = 0.02)[cx$prev] + rnorm(nrow(cx), 0, 0.15)))
drop <- c(3, 9, 14, 15, 26, 40, 52) # s01 p3, s03 p3, s05 p2 and p3 (one value left), s09 p2, s14 p1, s18 p1
cx <- cx[-drop, ]
data$cx <- list(subject = cx$subject, sequence = cx$sequence, period = cx$period, treatment = cx$treatment, y = cx$y)
cx$ly <- log(cx$y)
cx$subject <- factor(cx$subject); cx$period <- factor(cx$period); cx$treatment <- factor(cx$treatment)
cx$carryB <- as.numeric(cx$prev == "B"); cx$carryC <- as.numeric(cx$prev == "C")
mc0 <- lm(ly ~ subject + period + treatment, cx)
mc1 <- lm(ly ~ subject + period + treatment + carryB + carryC, cx)
for (nm in c("c0", "c1")) {
  m <- if (nm == "c0") mc0 else mc1
  out[[paste0(nm, ".trt")]] <- ctab(contrast(emmeans(m, ~ treatment), "trt.vs.ctrl", adjust = "none"))
  out[[paste0(nm, ".pairs")]] <- ctab(pairs(emmeans(m, ~ treatment), adjust = "tukey"))
  out[[paste0(nm, ".sigma")]] <- summary(m)$sigma
  out[[paste0(nm, ".df")]] <- m$df.residual
  ms <- update(m, contrasts = list(subject = "contr.sum", period = "contr.sum", treatment = "contr.sum"))
  a <- Anova(ms, type = 3)
  out[[paste0(nm, ".anova3")]] <- list(term = rownames(a), ss = num(a$`Sum Sq`), df = num(a$Df), F = num(a$`F value`), p = num(a$`Pr(>F)`))
}
cs <- summary(mc1)$coefficients
out$c1.carry <- list(est = num(cs[c("carryB", "carryC"), 1]), se = num(cs[c("carryB", "carryC"), 2]), p = num(cs[c("carryB", "carryC"), 4]))
cmp <- anova(mc0, mc1)
out$c1.carryF <- list(F = cmp$F[2], df = cmp$Df[2], p = cmp$`Pr(>F)`[2])
# raw scale, no carry
mr <- lm(y ~ subject + period + treatment, cx)
out$cr.trt <- ctab(contrast(emmeans(mr, ~ treatment), "trt.vs.ctrl", adjust = "none"))
# 2 x 2 with missing periods: subjects with one value stay in the fit
c2 <- data.frame(subject = rep(sprintf("u%02d", 1:12), each = 2), period = rep(1:2, 12))
c2$sequence <- ifelse(as.integer(substr(c2$subject, 2, 3)) %% 2 == 1, "TR", "RT")
c2$treatment <- ifelse((c2$sequence == "TR") == (c2$period == 1), "T", "R")
c2$y <- r3(exp(4 + rep(rnorm(12, 0, 0.3), each = 2) + 0.04 * (c2$period - 1) + 0.1 * (c2$treatment == "T") + rnorm(24, 0, 0.12)))
c2 <- c2[-c(4, 11, 17), ]
data$c2 <- as.list(c2)
c2$ly <- log(c2$y); c2$subject <- factor(c2$subject); c2$period <- factor(c2$period); c2$treatment <- factor(c2$treatment, c("R", "T"))
m2 <- lm(ly ~ subject + period + treatment, c2)
co <- summary(m2)$coefficients["treatmentT", ]
ci <- confint(m2, "treatmentT", level = 0.90)
out$x2 <- list(est = co[[1]], se = co[[2]], p = co[[4]], df = m2$df.residual, lower = ci[1], upper = ci[2], sigma = summary(m2)$sigma)

# 3. TOST
xo <- r3(rnorm(14, 0.3, 1)); yo <- r3(xo + rnorm(14, 0.1, 0.4))
data$tost <- list(x = xo, y = yo)
one <- function(v, lo, hi, ...) {
  a <- t.test(v, mu = lo, alternative = "greater", ...); b <- t.test(v, mu = hi, alternative = "less", ...)
  c90 <- t.test(v, conf.level = 0.90, ...)$conf.int; c95 <- t.test(v, conf.level = 0.95, ...)$conf.int
  list(est = num(a$estimate), se = num(a$stderr), df = num(a$parameter), tLower = num(a$statistic), tUpper = num(b$statistic),
    pLower = a$p.value, pUpper = b$p.value, ci90 = num(c90), ci95 = num(c95))
}
out$tost.one <- one(xo, -0.5, 1)
out$tost.paired <- one(xo - yo, -0.6, 0.4)
pt0 <- t.test(xo, yo, paired = TRUE, mu = -0.6, alternative = "greater")
out$tost.paired.check <- list(t = num(pt0$statistic), p = pt0$p.value)
# model level: a contrast from the factorial fit, symmetric margin (emmeans' equivalence test) and an asymmetric one
cc <- contrast(emmeans(m1, ~ A), list(a2.a1 = c(-1, 1, 0)))
sc <- summary(cc)
eq <- summary(test(cc, delta = 1.5, side = "equivalence"))
out$tost.model <- list(est = num(sc$estimate), se = num(sc$SE), df = num(sc$df), tEq = num(eq$t.ratio), pEq = num(eq$p.value),
  pLowerAsym = pt((sc$estimate - (-1)) / sc$SE, sc$df, lower.tail = FALSE), pUpperAsym = pt((sc$estimate - 2.5) / sc$SE, sc$df))

# 4. Type III intercept row (car), with and without case weights
for (nm in c("i0", "iw")) {
  m <- lm(y ~ A * B + C + x, d1, contrasts = list(A = "contr.sum", B = "contr.sum", C = "contr.sum"), weights = if (nm == "iw") w else NULL)
  a <- Anova(m, type = 3)
  out[[paste0(nm, ".anova3")]] <- list(term = rownames(a), ss = num(a$`Sum Sq`), df = num(a$Df), F = num(a$`F value`), p = num(a$`Pr(>F)`))
}
writeLines(toJSON(list(versions = list(R = R.version.string, emmeans = as.character(packageVersion("emmeans")), car = as.character(packageVersion("car"))),
  data = data, cases = out), digits = NA, auto_unbox = TRUE, na = "null"), "lm3-refs.json")
