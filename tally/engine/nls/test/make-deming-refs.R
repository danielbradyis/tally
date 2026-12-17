# Reference values for nls-6: Deming (given error ratio; orthogonal at ratio 1), Linnet's weighted Deming and
# York regression. Run: R_LIBS=<lib> Rscript make-deming-refs.R (R 4.3.3; mcr 1.3.3.1, deming 1.4-1, jsonlite).
# Data: simulated here from fixed seeds (no package or published data sets).
# References: mcr (Deming and WDeming estimates, analytical and jackknife SEs and intervals; threshold 1e-13),
# an own closed-form Deming in base R (second check), and for York an own Gauss-Newton fit of the full
# errors-in-variables problem (parameters a, b and the n true x values; per-point 2 x 2 error covariance
# whitened by its Cholesky factor): estimates and the (a, b) block of (J'J)^-1, written here from the
# likelihood, not from York's iteration. deming::deming with xstd, ystd (r = 0 only) is a loose third check.
suppressMessages({ library(jsonlite); library(mcr); library(deming) })
here <- dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)))
out <- list()
ab <- function(v) list(intercept = unname(v[[1]]), slope = unname(v[[2]]))

# ---- data sets
set.seed(20261127); n <- 40; xi <- runif(n, 2, 20)
d1 <- list(x = xi + rnorm(n, 0, 0.5), y = 0.3 + 1.05 * xi + rnorm(n, 0, 0.6))
set.seed(20261128); n <- 30; xi <- exp(runif(n, log(5), log(200)))
d2 <- list(x = xi * (1 + rnorm(n, 0, 0.05)), y = (1.5 + 0.95 * xi) * (1 + rnorm(n, 0, 0.06)))
set.seed(20261129); n <- 15; xi <- runif(n, 0, 10)
sx <- runif(n, 0.1, 0.6); sy <- runif(n, 0.2, 0.9); rr <- runif(n, -0.5, 0.7)
d3 <- list(x = xi + rnorm(n) * sx, y = 2 - 0.7 * xi + rnorm(n) * sy, sx = sx, sy = sy, r = rr)

set.seed(20261130); n <- 35; xi <- exp(runif(n, log(5), log(200)))
d4 <- list(x = xi * (1 + rnorm(n, 0, 0.04)), y = (230 - 0.9 * xi) * (1 + rnorm(n, 0, 0.04)))   # negative slope, positive values

ownDeming <- function(x, y, lam) {
  xm <- mean(x); ym <- mean(y); sxx <- sum((x - xm)^2); syy <- sum((y - ym)^2); sxy <- sum((x - xm) * (y - ym))
  b <- (lam * syy - sxx + sqrt((sxx - lam * syy)^2 + 4 * lam * sxy^2)) / (2 * lam * sxy)
  c(intercept = ym - b * xm, slope = b)
}
mc <- function(x, y, reg, ci, lam) {
  r <- mcreg(x, y, method.reg = reg, method.ci = ci, error.ratio = lam, threshold = 1e-13, iter.max = 1000,
             mref.name = "x", mtest.name = "y")
  co <- getCoefficients(r)
  list(est = ab(co[, "EST"]), se = ab(co[, "SE"]), lo = ab(co[, "LCI"]), hi = ab(co[, "UCI"]))
}
for (lam in c(1, (0.5 / 0.6)^2, 4)) {
  key <- paste0("deming.ratio", format(lam, digits = 4))
  out[[key]] <- list(errorRatio = lam, analytical = mc(d1$x, d1$y, "Deming", "analytical", lam),
                     jackknife = mc(d1$x, d1$y, "Deming", "jackknife", lam), own = ab(ownDeming(d1$x, d1$y, lam)))
}
out[["deming.neg"]] <- list(errorRatio = 1.3, analytical = mc(d4$x, d4$y, "Deming", "analytical", 1.3),
  jackknife = mc(d4$x, d4$y, "Deming", "jackknife", 1.3), own = ab(ownDeming(d4$x, d4$y, 1.3)))
