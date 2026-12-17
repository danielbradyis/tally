# Reference numbers for power.test.mjs from R packages (GPL: numbers only, no code read or copied).
# R 4.6.2, pwr 1.3.0, powerSurvEpi 0.1.5, mvtnorm 1.2-4. Run: Rscript make_r_reference.R > r_reference.tsv
suppressMessages({ library(pwr); library(powerSurvEpi); library(mvtnorm) })
out <- function(id, value) cat(id, format(value, digits = 15), sep = "\t", fill = TRUE)
# t tests (pwr)
out("t.two.power", pwr.t.test(n = 20, d = 0.8)$power)
out("t.two.n", pwr.t.test(d = 0.5, power = 0.8)$n)
out("t.two.n.onesided", pwr.t.test(d = 0.3, power = 0.9, alternative = "greater")$n)
out("t.two.unequal.power", pwr.t2n.test(n1 = 15, n2 = 40, d = 0.7)$power)
out("t.one.power", pwr.t.test(n = 12, d = 0.9, type = "one.sample")$power)
out("t.one.n", pwr.t.test(d = 0.4, power = 0.95, sig.level = 0.01, type = "one.sample")$n)
out("t.paired.n", pwr.t.test(d = 0.6, power = 0.9, type = "paired")$n)
out("t.paired.power.onesided", pwr.t.test(n = 25, d = 0.45, type = "paired", alternative = "greater")$power)
# Welch by simulation (2,000,000 trials): difference 0.5 SD1, SD2 = 2 SD1, n 30 and 60
set.seed(20261118); R <- 2e6; n1 <- 30; n2 <- 60
m1 <- rnorm(R, 0.5, 1 / sqrt(n1)); m2 <- rnorm(R, 0, 2 / sqrt(n2))
v1 <- rchisq(R, n1 - 1) / (n1 - 1) / n1; v2 <- 4 * rchisq(R, n2 - 1) / (n2 - 1) / n2
tt <- (m1 - m2) / sqrt(v1 + v2); df <- (v1 + v2)^2 / (v1^2 / (n1 - 1) + v2^2 / (n2 - 1))
out("t.welch.sim", mean(abs(tt) > qt(0.975, df)))
welch <- function(d, n1, n2, r, R = 2e6) {  # difference d SD1, SD2 = r SD1
  m1 <- rnorm(R, d, 1 / sqrt(n1)); m2 <- rnorm(R, 0, r / sqrt(n2))
  v1 <- rchisq(R, n1 - 1) / (n1 - 1) / n1; v2 <- r^2 * rchisq(R, n2 - 1) / (n2 - 1) / n2
  tt <- (m1 - m2) / sqrt(v1 + v2); df <- (v1 + v2)^2 / (v1^2 / (n1 - 1) + v2^2 / (n2 - 1))
  mean(abs(tt) > qt(0.975, df))
}
out("t.welch.sim.small1", welch(1, 6, 6, 3))
out("t.welch.sim.small2", welch(1.2, 5, 15, 3))
out("t.welch.sim.small3", welch(0.8, 20, 8, 0.5))
out("t.two.large", pwr.t.test(n = 40000, d = 0.02)$power)
# one-way ANOVA (pwr), general F (pwr.f2.test: lambda = f2 (u + v + 1))
out("anova.power", pwr.anova.test(k = 3, n = 15, f = 0.4)$power)
out("anova.n", pwr.anova.test(k = 5, f = 0.3, power = 0.9, sig.level = 0.01)$n)
out("f.power", pwr.f2.test(u = 3, v = 40, f2 = 0.2)$power)
# two-by-two interaction with unequal cells: noncentrality from lm on the cell means, power from pf
ns <- c(8, 12, 10, 15); mu <- c(0, 0.3, 0.2, 1.4); a <- rep(c("a", "a", "b", "b"), ns); b <- rep(c("x", "y", "x", "y"), ns)
y <- rep(mu, ns); fit <- anova(lm(y ~ a * b)); lam <- fit[3, 2] / 1.1^2; df2 <- sum(ns) - 4
out("interaction.lambda", lam)
out("interaction.power", pf(qf(0.95, 1, df2), 1, df2, ncp = lam, lower.tail = FALSE))
# two proportions (stats::power.prop.test, both tails) and the exact power of the z test by enumeration
out("prop.power", power.prop.test(n = 50, p1 = 0.5, p2 = 0.75, strict = TRUE)$power)
out("prop.n", power.prop.test(p1 = 0.2, p2 = 0.35, power = 0.9, strict = TRUE)$n)
n1 <- 40; n2 <- 80; p1 <- 0.3; p2 <- 0.55; g <- expand.grid(x = 0:n1, y = 0:n2)
pb <- (g$x + g$y) / (n1 + n2); zz <- (g$x / n1 - g$y / n2) / sqrt(pb * (1 - pb) * (1 / n1 + 1 / n2))
out("prop.unequal.exact", sum(dbinom(g$x, n1, p1) * dbinom(g$y, n2, p2) * (!is.nan(zz) & abs(zz) > qnorm(0.975))))
# correlation (pwr)
out("cor.power", pwr.r.test(n = 50, r = 0.3)$power)
out("cor.n", pwr.r.test(r = 0.5, power = 0.9)$n)
out("cor.power.onesided", pwr.r.test(n = 30, r = 0.4, alternative = "greater")$power)
# survival (powerSurvEpi): Freedman n per group and power; Schoenfeld total n. Controls 50% dead, treated 70%.
pC <- 0.5; pE <- 0.7; hr <- log(1 - pE) / log(1 - pC)
s1 <- ssizeCT.default(power = 0.8, k = 1, pE = pE, pC = pC, RR = hr, alpha = 0.05)
out("surv.freedman.k1.nE", s1[1]); out("surv.freedman.k1.nC", s1[2])
s2 <- ssizeCT.default(power = 0.9, k = 2, pE = pE, pC = pC, RR = hr, alpha = 0.05)
out("surv.freedman.k2.nE", s2[1]); out("surv.freedman.k2.nC", s2[2])
out("surv.freedman.power", powerCT.default(nE = 60, nC = 45, pE = pE, pC = pC, RR = hr, alpha = 0.05))
out("surv.schoenfeld.k1.n", ssizeEpi.default(power = 0.8, theta = hr, p = 0.5, psi = (pC + pE) / 2, rho2 = 0, alpha = 0.05))
out("surv.schoenfeld.k2.n", ssizeEpi.default(power = 0.9, theta = hr, p = 2 / 3, psi = (pC + 2 * pE) / 3, rho2 = 0, alpha = 0.05))
out("surv.schoenfeld.power", powerEpi.default(n = 150, theta = hr, p = 0.6, psi = 0.4 * pC + 0.6 * pE, rho2 = 0, alpha = 0.05))
# "each of the controls": noncentral multivariate t (mvtnorm::pmvt, Kshirsagar), all k statistics beyond the critical value
iut <- function(d, nL, nC, alpha = 0.05) {
  k <- length(nC); df <- nL + sum(nC) - k - 1; l <- sqrt(nC / (nL + nC)); corr <- outer(l, l); diag(corr) <- 1
  delta <- d / sqrt(1 / nL + 1 / nC); cr <- qt(1 - alpha / 2, df); alg <- GenzBretz(maxpts = 2e7, abseps = 2e-7)
  up <- pmvt(lower = rep(cr, k), upper = rep(Inf, k), df = df, delta = delta, corr = corr, type = "Kshirsagar", algorithm = alg)
  dn <- pmvt(lower = rep(-Inf, k), upper = rep(-cr, k), df = df, delta = delta, corr = corr, type = "Kshirsagar", algorithm = alg)
  as.numeric(up) + as.numeric(dn)
}
set.seed(1)
out("iut.k2", iut(c(1, 1), 20, c(20, 20)))
out("iut.k2.unequal", iut(c(0.9, 1.2), 12, c(18, 9)))
out("iut.k3", iut(c(1, 0.8, 1.1), 25, c(25, 25, 25)))
out("iut.k2.null", iut(c(0, 0), 10, c(10, 10)))
