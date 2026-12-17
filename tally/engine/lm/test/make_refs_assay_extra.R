# Extra R reference values for the parallel-line and slope-ratio assays, beyond tally/docs/jobs/batch3/refs-batch3.json:
# doses that differ between the preparations, unequal replicates, a 90% level, 2 doses a preparation (no linearity
# test), and a flat slope (Fieller g >= 1: no bounded interval). Simulated, fixed seeds, y rounded to 3 dp.
# Fieller limits here are the roots of the quadratic (a - r b)^2 = t^2 (Vaa - 2 r Vab + r^2 Vbb), solved with polyroot.
# Run from tally/: Rscript engine/lm/test/make_refs_assay_extra.R   (R 4.3.3, jsonlite)
library(jsonlite)
quad <- function(a, b, V, ia, ib, t) {   # roots in r; NULL when not a bounded interval
  A <- b^2 - t^2 * V[ib, ib]; B <- -2 * (a * b - t^2 * V[ia, ib]); C <- a^2 - t^2 * V[ia, ia]
  g <- t^2 * V[ib, ib] / b^2
  if (g >= 1) return(list(g = g, limits = NULL))
  r <- sort(Re(polyroot(c(C, B, A)))); list(g = g, limits = r)
}
Ftest <- function(small, big, s2, dfE) { ss <- deviance(small) - deviance(big); df <- df.residual(small) - df.residual(big); F <- ss / df / s2; list(df = df, ss = ss, F = F, p = pf(F, df, dfE, lower.tail = FALSE)) }
parallel <- function(prep, dose, y, std, conf = 0.95) {
  T <- as.numeric(prep != std); x <- log(dose); cell <- factor(paste(T, dose))
  fG <- lm(y ~ cell); dfE <- df.residual(fG); s2 <- deviance(fG) / dfE
  f0 <- lm(y ~ 1); f1 <- lm(y ~ T); f2 <- lm(y ~ T + x); f3 <- lm(y ~ T + x + T:x)
  V <- summary(f2)$cov.unscaled * s2; t <- qt(1 - (1 - conf) / 2, dfE); cf <- coef(f2)
  q <- quad(cf[["T"]], cf[["x"]], V, "T", "x", t)
  list(args = list(prep = prep, dose = dose, response = y, standard = std, conf = conf),
    expect = list(residual = list(df = dfE, ms = s2), preparations = Ftest(f0, f1, s2, dfE), regression = Ftest(f1, f2, s2, dfE), nonParallelism = Ftest(f2, f3, s2, dfE),
      nonLinearity = if (df.residual(f3) > dfE) Ftest(f3, fG, s2, dfE) else NULL,
      commonSlope = cf[["x"]], interceptDifference = cf[["T"]], logPotency = cf[["T"]] / cf[["x"]], potency = exp(cf[["T"]] / cf[["x"]]),
      g = q$g, logLimits = q$limits, limits = if (is.null(q$limits)) NULL else exp(q$limits)))
}
sloperatio <- function(prep, dose, y, std, conf = 0.95) {
  T <- as.numeric(prep != std); dS <- dose * (1 - T); dT <- dose * T; cell <- factor(paste(T, dose))
  fG <- lm(y ~ cell); dfE <- df.residual(fG); s2 <- deviance(fG) / dfE
  f0 <- lm(y ~ 1); fC <- lm(y ~ dose); fA <- lm(y ~ dS + dT); fS <- lm(y ~ T + dS + dT)
  V <- summary(fA)$cov.unscaled * s2; t <- qt(1 - (1 - conf) / 2, dfE); cf <- coef(fA)
  q <- quad(cf[["dT"]], cf[["dS"]], V, "dT", "dS", t)
  list(args = list(prep = prep, dose = dose, response = y, standard = std, conf = conf),
    expect = list(residual = list(df = dfE, ms = s2), slopeDifference = Ftest(fC, fA, s2, dfE), regression = Ftest(f0, fC, s2, dfE), intersection = Ftest(fA, fS, s2, dfE),
      nonLinearity = if (df.residual(fS) > dfE) Ftest(fS, fG, s2, dfE) else NULL,
      intercept = cf[["(Intercept)"]], slopeS = cf[["dS"]], slopeT = cf[["dT"]], potency = cf[["dT"]] / cf[["dS"]], g = q$g, limits = q$limits))
}
set.seed(20261124)
sim <- function(prep, dose, f, sd) round(f(prep, dose) + rnorm(length(dose), 0, sd), 3)
# 1: different doses for the two preparations, unequal replicates (5 and 3), names other than S and T, standard listed second
p1 <- c(rep("sample", 9), rep("reference", 15)); d1 <- c(rep(c(3, 9, 27), each = 3), rep(c(1, 4, 16), each = 5))
y1 <- sim(p1, d1, function(p, d) 10 + 4 * log(d) + ifelse(p == "sample", -2.5, 0), 0.8)
# 2: two doses a preparation (no linearity test), 90% level
p2 <- rep(c("S", "T"), each = 8); d2 <- rep(rep(c(2, 8), each = 4), 2)
y2 <- sim(p2, d2, function(p, d) 1 + 0.9 * log(d) + ifelse(p == "T", 0.4, 0), 0.2)
# 3: flat slope, large noise: g >= 1
p3 <- rep(c("S", "T"), each = 9); d3 <- rep(rep(c(1, 2, 4), each = 3), 2)
y3 <- sim(p3, d3, function(p, d) 5 + 0.05 * log(d) + ifelse(p == "T", 0.5, 0), 1.5)
# slope ratio: 4 and 3 doses, unequal replicates, 99% level; and a flat standard (g >= 1)
p4 <- c(rep("S", 12), rep("T", 12)); d4 <- c(rep(c(1, 2, 3, 4), each = 3), rep(c(0.5, 1, 1.5), each = 4))
y4 <- sim(p4, d4, function(p, d) 3 + ifelse(p == "T", 5.5, 2) * d, 0.3)
p5 <- rep(c("S", "T"), each = 9); d5 <- rep(rep(c(1, 2, 3), each = 3), 2)
y5 <- sim(p5, d5, function(p, d) 3 + ifelse(p == "T", 1.2, 0.02) * d, 1.2)
out <- list(made_by = "engine/lm/test/make_refs_assay_extra.R", r = R.version.string,
  parallel = list(unequalDoses = parallel(p1, d1, y1, "reference"), twoDoses90 = parallel(p2, d2, y2, "S", 0.9), flatSlope = parallel(p3, d3, y3, "S")),
  slopeRatio = list(unequal99 = sloperatio(p4, d4, y4, "S", 0.99), flatStandard = sloperatio(p5, d5, y5, "S")))
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null"), "engine/lm/test/refs-assay-extra.json")
