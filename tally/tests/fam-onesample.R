# R references for the one-sample family (job fam-2, 29 Nov 2026; source/web/families/onesample.js and
# tests/fam-onesample.test.mjs): the one-sample t-test, the one-sample t-test on log values and the Wilcoxon signed-rank test
# against a value, on five data sets (one with a missing value, left out whole; one with ties and values equal to the reference
# value; one so small that the exact Hodges-Lehmann interval cannot reach 95%).
# Run: TALLY_ROOT=/path/to/repo Rscript tally/tests/fam-onesample.R   (TALLY_ROOT: the folder that holds tally/, default /workspace)
# It writes tally/tests/refs-fam-onesample.json. Packages: exactRankTests (the exact signed-rank P with ties, Streitberg-Roehmel, as
# engine/ranks/test/make_r_reference.R) and jsonlite. R is GPL: used here only to compute reference numbers; no R code is copied into Tally.
suppressMessages({ library(exactRankTests); library(jsonlite) })
root <- Sys.getenv("TALLY_ROOT", "/workspace")
sets <- list(
  list(id = "weight", name = "Body weight (g)", cells = c("24.1", "25.3", "26.1", "", "27.7", "28.3", "29.6", "30.6", "23.2", "26.8"), ref = 25),
  list(id = "glucose", name = "Glucose (mmol/L)", cells = c("5.8", "6.4", "7.1", "6.9", "7.7", "6.2", "8.1", "7.4", "6.6", "7.9", "6.8", "7.2"), ref = 5.5),
  list(id = "fold", name = "Fold change", cells = c("1.12", "0.95", "1.31", "1.08", "1.22", "1.18"), ref = 1),
  list(id = "score", name = "Score", cells = c("3", "4", "4", "5", "2", "3", "4", "6", "5", "4", "3", "4", "5", "2", "4"), ref = 4),
  list(id = "small", name = "Ratio", cells = c("1.3", "1.6", "1.1", "1.9", "1.4"), ref = 1)
)
dbl <- function(lo, hi) min(1, 2 * min(lo, hi))
# Hedges' g for one sample: (mean - value) / SD times the exact J, its interval the noncentral-t limits of t times J / sqrt(n)
hedges <- function(x, mu) {
  n <- length(x); df <- n - 1; t <- (mean(x) - mu) / (sd(x) / sqrt(n))
  J <- exp(lgamma(df / 2) - log(sqrt(df / 2)) - lgamma((df - 1) / 2))
  f <- function(p) uniroot(function(ncp) pt(t, df, ncp) - p, c(t - 50, t + 50), tol = 1e-13)$root
  list(g = (mean(x) - mu) / sd(x) * J, lo = f(0.975) * J / sqrt(n), hi = f(0.025) * J / sqrt(n))
}
# The Hodges-Lehmann estimate and interval of the differences d from the value, zeros dropped (Wilcoxon's rule):
#  - the estimate: the median of the Walsh averages (every (d_i + d_j) / 2, i <= j), by its definition;
#  - without ties or zeros (exact): the order statistics of the Walsh averages that R's wilcox.test takes (qsignrank), and the level
#    they achieve, 1 - 2 psignrank(qu - 1, n), which wilcox.test does not return;
#  - with ties or zeros (normal): R's wilcox.test finds each limit with uniroot (tol 1e-4) on its step function (the tie-corrected z with
#    the continuity correction); here the step is found exactly, the Walsh average where that same function crosses the normal quantile,
#    so the limits are checked to 1e-6 (rCi keeps R's own uniroot limits, which agree to 2e-4).
hodges <- function(d, conf = 0.95) {
  d <- d[d != 0]; n <- length(d)
  walsh <- outer(d, d, "+")[upper.tri(diag(n), diag = TRUE)] / 2
  est <- median(walsh)
  if (!any(duplicated(abs(d))) && n < 50) {
    qu <- qsignrank((1 - conf) / 2, n); if (qu == 0) qu <- 1
    w <- sort(walsh); ql <- n * (n + 1) / 2 - qu
    return(list(estimate = est, ci = c(w[qu], w[ql + 1]), achieved = 1 - 2 * psignrank(trunc(qu) - 1, n), method = "exact"))
  }
  wd <- function(s, zq) { xd <- d - s; xd <- xd[xd != 0]; nx <- length(xd); dr <- rank(abs(xd)); zd <- sum(dr[xd > 0]) - nx * (nx + 1) / 4
    nt <- table(dr); sg <- sqrt(nx * (nx + 1) * (2 * nx + 1) / 24 - sum(nt^3 - nt) / 48); (zd - sign(zd) * 0.5) / sg - zq }
  w <- sort(unique(walsh)); mids <- c(w[1] - 1, (head(w, -1) + tail(w, -1)) / 2, w[length(w)] + 1)
  cross <- function(zq) { f <- sapply(mids, wd, zq = zq); w[which(f[-length(f)] > 0 & f[-1] <= 0)[1]] }
  list(estimate = est, ci = c(cross(qnorm(1 - (1 - conf) / 2)), cross(qnorm((1 - conf) / 2))), achieved = conf, method = "normal")
}
tt <- function(x, mu) {
  w <- t.test(x, mu = mu); h <- hedges(x, mu)
  list(n = length(x), mean = mean(x), sd = sd(x), estimate = unname(mean(x) - mu), ci = as.numeric(w$conf.int) - mu, t = unname(w$statistic), df = unname(w$parameter), p = w$p.value,
       g = h$g, gci = c(h$lo, h$hi))
}
out <- lapply(sets, function(s) {
  x <- as.numeric(s$cells[s$cells != ""]); mu <- s$ref
  one <- tt(x, mu)
  lg <- tt(log(x), log(mu))
  lg$geometricMean <- exp(mean(log(x))); lg$ratio <- exp(lg$estimate); lg$ratioCi <- exp(lg$ci)
  d <- x - mu
  w <- suppressWarnings(wilcox.test(d, conf.int = TRUE))   # the shift from the value: exact without ties or zeros, else R's normal interval
  hl <- hodges(d)
  lo <- wilcox.exact(x, mu = mu, alternative = "less", exact = TRUE)$p.value
  hi <- wilcox.exact(x, mu = mu, alternative = "greater", exact = TRUE)$p.value
  wil <- list(n = sum(d != 0), zeros = sum(d == 0), V = unname(w$statistic), p = dbl(lo, hi), median = median(x),
              estimate = hl$estimate, ci = hl$ci, achieved = hl$achieved, method = hl$method, rCi = as.numeric(w$conf.int))
  list(id = s$id, name = s$name, cells = s$cells, ref = mu, missing = sum(s$cells == ""), onesample = one, logonesample = lg, wilcoxon1 = wil)
})
meta <- list(r = R.version.string, exactRankTests = as.character(packageVersion("exactRankTests")), jsonlite = as.character(packageVersion("jsonlite")), made = "2026-11-29")
writeLines(toJSON(list(meta = meta, sets = out), auto_unbox = TRUE, digits = NA, pretty = TRUE), file.path(root, "tally", "tests", "refs-fam-onesample.json"))
