# Reference numbers for slopes.mjs, missing rows, subset means, splitplot.mjs and weighted CR2
# (numbers only; no code taken). Run from this folder: Rscript lm2-refs.R -> lm2-refs.json
# Needs: emmeans, clubSandwich, jsonlite (R 4.3.3, Ubuntu archive packages).
suppressPackageStartupMessages({ library(emmeans); library(clubSandwich); library(jsonlite) })
emm_options(rg.limit = 1e6)
set.seed(20261119)
r3 <- function(v) round(v, 3)
num <- function(v) unname(as.numeric(v))
n <- 40
g <- sample(c("a", "b", "c"), n, replace = TRUE, prob = c(0.45, 0.35, 0.2))
h <- sample(c("p", "q"), n, replace = TRUE, prob = c(0.6, 0.4))
x <- r3(rnorm(n, 2, 1.5)); z <- r3(runif(n, 0, 4))
y <- r3(5 + (g == "b") - 0.5 * (h == "q") + 0.8 * x + 0.6 * x * (g == "c") - 0.3 * x * (h == "q") + 0.2 * z + 0.15 * x * z + rnorm(n))
d <- data.frame(y, g, h, x, z)
tab <- function(e, est) { s <- summary(e); list(est = num(s[[est]]), se = num(s$SE), df = num(s$df)) }
ctab <- function(cc) { s <- summary(cc, infer = c(TRUE, TRUE)); list(est = num(s$estimate), se = num(s$SE), t = num(s$t.ratio), p = num(s$p.value)) }
out <- list()
# 1. simple slopes
m1 <- lm(y ~ g * x + h + z, d)
out$s1.g.equal <- tab(emtrends(m1, ~ g, "x"), "x.trend")
out$s1.overall <- tab(emtrends(m1, ~ 1, "x"), "x.trend")
out$s1.pairs <- ctab(pairs(emtrends(m1, ~ g, "x"), adjust = "none"))
m2 <- lm(y ~ g * h * x + z, d)
for (wt in c("equal", "proportional")) out[[paste0("s2.g.", wt)]] <- tab(emtrends(m2, ~ g, "x", weights = wt), "x.trend")
out$s2.gh <- tab(emtrends(m2, ~ g * h, "x"), "x.trend")
out$s2.byh.tukey <- ctab(pairs(emtrends(m2, ~ g | h, "x"), adjust = "tukey"))
m3 <- lm(y ~ x * z + g, d)
out$s3.at <- tab(emtrends(m3, ~ g, "x", at = list(z = 2.5)), "x.trend")
m4 <- lm(y ~ g * x + I(x^2), d) # derivative 2 b x: emtrends by a small step, so compared at 1e-6
out$s4.g <- tab(emtrends(m4, ~ g, "x", delta.var = 1e-7), "x.trend")
out$s4.at <- tab(emtrends(m4, ~ g, "x", at = list(x = 3), delta.var = 1e-7), "x.trend")
# 2. missing values (complete cases, as na.omit)
dm <- d; dm$y[c(4, 17)] <- NA; dm$x[9] <- NA; dm$g[22] <- NA; dm$z[30] <- NA
mm <- lm(y ~ g * x + h, dm) # z missing in row 30 is not a model variable: the row stays
out$miss <- list(coef = num(coef(mm)), se = num(summary(mm)$coefficients[, 2]), dfResidual = df.residual(mm), nobs = nobs(mm),
  type1 = num(anova(mm)[["Sum Sq"]]), emm.g = num(summary(emmeans(mm, ~ g))$emmean))
