# Reference numbers for robust.mjs, from R (numbers only; no code taken from any package).
# Run from this folder: Rscript robust-refs.R   -> writes robust-refs.json
# Needs: sandwich, clubSandwich, car, jsonlite.
suppressPackageStartupMessages({ library(sandwich); library(clubSandwich); library(car); library(jsonlite) })
set.seed(20261118)
r3 <- function(v) round(v, 3)

# d1: heteroskedastic regression with a factor and its slope interaction; 9 clusters of unequal size.
n1 <- 41; cl1 <- rep(paste0("k", 1:9), times = c(2, 8, 3, 6, 4, 7, 5, 3, 3))
x1 <- r3(runif(n1, 0, 10)); x2 <- r3(rnorm(n1)); g <- sample(rep(c("a", "b", "c"), times = c(17, 9, 15)))
u1 <- rnorm(9)[match(cl1, unique(cl1))]
y1 <- r3(2 + 0.5 * x1 - x2 + (g == "b") * 1.5 + (g == "c") * 0.2 * x1 + u1 + rnorm(n1, sd = 0.3 + 0.25 * x1))
d1 <- data.frame(y = y1, x1 = x1, x2 = x2, g = g, cl = cl1)

# d2: unbalanced 3 x 2 with a covariate; 12 clusters of unequal size.
sizes <- c(3, 5, 2, 6, 4, 4, 7, 3, 5, 2, 6, 4); n2 <- sum(sizes); cl2 <- rep(1:12, times = sizes)
A <- sample(c("lo", "mid", "hi"), n2, replace = TRUE, prob = c(0.5, 0.3, 0.2)); B <- sample(c("ctl", "trt"), n2, replace = TRUE, prob = c(0.6, 0.4))
x <- r3(rnorm(n2, 5, 2)); u2 <- rnorm(12, sd = 0.8)[cl2]
y2 <- r3(10 + (A == "mid") + 2 * (A == "lo") * (B == "trt") + 0.4 * x + u2 + rnorm(n2) * (1 + (B == "trt")))
d2 <- data.frame(y = y2, A = A, B = B, x = x, cl = cl2)

# d3: unit fixed effects, clustered by unit (I - H_gg is singular for every unit); 6 units, unequal.
sz <- c(3, 7, 4, 6, 5, 4); n3 <- sum(sz); unit <- rep(paste0("u", 1:6), times = sz)
w1 <- r3(rnorm(n3) + rep(rnorm(6), times = sz)); w2 <- r3(runif(n3))
y3 <- r3(1 + 0.8 * w1 - 0.5 * w2 + rep(rnorm(6), times = sz) + rnorm(n3) * (0.5 + w2))
d3 <- data.frame(y = y3, w1 = w1, w2 = w2, unit = unit)

