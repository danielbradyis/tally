# Cross-check numbers for results/ (items 1 and 2 of the 19 November cross-check brief):
#  1. Hodges-Lehmann intervals with ties: mannWhitney effect ci and paired wilcoxon effect ci against R wilcox.test
#     (conf.int = TRUE; asymptotic path, as R takes with ties), with coin's exact interval stored as information.
#  2. CMH exact (tables.mjs cmh, other.exact) against R mantelhaen.test(exact = TRUE).
# Run: Rscript xcheck_ranks_tables.R  (writes xcheck-ranks-tables.json beside it). R from Ubuntu's archive; R and coin are
# GPL and used only to compute numbers, no code is copied. The inputs are invented examples.
suppressMessages({ library(coin); library(jsonlite) })
here <- dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)))
set.seed(20261119)
hl <- list()
mw <- function(id, a, b) {   # engine effect = group 2 (b) minus group 1 (a)
  w <- suppressWarnings(wilcox.test(b, a, conf.int = TRUE))
  d <- data.frame(v = c(a, b), g = factor(rep(c("a", "b"), c(length(a), length(b))), levels = c("b", "a")))
  ce <- tryCatch(confint(wilcox_test(v ~ g, data = d, distribution = exact(), conf.int = TRUE))$conf.int, error = function(e) c(NA, NA))
  hl[[length(hl) + 1]] <<- list(id = id, kind = "mann_whitney", a = a, b = b, estimate = unname(w$estimate), ci = as.numeric(w$conf.int),
    achieved = attr(w$conf.int, "conf.level"), U = unname(w$statistic), p = w$p.value, coinExactCi = as.numeric(ce))
}
wx <- function(id, a, b) {   # paired: differences b - a
  w <- suppressWarnings(wilcox.test(b, a, paired = TRUE, conf.int = TRUE))
  hl[[length(hl) + 1]] <<- list(id = id, kind = "wilcoxon", a = a, b = b, estimate = unname(w$estimate), ci = as.numeric(w$conf.int),
    achieved = attr(w$conf.int, "conf.level"), V = unname(w$statistic), p = w$p.value)
}
mw("mw.ties.6.7", c(3, 4, 4, 5, 6, 6), c(5, 6, 6, 7, 7, 8, 9))
mw("mw.scores.12.10", sample(1:5, 12, TRUE), sample(2:6, 10, TRUE))
mw("mw.round.20.25", round(rnorm(20, 10, 2)), round(rnorm(25, 11, 2)))
mw("mw.round.60.55", round(rnorm(60, 5, 1), 1), round(rnorm(55, 5.3, 1), 1))
mw("mw.heavy.8.8", c(1, 1, 1, 2, 2, 3, 3, 3), c(2, 2, 3, 3, 3, 4, 4, 4))
wx("wx.ties.zeros.12", c(5, 6, 7, 5, 8, 6, 7, 9, 5, 6, 4, 7), c(6, 6, 8, 7, 8, 8, 7, 10, 6, 8, 6, 9))
wx("wx.scores.15", sample(1:5, 15, TRUE), sample(2:6, 15, TRUE))
r1 <- round(rnorm(30, 20, 3)); wx("wx.round.30", r1, r1 + round(rnorm(30, 1, 2)))
wx("wx.tied.diffs.9", c(10, 12, 11, 13, 10, 14, 12, 11, 13), c(11, 13, 12, 14, 12, 15, 13, 13, 15))

cmh <- list()
cm <- function(id, tabs) {   # tabs: list of 2x2 rows (group 2 first): rbind(c(yes2, no2), c(yes1, no1))
  arr <- array(unlist(lapply(tabs, as.numeric)), dim = c(2, 2, length(tabs)))   # arr[, , k] = tabs[[k]]
  m <- mantelhaen.test(arr, exact = TRUE)
  lo <- mantelhaen.test(arr, exact = TRUE, alternative = "less")$p.value
  hi <- mantelhaen.test(arr, exact = TRUE, alternative = "greater")$p.value
  # R finds the interval and the MLE with uniroot at its default tolerance (on the 1/OR scale for a large upper limit,
  # so up to about 1e-3 relative there). A second, tight solution from the conditional distribution written out
  # here (product of the strata's noncentral hypergeometric laws, convolved; uniroot tol 1e-13) is stored beside it.
  d <- Reduce(function(acc, t) { n1 <- sum(t[1, ]); m1 <- sum(t[, 1]); N <- sum(t); s <- max(0, n1 + m1 - N):min(n1, m1)
    w <- dhyper(s, m1, N - m1, n1); conv <- numeric(length(acc$p) + length(s) - 1)
    for (i in seq_along(acc$p)) conv[i:(i + length(s) - 1)] <- conv[i:(i + length(s) - 1)] + acc$p[i] * w
    list(lo = acc$lo + min(s), p = conv) }, tabs, list(lo = 0, p = 1))
  x <- sum(sapply(tabs, function(t) t[1, 1])); sup <- d$lo + seq_along(d$p) - 1
  pr <- function(psi) { lw <- log(d$p) + sup * log(psi); w <- exp(lw - max(lw)); w / sum(w) }
  upper <- function(psi) sum(pr(psi)[sup >= x]); lower <- function(psi) sum(pr(psi)[sup <= x])
  f <- function(g, lo, hi) uniroot(g, c(lo, hi), tol = 1e-13)$root
  lo95 <- if (x == min(sup)) 0 else exp(f(function(l) upper(exp(l)) - 0.025, -30, 30))
  hi95 <- if (x == max(sup)) Inf else exp(f(function(l) lower(exp(l)) - 0.025, -30, 30))
  mle <- if (x == min(sup)) 0 else if (x == max(sup)) Inf else exp(f(function(l) sum(sup * pr(exp(l))) - x, -30, 30))
  cmh[[length(cmh) + 1]] <<- list(id = id, tables = lapply(tabs, function(t) unname(lapply(1:2, function(i) t[i, ]))),
    p = m$p.value, pDoubled = min(1, 2 * min(lo, hi)), oddsRatio = unname(m$estimate), ci = as.numeric(m$conf.int),
    tight = list(oddsRatio = mle, ci = c(lo95, hi95)))
}
cm("cmh.3strata", list(rbind(c(8, 4), c(3, 9)), rbind(c(6, 6), c(4, 8)), rbind(c(10, 2), c(6, 6))))
cm("cmh.sparse.5", list(rbind(c(2, 1), c(0, 3)), rbind(c(1, 2), c(1, 2)), rbind(c(3, 0), c(1, 2)), rbind(c(0, 2), c(0, 3)), rbind(c(2, 2), c(1, 3))))
cm("cmh.zero.cell", list(rbind(c(5, 0), c(2, 3)), rbind(c(4, 1), c(1, 4))))
cm("cmh.null.4", list(rbind(c(5, 5), c(5, 5)), rbind(c(3, 7), c(4, 6)), rbind(c(6, 4), c(5, 5)), rbind(c(2, 8), c(3, 7))))
cm("cmh.large.2", list(rbind(c(40, 20), c(25, 35)), rbind(c(30, 30), c(20, 40))))
writeLines(toJSON(list(meta = list(r = R.version.string, coin = as.character(packageVersion("coin")), made = "2026-11-19"), hl = hl, cmh = cmh),
  auto_unbox = TRUE, digits = NA, na = "null", pretty = TRUE), file.path(here, "xcheck-ranks-tables.json"))
