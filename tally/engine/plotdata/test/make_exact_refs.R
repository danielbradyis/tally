# References for the exact Bland-Altman limit intervals (Carkeet 2015) and exact Spearman P (19 November 2026).
# R 4.3.3 (stats: qt with ncp, qnorm, cor.test exact = TRUE), jsonlite. Synthetic data from fixed seeds only.
# Run in test/:  R_LIBS=/tmp/Rlib Rscript make_exact_refs.R   (writes exact-refs.json; numbers only)
library(jsonlite)
out <- list(versions = list(R = R.version.string))

# Bland-Altman: limits mean +- z s; exact interval of each limit from the noncentral t quantiles
# (df n - 1, noncentrality z sqrt(n)), computed here with R's qt, independent of Boost.
ba <- list()
cases <- list(c(3, 0.95, 0), c(5, 0.95, 0), c(10, 0.95, 0), c(25, 0.95, 0), c(25, 0.90, 0), c(60, 0.99, 0),
              c(200, 0.95, 0), c(40, 0.95, 1))
for (i in seq_along(cases)) {
  n <- cases[[i]][1]; lev <- cases[[i]][2]; lg <- cases[[i]][3] == 1
  set.seed(100 + i)
  a <- round(rnorm(n, 50, 10), 3); b <- round(a + rnorm(n, 0.8, 2.5), 3)
  if (lg) { a <- round(exp(rnorm(n, 3, 0.5)), 4); b <- round(a * exp(rnorm(n, 0.05, 0.1)), 4) }
  d <- if (lg) log(a) - log(b) else a - b
  md <- mean(d); s <- sd(d); z <- qnorm(1 - (1 - lev) / 2); al <- 1 - (1 - lev) / 2
  q <- qt(c(1 - al, al), n - 1, ncp = z * sqrt(n)); w <- s / sqrt(n)
  ba[[i]] <- list(a = a, b = b, level = lev, log = lg, meanDiff = md, sd = s,
                  limits = c(md - z * s, md + z * s),
                  ciLower = c(md - w * q[2], md - w * q[1]), ciUpper = c(md + w * q[1], md + w * q[2]))
}
out$ba <- ba

# Spearman, no ties: cor.test(method = "spearman", exact = TRUE). R uses the exact distribution for n <= 9
# and the Edgeworth series (AS 89) up to n 1289, the t approximation above.
sp <- list()
k <- 0
for (n in c(3, 4, 5, 6, 7, 8, 9, 10, 11, 14, 20, 30, 50, 120, 400)) {
  for (r in 1:2) {
    set.seed(1000 * n + r)
    x <- sample(n); y <- if (r == 1) sample(n) else order(order(x + rnorm(n, 0, n / 4)))
    ct <- suppressWarnings(cor.test(x, y, method = "spearman", exact = TRUE))
    k <- k + 1; sp[[k]] <- list(x = x, y = y, rho = unname(ct$estimate), p = ct$p.value, S = unname(ct$statistic))
  }
}
for (n in 3:9) { # rho = 1 and rho = -1
  x <- 1:n
  for (y in list(1:n, n:1)) {
    ct <- cor.test(x, y, method = "spearman", exact = TRUE)
    k <- k + 1; sp[[k]] <- list(x = x, y = y, rho = unname(ct$estimate), p = ct$p.value, S = unname(ct$statistic))
  }
}
out$spearman <- sp

# Spearman with ties, n <= 9: the exact permutation P over all n! orders of the y values, by brute force in R
# (own enumeration below; R's cor.test gives no exact P with ties). Two-sided: 2 x the smaller tail, capped at 1.
perms <- function(v) { if (length(v) <= 1) return(list(v)); o <- list()
  for (i in seq_along(v)) for (p in perms(v[-i])) o[[length(o) + 1]] <- c(v[i], p); o }
tied <- list()
for (i in 1:8) {
  set.seed(500 + i); n <- c(3, 4, 5, 6, 7, 8, 9, 9)[i]
  x <- sample(1:max(2, n - 2), n, replace = TRUE); y <- sample(1:max(2, n - 1), n, replace = TRUE)
  if (i == 8) { x <- c(1, 2, 2, 3, 4, 5, 6, 7, 8); y <- c(1, 2, 2, 3, 4, 5, 6, 7, 8) } # rho = 1 with ties
  if (length(unique(x)) < 2 || length(unique(y)) < 2) { x[1] <- 0; y[1] <- 0 }
  rx <- rank(x); ry <- rank(y); rho <- cor(rx, ry)
  vals <- vapply(perms(seq_len(n)), function(p) cor(rx, ry[p]), 0)
  e <- 1e-9
  p <- min(1, 2 * min(mean(vals <= rho + e), mean(vals >= rho - e)))
  tied[[i]] <- list(x = x, y = y, rho = rho, p = p)
}
out$spearmanTies <- tied
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE), "exact-refs.json")
