# Makes refs.json: reference numbers for tally/engine/resampling from R (numbers only).
# Run: Rscript refs.R   (R 4.3.3, boot 1.3-30, jsonlite). boot is GPL: no code is copied, only its output.
# The permutation and wild cluster cases are brute force in base R (every rearrangement or every
# weight vector refitted with lm.fit), so they share no shortcut with the JavaScript.
library(boot); library(jsonlite)
set.seed(20261118)
out <- list(made_by = "refs.R", versions = list(R = R.version.string, boot = as.character(packageVersion("boot"))), cases = list())
add <- function(case) out$cases[[length(out$cases) + 1]] <<- case
ci <- function(b, conf, L, stud = TRUE) {
  r <- boot.ci(b, conf = conf, type = c("perc", "basic", "bca", if (stud) "stud"), L = L)
  x <- list(percentile = r$percent[4:5], basic = r$basic[4:5], bca = r$bca[4:5])
  if (stud) x$studentised <- r$student[4:5]
  x
}

# 1. One sample, skewed: the mean, with its variance for the studentised interval.
x <- round(rexp(25, 1 / 3), 3)
stat <- function(d, i) c(mean(d[i]), var(d[i]) / length(i))
b <- boot(x, stat, R = 999)
L <- empinf(b, index = 1, type = "jack")
add(list(id = "boot.mean.1", x = x, t0 = b$t0, t = b$t[, 1], v = b$t[, 2], acc = sum(L^3) / (6 * sum(L^2)^1.5),
         ci95 = ci(b, 0.95, L), ci90 = ci(b, 0.90, L), ci99 = ci(b, 0.99, L)))
big <- boot(x, function(d, i) mean(d[i]), R = 199999)
q <- quantile(big$t, c(0.025, 0.975), type = 6); dn <- density(big$t)
add(list(id = "boot.mean.mc", x = x, seExact = sqrt((length(x) - 1) / length(x) * var(x) / length(x)), R = 199999,
         percentile = unname(q), densityAt = approx(dn$x, dn$y, q)$y))

# 2. Correlation of two columns (BCa with a strongly non-zero acceleration).
u <- round(rnorm(20), 3); w <- round(0.7 * u + rnorm(20, 0, 0.6) + (u > 1) * 1.5, 3)
d2 <- cbind(u, w)
b <- boot(d2, function(d, i) cor(d[i, 1], d[i, 2]), R = 1999)
L <- empinf(b, type = "jack")
add(list(id = "boot.cor.1", u = u, w = w, t0 = b$t0, t = b$t[, 1], acc = sum(L^3) / (6 * sum(L^2)^1.5),
         ci95 = ci(b, 0.95, L, FALSE), ci90 = ci(b, 0.90, L, FALSE)))

# 3. Stratified, equal strata (12 and 12): difference of means.
g <- rep(c("a", "b"), each = 12); y <- round(c(rgamma(12, 2, 1), rgamma(12, 3, 1)), 3)
sd <- function(d, i) mean(d[i][g[i] == "b"]) - mean(d[i][g[i] == "a"])
b <- boot(y, sd, R = 999, strata = factor(g))
L <- empinf(b, type = "jack", strata = factor(g))
add(list(id = "boot.strata.equal", g = g, y = y, t0 = b$t0, t = b$t[, 1], acc = sum(L^3) / (6 * sum(L^2)^1.5), ci95 = ci(b, 0.95, L, FALSE)))

