# R references for studentblock.mjs (run in test/): Rscript studentblock.R   (R 4.3.3, boot 1.3-30 tsboot, jsonlite).
# Writes refs-studentblock-r.json. Series drawn here (set.seed, AR(1), rounded to 3 decimals; stored in the file).
# Moving (endcorr = FALSE) and circular (endcorr = TRUE) blocks: tsboot(sim = "fixed") with R's own draws (first k l values used);
#   the statistic splits the resampled series into its k blocks of l and returns X* and the studentised T*
#   (Goetze and Kunsch 1996; centre and sigma^2 from all N candidate blocks, computed here in base R).
# Stationary: tsboot(sim = "geom") gives X* (block ends are not visible to a tsboot statistic, so T* is not compared);
#   its variance is checked against Politis and Romano (1994) Lemma 1 computed here.
# The engine's draws differ (xoshiro128**), so laws are compared by Monte Carlo: quantiles of T* with an
#   order-statistic SE from both runs, mean and variance of X* within 4 SE.
suppressMessages(library(boot)); library(jsonlite)
set.seed(20261119); Rn <- 199999L
ar1 <- function(n, phi) { e <- rnorm(n + 50); x <- numeric(n + 50); for (i in 2:(n + 50)) x[i] <- phi * x[i - 1] + e[i]; round(x[-(1:50)], 3) }
blocks <- function(x, l, circ) { n <- length(x); N <- if (circ) n else n - l + 1
  sapply(1:N, function(i) mean(x[((i - 1 + 0:(l - 1)) %% n) + 1])) }
qse <- function(t, p) { s <- sort(t[is.finite(t)]); R <- length(t); h <- 0.005
  (quantile(s, min(p + h, 1), names = FALSE) - quantile(s, max(p - h, 0), names = FALSE)) / (2 * h) * sqrt(p * (1 - p) / R) }
oq <- function(t, p) { s <- sort(t); R <- length(s); pos <- (R + 1) * p; k <- floor(pos)   # D&H eq. 5.8 (as boot's norm.inter)
  if (abs(pos - round(pos)) < 1e-9) return(s[round(pos)])
  s[k] + (qnorm(p) - qnorm(k / (R + 1))) / (qnorm((k + 1) / (R + 1)) - qnorm(k / (R + 1))) * (s[k + 1] - s[k]) }
lemma1 <- function(x, b) { n <- length(x); m <- mean(x); q <- 1 - 1 / b
  g <- sapply(0:(n - 1), function(h) sum((x[1:(n - h)] - m) * (x[(1 + h):n] - m)) / n)
  g[1] + 2 * sum(((1 - (1:(n - 1)) / n) * q^(1:(n - 1)) + ((1:(n - 1)) / n) * q^(n - (1:(n - 1)))) * g[-1]) }
cases <- list()
for (cs in list(list(id = "mov120", n = 120, phi = 0.5, l = 6, type = "moving"), list(id = "circ100", n = 100, phi = 0.3, l = 7, type = "circular"),
                list(id = "mov60", n = 60, phi = 0.6, l = 5, type = "moving"))) {
  x <- ar1(cs$n, cs$phi); n <- cs$n; l <- cs$l; circ <- cs$type == "circular"; k <- n %/% l; n1 <- k * l
  B <- blocks(x, l, circ); ctr <- mean(B); sigma2 <- l * mean((B - ctr)^2)
  st <- function(y) { b <- colMeans(matrix(y[1:n1], nrow = l));   # first k whole blocks (tsboot gives n values)
    m <- mean(b); s <- sqrt(l * mean((b - m)^2)); c(m, sqrt(n1) * (m - ctr) / s) }
  tb <- tsboot(x, st, R = Rn, l = l, sim = "fixed", endcorr = circ)
  T <- tb$t[, 2]; ps <- c(0.025, 0.05, 0.5, 0.95, 0.975)
  cases[[cs$id]] <- list(x = x, type = cs$type, blockLength = l, k = k, n1 = n1, center = ctr, sigma2 = sigma2, se = sqrt(sigma2 / n),
    probs = ps, quantiles = sapply(ps, function(p) oq(T, p)), quantileSe = sapply(ps, function(p) qse(T, p)),
    infinite = mean(!is.finite(T)), meanX = mean(tb$t[, 1]), varX = var(tb$t[, 1]), R = Rn,
    exactMeanX = ctr, exactVarX = sigma2 / n1)   # E* X* = Bbar and Var* X* = sigma^2 / n1 exactly for k blocks
}
xs <- ar1(150, 0.5); b <- 8
tg <- tsboot(xs, mean, R = Rn, l = b, sim = "geom", endcorr = TRUE)
stationary <- list(x = xs, blockLength = b, lemma1 = lemma1(xs, b), meanX = mean(tg$t), varX = var(tg$t[, 1]), R = Rn,
  varXse = sd((tg$t - mean(tg$t))^2) / sqrt(Rn))
write_json(list(made_by = paste0("R ", R.version$major, ".", R.version$minor, ", boot ", packageVersion("boot"), " tsboot (test/studentblock.R)"),
  cases = cases, stationary = stationary), "refs-studentblock-r.json", digits = NA, auto_unbox = TRUE)
