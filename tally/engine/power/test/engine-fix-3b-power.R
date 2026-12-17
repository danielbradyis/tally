# R reference values for engine/power/power.mjs at large df (job engine-fix-3b, brief item 3) and for the
# eachControlPower row of verify-out-recheck2 (one control much larger than the line). R 4.3.3, base R only.
options(digits = 12)
# 1. one line against ONE control, pooled SD: T = (Z + delta) / S is a noncentral t, so the power is pt() itself
one <- function(nL, nC, d, alpha = 0.05) { df <- nL + nC - 2; ncp <- d / sqrt(1 / nL + 1 / nC); cr <- qt(1 - alpha / 2, df)
  pt(cr, df, ncp, lower.tail = FALSE) + pt(-cr, df, ncp) }
for (a in list(c(5, 9000, 1), c(5, 20000, 1), c(2, 5000, 2), c(3, 2000, 1.5), c(5, 2e9, 1), c(40, 600000, 0.5)))
  cat(sprintf("eachControl k=1 nLine %g nControl %g d %g: %.12f\n", a[1], a[2], a[3], one(a[1], a[2], a[3])))
# 2. one line against TWO controls, pooled SD, both contrasts beyond the critical value in the same direction:
#    P = E_S E_Z0 prod_i Phi((delta_i + l_i Z0 - c S) / sqrt(1 - l_i^2)), l_i = sqrt(n_i / (n_i + nL))  (R integrate, nested)
two <- function(nL, nc, d, alpha = 0.05) {
  df <- nL + sum(nc) - 3; l <- 1 / sqrt(1 + nL / nc); delta <- d / sqrt(1 / nL + 1 / nc); cr <- qt(1 - alpha / 2, df)   # l_i = corr of contrast i with the line mean
  side <- function(delta) {
    inner <- function(s) sapply(s, function(si) integrate(function(x) dnorm(x) * pnorm((delta[1] + l[1] * x - cr * si) / sqrt(1 - l[1]^2)) * pnorm((delta[2] + l[2] * x - cr * si) / sqrt(1 - l[2]^2)), -9, 9, rel.tol = 1e-12, subdivisions = 2000L)$value)
    sd <- 1 / sqrt(2 * df)
    integrate(function(s) 2 * s * df * dchisq(df * s^2, df) * inner(s), max(1e-9, 1 - 10 * sd), 1 + 10 * sd, rel.tol = 1e-11, subdivisions = 2000L)$value }
  side(delta) + side(-delta) }
for (a in list(list(8, c(8, 8), c(1.5, 1.2)), list(10, c(30000, 40000), c(1, 1.2)), list(6, c(900, 20000), c(1.4, 1.6))))
  cat(sprintf("eachControl k=2 nLine %g nControls %s d %s: %.12f\n", a[[1]], paste(a[[2]], collapse = ","), paste(a[[3]], collapse = ","), two(a[[1]], a[[2]], a[[3]])))
# 3. allContrastsPower with one contrast: two-sided noncentral t (pt), at df below 1e4, between 1e4 and 1e9, past 1e9, Inf
for (df in c(50, 5e4, 5e8, 2e9, Inf)) { ncp <- 2.5; cr <- if (is.finite(df)) qt(0.975, df) else qnorm(0.975)
  p <- if (is.finite(df)) pt(cr, df, ncp, lower.tail = FALSE) + pt(-cr, df, ncp) else pnorm(cr, ncp, lower.tail = FALSE) + pnorm(-cr, ncp)
  cat(sprintf("allContrasts k=1 df %g ncp 2.5: %.12f\n", df, p)) }
# 4. Welch contrast, one control, critical value at the Satterthwaite df of the SAMPLE variances (the Welch test itself):
#    P(|T| > c, right sign) = E_uL E_u1 [ Phi((diff - c(dfhat) se) / sqrt(aL^2 + b^2)) + Phi((-diff - c(dfhat) se) / sqrt(aL^2 + b^2)) ]
welch <- function(diff, sdL, sd1, nL, n1, alpha = 0.05) {
  aL <- sdL / sqrt(nL); b <- sd1 / sqrt(n1); dL <- nL - 1; d1 <- n1 - 1; tot <- sqrt(aL^2 + b^2)
  g <- function(uL, u1) { vL <- aL^2 * uL; v1 <- b^2 * u1; se <- sqrt(vL + v1); dfh <- (vL + v1)^2 / (vL^2 / dL + v1^2 / d1); cr <- qt(1 - alpha / 2, dfh)
    pnorm((diff - cr * se) / tot) + pnorm((-diff - cr * se) / tot) }
  rng <- function(d) { s <- sqrt(2 / d); c(max(qchisq(1e-14, d) / d, 1 - 12 * s), min(qchisq(1e-14, d, lower.tail = FALSE) / d, 1 + 12 * s)) }
  rL <- rng(dL); r1 <- rng(d1)
  integrate(function(uL) sapply(uL, function(a) dL * dchisq(dL * a, dL) * integrate(function(u1) d1 * dchisq(d1 * u1, d1) * g(a, u1), r1[1], r1[2], rel.tol = 1e-11, subdivisions = 2000L)$value), rL[1], rL[2], rel.tol = 1e-10, subdivisions = 2000L)$value }
for (a in list(c(1, 1, 2, 12, 15), c(1, 1, 2, 20001, 30), c(0.5, 1, 1.5, 30001, 50001), c(1, 2, 1, 8, 40001)))
  cat(sprintf("eachControl Welch diff %g sds %g,%g nLine %g nControl %g: %.12f\n", a[1], a[2], a[3], a[4], a[5], welch(a[1], a[2], a[3], a[4], a[5])))
cat(R.version.string, "\n")