# 4. Stratified, unequal strata (8 and 17). Percentile and basic from boot.ci. The acceleration is
# the stratified formula of Davison and Hinkley written out here by hand; boot's own bca.ci uses
# the one-sample formula on the same jackknife values, so its BCa limits are not a reference here.
g <- rep(c("a", "b"), c(8, 17)); y <- round(c(rgamma(8, 2, 1), rgamma(17, 3, 1)), 3)
sd <- function(d, i) mean(d[i][g[i] == "b"]) - mean(d[i][g[i] == "a"])
b <- boot(y, sd, R = 999, strata = factor(g))
t0 <- b$t0; ns <- c(a = 8, b = 17)
l <- sapply(seq_along(y), function(i) (ns[g[i]] - 1) * (t0 - sd(y, setdiff(seq_along(y), i))))
num <- sum(tapply(l^3, g, sum) / ns^3); den <- sum(tapply(l^2, g, sum) / ns^2)
r <- boot.ci(b, conf = 0.95, type = c("perc", "basic"))
add(list(id = "boot.strata.unequal", g = g, y = y, t0 = t0, t = b$t[, 1], accStratified = num / (6 * den^1.5),
         accBootOneSample = sum(l^3) / (6 * sum(l^2)^1.5), ci95 = list(percentile = r$percent[4:5], basic = r$basic[4:5])))

# 5. Cluster bootstrap: 9 clusters of 2 to 6 rows, ratio of two column totals. boot is run on the
# clusters (one row per cluster of sums), which is the same resampling.
cl <- rep(1:9, c(3, 5, 2, 6, 4, 3, 5, 2, 4)); a <- round(rgamma(length(cl), 4, 1) + cl / 3, 3); bb <- round(rgamma(length(cl), 6, 1), 3)
sums <- cbind(tapply(a, cl, sum), tapply(bb, cl, sum))
b <- boot(sums, function(d, i) sum(d[i, 1]) / sum(d[i, 2]), R = 999)
L <- empinf(b, type = "jack")
add(list(id = "boot.cluster.1", cluster = cl, a = a, b = bb, t0 = b$t0, t = b$t[, 1], acc = sum(L^3) / (6 * sum(L^2)^1.5), ci95 = ci(b, 0.95, L, FALSE)))

# 6. Permutation, two samples, exact by combn (6 and 7: 1,716 relabellings), ties in the data.
px <- c(12.1, 9.4, 15.2, 11.0, 13.3, 9.4); py <- c(8.2, 9.4, 7.7, 10.1, 6.9, 11.0, 8.8)
pool <- c(px, py); cmb <- combn(13, 6)
md <- apply(cmb, 2, function(i) mean(pool[i]) - mean(pool[-i])); obs <- mean(px) - mean(py)
med <- apply(cmb, 2, function(i) median(pool[i]) - median(pool[-i])); obsMed <- median(px) - median(py)
tol <- 1e-9
add(list(id = "perm.two.1", x = px, y = py, total = ncol(cmb), statistic = obs,
         countTwoSided = sum(abs(md) >= abs(obs) - tol), countGreater = sum(md >= obs - tol), countLess = sum(md <= obs + tol),
         median = list(statistic = obsMed, countTwoSided = sum(abs(med) >= abs(obsMed) - tol))))
# 7. Paired sign flips, exact (10 pairs: 1,024 patterns), one zero and a tie.
dd <- c(1.2, -0.4, 2.1, 0.9, 0, 1.5, -0.4, 0.7, 1.1, 0.3)
sg <- as.matrix(expand.grid(rep(list(c(1, -1)), 10))); ms <- as.vector(sg %*% dd) / 10; o <- mean(dd)
add(list(id = "perm.sign.1", d = dd, total = nrow(sg), statistic = o,
         countTwoSided = sum(abs(ms) >= abs(o) - tol), countGreater = sum(ms >= o - tol), countLess = sum(ms <= o + tol)))