num <- function(v) unname(as.numeric(v))
one <- function(m, d, cl, joint, sum_fit = NULL, terms2 = NULL) {
  G <- length(unique(cl)); b <- coef(m); k <- length(b)
  out <- list(coef = num(b), dfResidual = df.residual(m), G = G, leverage = num(hatvalues(m)))
  for (ty in c("HC0", "HC1", "HC2", "HC3", "HC4")) {
    V <- vcovHC(m, type = ty); out[[ty]] <- num(V)
    out[[paste0(ty, ".p")]] <- num(2 * pt(-abs(b / sqrt(diag(V))), df.residual(m)))
  }
  out$CR0 <- num(vcovCL(m, cluster = cl, type = "HC0", cadjust = FALSE))
  out$CR1 <- num(vcovCL(m, cluster = cl, type = "HC1", cadjust = TRUE))
  out$CR0.club <- num(vcovCR(m, cluster = cl, type = "CR0"))
  out$CR1.club <- num(vcovCR(m, cluster = cl, type = "CR1S"))
  out$CR2 <- num(vcovCR(m, cluster = cl, type = "CR2"))
  ct <- coef_test(m, vcov = "CR2", cluster = cl, test = "Satterthwaite")
  out$CR2.se <- num(ct$SE); out$CR2.df <- num(ct$df_Satt); out$CR2.p <- num(ct$p_Satt)
  c1 <- coef_test(m, vcov = "CR1S", cluster = cl, test = "naive-t")
  out$CR1.p <- num(c1$p_t)
  # Joint tests of the coefficients `joint` (1-based positions).
  L <- diag(k)[joint, , drop = FALSE]
  wald <- function(V) { Lb <- L %*% b; as.numeric(t(Lb) %*% solve(L %*% V %*% t(L)) %*% Lb) }
  lh <- linearHypothesis(m, L, vcov. = vcovHC(m, type = "HC3"), test = "F")
  out$joint <- joint - 1
  out$wald.HC3 <- list(F = lh$F[2], p = lh$`Pr(>F)`[2], df2 = lh$Res.Df[2], W = wald(vcovHC(m, type = "HC3")))
  nf <- Wald_test(m, constraints = constrain_zero(joint), vcov = "CR1S", cluster = cl, test = "Naive-F")
  out$wald.CR1 <- list(F = nf$Fstat, p = nf$p_val, df2 = nf$df_denom)
  hz <- Wald_test(m, constraints = constrain_zero(joint), vcov = "CR2", cluster = cl, test = "HTZ")
  out$wald.CR2 <- list(F = hz$Fstat, p = hz$p_val, df2 = hz$df_denom)
  if (!is.null(terms2)) {
    a2 <- Anova(m, type = 2, vcov. = vcovHC(m, type = "HC3"))
    out$anova2.HC3 <- list(terms = terms2, F = num(a2[terms2, "F"]), p = num(a2[terms2, "Pr(>F)"]), df = num(a2[terms2, "Df"]))
    a2c <- Anova(m, type = 2, vcov. = vcovCL(m, cluster = cl, type = "HC1"))
    Fc <- num(a2c[terms2, "F"]); dfc <- num(a2c[terms2, "Df"])
    out$anova2.CR1 <- list(terms = terms2, F = Fc, p = num(pf(Fc, dfc, G - 1, lower.tail = FALSE)))
    a3 <- Anova(sum_fit, type = 3, vcov. = vcovHC(sum_fit, type = "HC3"))
    out$anova3.HC3 <- list(terms = terms2, F = num(a3[terms2, "F"]), p = num(a3[terms2, "Pr(>F)"]))
  }
  list(data = as.list(d), expect = out)
}
m1 <- lm(y ~ x1 + x2 + g + g:x1, d1)
s1 <- lm(y ~ x1 + x2 + g + g:x1, d1, contrasts = list(g = "contr.sum"))
d2$A <- factor(d2$A); d2$B <- factor(d2$B)
m2 <- lm(y ~ A + B + x + A:B, d2)
s2 <- lm(y ~ A + B + x + A:B, d2, contrasts = list(A = "contr.sum", B = "contr.sum"))
m3 <- lm(y ~ w1 + w2 + unit, d3)
d2$A <- as.character(d2$A); d2$B <- as.character(d2$B)
cases <- list(
  d1 = one(m1, d1, d1$cl, c(4, 5, 6, 7), s1, c("x1", "x2", "g", "x1:g")),
  d2 = one(m2, d2, d2$cl, c(2, 3, 6, 7), s2, c("A", "B", "x", "A:B")),
  d3 = one(m3, d3, d3$unit, c(2, 3)))
meta <- list(R = R.version.string, sandwich = as.character(packageVersion("sandwich")),
  clubSandwich = as.character(packageVersion("clubSandwich")), car = as.character(packageVersion("car")),
  note = "Covariance matrices are stored column by column. CR1 = G/(G-1) x (N-1)/(N-K) (sandwich vcovCL type HC1; clubSandwich CR1S). wald.HC3$W and anova2.CR1$p are arithmetic in R on the packages' matrices and F values.")
writeLines(toJSON(list(meta = meta, cases = cases), digits = NA, auto_unbox = TRUE, pretty = FALSE), "robust-refs.json")
cat("written\n")