# 3. means over a subset of levels; mixed single and multi-mean by groups
m5 <- lm(y ~ g * h + x, d)
for (wt in c("equal", "proportional")) {
  out[[paste0("sub.h.", wt)]] <- tab(emmeans(m5, ~ h, at = list(g = c("a", "c")), weights = wt), "emmean")
  out[[paste0("sub.both.", wt)]] <- tab(emmeans(m5, ~ h, at = list(g = c("a", "c"), h = "q"), weights = wt), "emmean")
}
out$sub.g <- tab(emmeans(m5, ~ g, at = list(g = c("a", "c"))), "emmean")
out$sub.g.pairs <- ctab(pairs(emmeans(m5, ~ g, at = list(g = c("b", "c"))), adjust = "none"))
de <- d; de$y[de$g == "c" & de$h == "q"] <- NA; de <- de[!is.na(de$y), ] # empty cell c:q
m6 <- lm(y ~ g * h, de)
out$mixed.cells <- tab(emmeans(m6, ~ g | h), "emmean")
out$mixed.holm <- ctab(pairs(emmeans(m6, ~ g | h), adjust = "holm"))
out$mixed.tukey <- ctab(pairs(emmeans(m6, ~ g | h), adjust = "tukey"))
out$mixed.cells.h <- tab(emmeans(m6, ~ h | g), "emmean")
out$mixed.pairs.h <- ctab(pairs(emmeans(m6, ~ h | g), adjust = "none"))
# 4. split plot (aov with Error()): stratum tables
st <- function(a) lapply(summary(a), function(s) { s <- s[[1]]; list(term = trimws(rownames(s)), df = num(s$Df), ss = num(s[["Sum Sq"]]), F = num(s[["F value"]]), p = num(s[["Pr(>F)"]])) })
set.seed(1)
sp <- expand.grid(sub = 1:2, B = c("b1", "b2", "b3"), A = c("a1", "a2"), block = paste0("k", 1:4))[, 4:1]
sp$C <- c("c1", "c2")[sp$sub]; sp$sub <- NULL
eff <- function(v) as.numeric(factor(v))
sp$y <- r3(10 + rnorm(4)[eff(sp$block)] + 0.7 * eff(sp$A) + rnorm(8)[eff(interaction(sp$block, sp$A))] + 0.3 * eff(sp$B) * eff(sp$A) +
  rnorm(24)[eff(interaction(sp$block, sp$A, sp$B))] * 0.6 + 0.4 * eff(sp$C) + rnorm(48) * 0.4)
out$ssp <- st(aov(y ~ A * B * C + Error(block / A / B), sp)) # split-split plot, four strata
spu <- sp[-c(5, 30), ] # two sub-plots lost: unbalanced
out$ssp.unbal <- st(aov(y ~ A * B + Error(block / A), spu))
spx <- sp; spx$x <- r3(runif(48, 0, 2)); spx$y <- spx$y + 0.5 * spx$x
out$sp.cov <- st(aov(y ~ x + A * B + Error(block / A), spx))
# 5. CR2 with case weights: coefficient tests (Satterthwaite) and a Wald test (HTZ)
w <- r3(runif(n, 0.3, 3)); cl <- rep(1:10, times = c(3, 5, 4, 4, 2, 6, 3, 5, 4, 4)); d$w <- w; d$cl <- cl
mw <- lm(y ~ g + x + h, d, weights = w)
V <- vcovCR(mw, cluster = d$cl, type = "CR2"); ct <- coef_test(mw, vcov = V, test = "Satterthwaite")
wt <- Wald_test(mw, constraints = constrain_zero(2:3), vcov = V, test = "HTZ")
out$cr2w <- list(V = num(V), se = num(ct$SE), df = num(ct$df_Satt), p = num(ct$p_Satt), F = num(wt$Fstat), df1 = num(wt$df_num), df2 = num(wt$df_denom), pW = num(wt$p_val))
res <- list(meta = list(R = R.version.string, emmeans = as.character(packageVersion("emmeans")), clubSandwich = as.character(packageVersion("clubSandwich")),
  note = "Covariance matrices column by column; contrasts and grids in emmeans order."),
  data = list(main = as.list(d), missing = as.list(dm), split = as.list(sp), splitUnbal = as.list(spu), splitCov = as.list(spx)), cases = out)
write(toJSON(res, digits = NA, auto_unbox = TRUE, na = "null"), "lm2-refs.json")
