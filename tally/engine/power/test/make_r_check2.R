# R reference numbers for the 19 November additions (numbers only; mvtnorm and ICC are GPL: run, never copied).
# Run: Rscript test/make_r_check2.R > test/r_check2.json   (R 4.3.3, mvtnorm, ICC, jsonlite)
suppressMessages({ library(mvtnorm); library(ICC); library(jsonlite) })
out <- list(R = R.version.string, mvtnorm = as.character(packageVersion("mvtnorm")), ICC = as.character(packageVersion("ICC")))
# All k noncentral t beyond c (Kshirsagar noncentral multivariate t), general correlations; sides 2 adds the lower orthant.
set.seed(20261119)
mk <- function(ncp, R, df, alpha = 0.05, sides = 2) {
  c <- if (is.infinite(df)) qnorm(1 - alpha / sides) else qt(1 - alpha / sides, df)
  k <- length(ncp); up <- rep(Inf, k)
  p <- pmvt(lower = rep(c, k), upper = up, delta = ncp, corr = R, df = if (is.infinite(df)) 0 else df,
            algorithm = GenzBretz(maxpts = 2e6, abseps = 1e-7))
  if (sides == 2) p <- p + pmvt(lower = -up, upper = rep(-c, k), delta = ncp, corr = R, df = if (is.infinite(df)) 0 else df,
            algorithm = GenzBretz(maxpts = 2e6, abseps = 1e-7))
  list(ncp = ncp, corr = R, df = if (is.infinite(df)) "Infinity" else df, alpha = alpha, sides = sides, power = as.numeric(p))
}
R3 <- matrix(c(1, 0.3, -0.2, 0.3, 1, 0.5, -0.2, 0.5, 1), 3)
R4 <- matrix(0.6, 4, 4); diag(R4) <- 1; R4[1, 4] <- R4[4, 1] <- 0.1
out$allContrasts <- list(
  mk(c(2.5, 3, 2.2), R3, 20),
  mk(c(3, 3.2, 2.8, 3.5), R4, 12, sides = 1),
  mk(c(2, 2.5, 1.5), R3, Inf),
  mk(c(-2.5, -2.8, -3), R3, 30))
# ICC with unequal group sizes: ICCest, Thomas-Hultquist interval (THD) and Smith SE (CI.type = "Smith").
set.seed(20261119)
g <- rep(1:7, times = c(3, 5, 2, 6, 4, 8, 3)); y <- round(rnorm(7, 10, 2)[g] + rnorm(length(g), 0, 1.5), 2)
g2 <- rep(1:12, times = c(2, 2, 3, 9, 4, 4, 5, 2, 7, 3, 3, 6)); y2 <- round(rnorm(12, 0, 1)[g2] + rnorm(length(g2), 0, 2), 3)
ic <- function(y, g) {
  d <- data.frame(y = y, g = factor(g))
  a <- ICCest(g, y, data = d, alpha = 0.05, CI.type = "THD"); b <- ICCest(g, y, data = d, alpha = 0.05, CI.type = "Smith")
  list(groups = unname(split(y, g)), icc = a$ICC, lower = a$LowerCI, upper = a$UpperCI, n0 = a$k,
       smithLower = b$LowerCI, smithUpper = b$UpperCI)
}
out$icc <- list(ic(y, g), ic(y2, g2))
cat(toJSON(out, digits = NA, auto_unbox = TRUE, pretty = TRUE))