out[["wdeming.neg"]] <- list(errorRatio = 1, jackknife = mc(d4$x, d4$y, "WDeming", "jackknife", 1))
for (lam in c(1, 0.8)) out[[paste0("wdeming.ratio", lam)]] <- list(errorRatio = lam, jackknife = mc(d2$x, d2$y, "WDeming", "jackknife", lam))

# ---- York reference: Gauss-Newton on the full problem
gnYork <- function(X, Y, sx, sy, r, start) {
  n <- length(X); th <- c(start, X)
  Linv <- lapply(1:n, function(i) solve(t(chol(matrix(c(sx[i]^2, r[i] * sx[i] * sy[i], r[i] * sx[i] * sy[i], sy[i]^2), 2)))))
  resJ <- function(th) {
    a <- th[1]; b <- th[2]; xi <- th[-(1:2)]; e <- numeric(2 * n); J <- matrix(0, 2 * n, n + 2)
    for (i in 1:n) {
      rows <- 2 * i - 1:0; rows <- rev(rows)
      raw <- c(X[i] - xi[i], Y[i] - a - b * xi[i])
      dr <- matrix(0, 2, n + 2); dr[1, 2 + i] <- -1; dr[2, 1] <- -1; dr[2, 2] <- -xi[i]; dr[2, 2 + i] <- -b
      e[rows] <- Linv[[i]] %*% raw; J[rows, ] <- Linv[[i]] %*% dr
    }
    list(e = e, J = J)
  }
  for (it in 1:200) {
    q <- resJ(th); step <- qr.solve(q$J, -q$e); th <- th + step
    if (max(abs(step) / pmax(1, abs(th))) < 1e-15) break
  }
  q <- resJ(th); C <- solve(crossprod(q$J))
  list(est = c(intercept = th[1], slope = th[2]), se = sqrt(diag(C)[1:2]), S = sum(q$e^2), it = it)
}
york <- function(X, Y, sx, sy, r) {
  n <- length(X); start <- coef(lm(Y ~ X)); f <- gnYork(X, Y, sx, sy, r, start)
  jk <- t(sapply(1:n, function(i) gnYork(X[-i], Y[-i], sx[-i], sy[-i], r[-i], f$est)$est))
  m <- colMeans(jk); jse <- sqrt((n - 1) / n * colSums(sweep(jk, 2, m)^2))
  list(est = ab(f$est), se = ab(f$se), S = f$S, mswd = f$S / (n - 2),
       jackknife = list(se = ab(jse), mean = ab(m)), iterations = f$it)
}
n3 <- length(d3$x)
out[["york.r0"]] <- york(d3$x, d3$y, d3$sx, d3$sy, rep(0, n3))
out[["york.r0"]]$demingPkg <- ab(coef(deming(y ~ x, data = data.frame(x = d3$x, y = d3$y), xstd = d3$sx, ystd = d3$sy)))
out[["york.r04"]] <- york(d3$x, d3$y, d3$sx, d3$sy, rep(0.4, n3))
out[["york.rvec"]] <- york(d3$x, d3$y, d3$sx, d3$sy, d3$r)
# Equal errors and r = 0: York equals orthogonal-type Deming with ratio sx^2 / sy^2.
eq <- york(d1$x, d1$y, rep(0.5, 40), rep(0.6, 40), rep(0, 40)); out[["york.equal"]] <- eq
out[["york.equal"]]$mcrDeming <- ab(mc(d1$x, d1$y, "Deming", "analytical", (0.5 / 0.6)^2)$est)

write(toJSON(list(note = "nls-6 Deming, weighted Deming, York references; simulated data (seeds 20261127-20261130)",
  data = list(d1 = d1, d2 = d2, d3 = d3, d4 = d4), qnorm975 = qnorm(0.975), cases = out), digits = I(17), auto_unbox = TRUE, pretty = FALSE),
  file.path(here, "refs-deming.json"))
