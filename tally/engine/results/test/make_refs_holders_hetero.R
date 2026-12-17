# Reference numbers for results/mixed.mjs `holders` when the holder counts differ (Welch's t on holder means).
# Run from tally/engine/results/test:  Rscript make_refs_holders_hetero.R   -> refs-holders-hetero.json
# R 4.3.3 (Ubuntu apt), stats::t.test (Welch) on the plain mean of each holder; jsonlite. Invented data (seeded).
suppressMessages(library(jsonlite))
make <- function(seed, nh, sdh, lo, hi) {
  set.seed(seed); g <- rep(c("ctrl", "drug"), nh); sz <- sample(lo:hi, sum(nh), TRUE)
  d <- data.frame(h = rep(paste0("v", seq_len(sum(nh))), sz), g = rep(g, sz), stringsAsFactors = FALSE)
  u <- rnorm(sum(nh), 0, rep(sdh, nh)); d$y <- round(exp(2 + 0.3 * (d$g == "drug") + rep(u, sz) + rnorm(nrow(d), 0, 0.4)), 4); d
}
refs <- function(d, log = FALSE) {
  d$yy <- if (log) base::log(d$y) else d$y
  hm <- aggregate(yy ~ h + g, d, mean); a <- hm$yy[hm$g == "ctrl"]; b <- hm$yy[hm$g == "drug"]
  t <- t.test(b, a)   # Welch; drug minus ctrl
  list(estimate = unname(t$estimate[1] - t$estimate[2]), se = unname(t$stderr), t = unname(t$statistic), df = unname(t$parameter), p = t$p.value, ci = as.numeric(t$conf.int),
       means = c(mean(a), mean(b)), sds = c(sd(a), sd(b)), holders = c(length(a), length(b)))
}
one <- function(d) list(data = list(y = d$y, g = d$g, h = d$h), ref = refs(d), refLog = refs(d, TRUE))
out <- list(made = "make_refs_holders_hetero.R", R = R.version.string,
  H1 = one(make(31, c(5, 10), c(0.6, 0.15), 2, 6)),    # fewer holders, larger holder spread; unequal units a holder
  H2 = one(make(32, c(9, 4), c(0.2, 0.5), 4, 4)),      # the first group has more holders; 4 units a holder
  H3 = one(make(33, c(2, 3), c(0.4, 0.4), 1, 3)))      # the smallest design that is analysed; holders of one unit
writeLines(toJSON(out, digits = 15, auto_unbox = TRUE), "refs-holders-hetero.json")
