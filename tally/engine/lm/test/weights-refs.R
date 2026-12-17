# Reference numbers for case weights in lm.mjs, from R (numbers only; no code taken).
# Run from this folder: Rscript weights-refs.R -> writes weights-refs.json
# Needs: sandwich, clubSandwich, car, emmeans, jsonlite.
suppressPackageStartupMessages({ library(sandwich); library(clubSandwich); library(car); library(emmeans); library(jsonlite) })
set.seed(20261118)
r3 <- function(v) round(v, 3)
num <- function(v) unname(as.numeric(v))
n <- 36
A <- sample(c("lo", "mid", "hi"), n, replace = TRUE, prob = c(0.5, 0.3, 0.2)); B <- sample(c("ctl", "trt"), n, replace = TRUE, prob = c(0.6, 0.4))
x <- r3(rnorm(n, 5, 2)); cl <- rep(1:9, times = c(2, 6, 3, 5, 4, 4, 5, 3, 4))
y <- r3(10 + (A == "mid") + 2 * (A == "lo") * (B == "trt") + 0.4 * x + rnorm(9)[cl] + rnorm(n) * (1 + (B == "trt")))
w <- r3(runif(n, 0.2, 3))
mk <- function(w) data.frame(y = y, A = A, B = B, x = x, cl = cl, w = w)
one <- function(d) {
  m <- lm(y ~ A * B + x, data = d, weights = w); s <- summary(m); used <- d$w > 0
  mc <- lm(y ~ A * B + x, data = d, weights = w, contrasts = list(A = "contr.sum", B = "contr.sum"))
  out <- list(coef = num(coef(m)), se = num(s$coefficients[, 2]), t = num(s$coefficients[, 3]), p = num(s$coefficients[, 4]),
    sigma = s$sigma, r2 = s$r.squared, dfResidual = df.residual(m), rss = sum(d$w[used] * residuals(m)[used]^2),
    residuals = num(residuals(m)), fitted = num(fitted(m)))
  a1 <- anova(m); out$type1 <- list(df = num(a1$Df), ss = num(a1[["Sum Sq"]]), F = num(a1[["F value"]]), p = num(a1[["Pr(>F)"]]))
  a2 <- Anova(m, type = 2); out$type2 <- list(df = num(a2$Df), ss = num(a2[["Sum Sq"]]), F = num(a2[["F value"]]), p = num(a2[["Pr(>F)"]]))
  a3 <- Anova(mc, type = 3); out$type3 <- list(df = num(a3$Df), ss = num(a3[["Sum Sq"]]), F = num(a3[["F value"]]), p = num(a3[["Pr(>F)"]]))
  for (wt in c("equal", "proportional")) {
    e <- summary(emmeans(m, ~ A, weights = wt)); out[[paste0("emm.A.", wt)]] <- list(est = num(e$emmean), se = num(e$SE), df = num(e$df))
    e <- summary(emmeans(m, ~ A * B, weights = wt)); out[[paste0("emm.AB.", wt)]] <- list(est = num(e$emmean), se = num(e$SE))
  }
  out$xbar.used <- mean(d$x[used]); out$xbar.all <- mean(d$x)
  e <- summary(emmeans(m, ~ A)); out$xbar.R <- attr(emmeans(m, ~ A), "grid")$x[1]
  # R's sandwich and clubSandwich do not handle zero weights (vectors recycled with a warning),
  # so the robust matrices come from the fit on the rows with weight above 0, which is the same model.
  ds <- d[used, ]; m <- lm(y ~ A * B + x, data = ds, weights = w); d <- ds
  for (ty in c("HC0", "HC1", "HC2", "HC3", "HC4")) out[[ty]] <- num(vcovHC(m, type = ty))
  cu <- d$cl
  out$CR0 <- num(vcovCR(m, cluster = cu, type = "CR0")); out$CR1 <- num(vcovCR(m, cluster = cu, type = "CR1S")); out$CR2 <- num(vcovCR(m, cluster = cu, type = "CR2"))
  out
}
d1 <- mk(w); w0 <- w; w0[c(3, 11, 12, 30)] <- 0; d2 <- mk(w0)
w2 <- w; w2[1:3] <- 0 # first cluster loses a row, cluster 2 keeps its rows
res <- list(meta = list(R = R.version.string, sandwich = as.character(packageVersion("sandwich")), clubSandwich = as.character(packageVersion("clubSandwich")),
  car = as.character(packageVersion("car")), emmeans = as.character(packageVersion("emmeans")), note = "Covariance matrices column by column."),
  data = list(y = y, A = A, B = B, x = x, cl = cl, w = w, w0 = w0),
  cases = list(positive = one(d1), zeros = one(d2)))
write(toJSON(res, digits = NA, auto_unbox = TRUE), "weights-refs.json")