# 8. Wild cluster restricted bootstrap by brute force: each weight vector builds y*, lm.fit refits it,
# CR1 is computed from the refit. A factor and a covariate, unequal clusters.
cr1t <- function(X, y, cl, cvec, r) {
  ft <- lm.fit(X, y); bh <- ft$coefficients; A <- solve(crossprod(X)); G <- length(unique(cl)); N <- nrow(X); K <- ncol(X)
  meat <- matrix(0, K, K)
  for (g in unique(cl)) { s <- crossprod(X[cl == g, , drop = FALSE], ft$residuals[cl == g]); meat <- meat + s %*% t(s) }
  V <- G / (G - 1) * (N - 1) / (N - K) * A %*% meat %*% A
  c(est = sum(cvec * bh), se = sqrt(drop(t(cvec) %*% V %*% cvec)), t = (sum(cvec * bh) - r) / sqrt(drop(t(cvec) %*% V %*% cvec)))
}
wcb <- function(X, y, cl, cvec, r, W) {
  A <- solve(crossprod(X)); bh <- drop(A %*% crossprod(X, y))
  bt <- bh - drop(A %*% cvec) * (sum(cvec * bh) - r) / drop(t(cvec) %*% A %*% cvec)
  fit0 <- drop(X %*% bt); u <- y - fit0; o <- cr1t(X, y, cl, cvec, r)
  ts <- apply(W, 1, function(w) cr1t(X, fit0 + w[cl] * u, cl, cvec, r)["t"])
  rel <- 1e-9 * pmax(abs(ts), abs(o["t"]))
  list(est = unname(o["est"]), se = unname(o["se"]), t = unname(o["t"]), draws = nrow(W),
       countGreater = sum(abs(ts) - abs(o["t"]) > rel), countGreaterOrEqual = sum(abs(ts) - abs(o["t"]) >= -rel))
}
mk <- function(sizes, treated) {
  cl <- rep(seq_along(sizes), sizes); n <- length(cl)
  tr <- as.numeric(cl %in% treated); xx <- round(rnorm(n), 3); ff <- sample(c("p", "q", "r"), n, TRUE)
  y <- round(0.6 * tr + 0.4 * xx + (ff == "q") * 0.3 + rnorm(length(sizes))[cl] * 0.8 + rnorm(n), 3)
  list(cluster = cl, treat = tr, x = xx, f = ff, y = y)
}
d <- mk(c(4, 9, 6, 12, 5, 7, 3, 10, 8, 6, 5, 11, 7), c(1, 3, 4, 8, 11))
X <- cbind(1, d$treat, d$x, d$f == "q", d$f == "r")
W <- as.matrix(expand.grid(rep(list(c(-1, 1)), 13)))
add(c(list(id = "wcb.rad13", data = d, model = "y ~ treat + x + f", names = c("(Intercept)", "treat", "x", "fq", "fr")),
      list(tests = list(
        c(list(c = c(0, 1, 0, 0, 0), r = 0), wcb(X, d$y, d$cluster, c(0, 1, 0, 0, 0), 0, W)),
        c(list(c = c(0, 1, 0, 0, 0), r = 0.35), wcb(X, d$y, d$cluster, c(0, 1, 0, 0, 0), 0.35, W)),
        c(list(c = c(0, 1, 0, 0, 0), r = -0.5), wcb(X, d$y, d$cluster, c(0, 1, 0, 0, 0), -0.5, W)),
        c(list(c = c(0, 0, 0, 1, -1), r = 0), wcb(X, d$y, d$cluster, c(0, 0, 0, 1, -1), 0, W)),
        c(list(c = c(0, 1, -2, 0, 0), r = 0.1), wcb(X, d$y, d$cluster, c(0, 1, -2, 0, 0), 0.1, W))))))
d <- mk(c(6, 9, 5, 12, 7, 8), c(2, 4, 5))
X <- cbind(1, d$treat, d$x)
pts <- c(-sqrt(1.5), -1, -sqrt(0.5), sqrt(0.5), 1, sqrt(1.5))
W <- as.matrix(expand.grid(rep(list(pts), 6)))
add(c(list(id = "wcb.webb6", data = d, model = "y ~ treat + x", names = c("(Intercept)", "treat", "x")),
      list(tests = list(
        c(list(c = c(0, 1, 0), r = 0), wcb(X, d$y, d$cluster, c(0, 1, 0), 0, W)),
        c(list(c = c(0, 0, 1), r = 0.2), wcb(X, d$y, d$cluster, c(0, 0, 1), 0.2, W))))))
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA), "refs.json")
