# Reference values for nls-7: Passing-Bablok regression. Run: R_LIBS=<lib> Rscript make-pb-refs.R
# (R 4.3.3; mcr 1.3.3.1, jsonlite). Data: simulated here from fixed seeds (no package or published data sets).
# References: mcr mcreg "PaBa" (both slope measures; analytical = the rank intervals of Passing and Bablok 1983),
# mcreg "PBequi" point estimates, mcr calcCUSUM (max |cusum|), mcreg bootstrap "quantile" intervals (the index
# matrix replayed from the same seed is stored, so the engine refits on the same resamples), and the
# asymptotic Kolmogorov tail from R's own C_pKS2 (as ks.test).
suppressMessages({ library(jsonlite); library(mcr) })
here <- dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)))
mk <- function(seed, n, neg = FALSE, step = 0) {
  set.seed(seed); t <- runif(n, 1, 10)
  x <- t + rnorm(n, 0, 0.3); y <- 0.2 + 1.1 * t + rnorm(n, 0, 0.3)
  if (neg) y <- 20 - y
  if (step > 0) { x <- round(x / step) * step; y <- round(y / step) * step }
  list(x = x, y = y)
}
data <- list(p40 = mk(20261201, 40), p41 = mk(20261202, 41), tie = mk(20261203, 60, step = 0.5),
  neg = mk(20261204, 35, neg = TRUE), big = mk(20261205, 5000), curve = (function() { set.seed(20261206); t <- runif(50, 1, 10)
    list(x = t + rnorm(50, 0, 0.1), y = 0.15 * t^2 + rnorm(50, 0, 0.1)) })())
coefs <- function(r) { p <- r@para; list(est = list(intercept = p[1, 1], slope = p[2, 1]),
  lo = list(intercept = p[1, 3], slope = p[2, 3]), hi = list(intercept = p[1, 4], slope = p[2, 4])) }
fin <- function(v) if (is.finite(v)) v else if (v > 0) "Inf" else "-Inf"
# Own brute-force Passing-Bablok 1983 in base R (written from the paper, all slopes sorted): the published
# integer rank rule M1 = round((N - C)/2), limits S(M1 + K) and S(N - M1 + 1 + K) (tangent measure).
ownPB <- function(x, y, alpha) {
  n <- length(x); sg <- if (cor(x, y, method = "kendall") < 0) -1 else 1; y <- sg * y; s <- c()
  for (i in 1:(n - 1)) for (j in (i + 1):n) { dx <- mcr:::calcDiff(x[j], x[i]); dy <- mcr:::calcDiff(y[j], y[i])
    if (dx != 0) s <- c(s, dy / dx) else if (dy != 0) s <- c(s, Inf) }
  s <- sort(s[atan(s) != -pi / 4]); N <- length(s); K <- sum(s < -1)
  b <- if (N %% 2) s[(N + 1) / 2 + K] else (s[N / 2 + K] + s[N / 2 + 1 + K]) / 2
  C <- qnorm(1 - alpha / 2) * sqrt(n * (n - 1) * (2 * n + 5) / 18); M1 <- round((N - C) / 2)
  lo <- s[M1 + K]; hi <- s[N - M1 + 1 + K]; alo <- median(y - hi * x); ahi <- median(y - lo * x)
  if (sg < 0) { t <- lo; lo <- -hi; hi <- -t; t <- alo; alo <- -ahi; ahi <- -t }
  list(est = list(intercept = sg * median(y - b * x), slope = sg * b), lo = list(intercept = alo, slope = lo), hi = list(intercept = ahi, slope = hi))
}
cases <- list()
for (nm in names(data)) for (m in c("tangent", "radian")) for (a in c(0.05, 0.1)) {
  if (nm == "big" && (m == "radian" || a == 0.1)) next
  d <- data[[nm]]; r <- mcreg(d$x, d$y, method.reg = "PaBa", method.ci = "analytical", slope.measure = m, alpha = a)
  cu <- calcCUSUM(r); H <- cu$max.cusum / sqrt(cu$nPos + cu$nNeg)
  cases[[paste(nm, m, a, sep = ".")]] <- c(list(data = nm, slopeMeasure = m, level = 1 - a,
    published = if (m == "tangent" && nm != "big") ownPB(d$x, d$y, a) else NULL,
    cusum = list(max = cu$max.cusum, nPos = cu$nPos, nNeg = cu$nNeg, H = H, p = 1 - .Call(stats:::C_pKS2, H, 1e-9))), rapply(coefs(r), fin, how = "replace"))
}
equi <- list()
for (nm in c("p40", "p41", "tie", "neg")) for (m in c("tangent", "radian")) {
  d <- data[[nm]]; r <- mcreg(d$x, d$y, method.reg = "PBequi", method.ci = "analytical", slope.measure = m)
  equi[[paste(nm, m, sep = ".")]] <- list(data = nm, slopeMeasure = m, est = coefs(r)$est)
  # scale invariance: y times 1000
  r2 <- mcreg(d$x, 1000 * d$y, method.reg = "PBequi", method.ci = "analytical", slope.measure = m)
  equi[[paste(nm, m, "y1000", sep = ".")]] <- list(data = nm, slopeMeasure = m, yScale = 1000, est = coefs(r2)$est)
}
# Bootstrap: mcreg quantile intervals with rng.seed; the same seed replayed gives the resample indices.
boot <- list()
for (nm in c("p40", "neg")) {
  d <- data[[nm]]; n <- length(d$x); B <- 199
  r <- mcreg(d$x, d$y, method.reg = "PaBa", method.ci = "bootstrap", method.bootstrap.ci = "quantile",
    nsamples = B, rng.seed = 7, slope.measure = "tangent")
  set.seed(7, kind = "Mersenne-Twister"); idx <- t(sapply(1:B, function(i) sample(1:n, size = n, replace = TRUE))) - 1
  boot[[nm]] <- c(list(data = nm, B = B, indices = idx), coefs(r))
}
write_json(list(generated = "make-pb-refs.R, R 4.3.3, mcr 1.3.3.1", data = data, cases = cases, equi = equi, boot = boot),
  file.path(here, "refs-pb.json"), digits = NA, auto_unbox = TRUE, pretty = FALSE)
