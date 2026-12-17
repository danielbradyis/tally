# Reference values for bfda.mjs (run in test/): R BayesFactor ttest.tstat (JZS two-sample BF10) on a grid,
# and fixed-N BFDA rates computed exactly from the noncentral t (pt with ncp) at cut-offs found by uniroot.
suppressMessages(library(BayesFactor)); library(jsonlite)
r <- sqrt(2) / 2
bf <- function(t, n1, n2, rs = r) exp(ttest.tstat(t, n1, n2, rscale = rs)$bf)
grid <- list()
for (n in list(c(5, 5), c(12, 30), c(20, 20), c(100, 100), c(250, 250), c(40, 37)))
  for (t in c(0, 0.3, 1, 2.1, 3.5, 6)) for (rs in c(r, 1))
    grid[[length(grid) + 1]] <- list(t = t, n1 = n[1], n2 = n[2], r = rs, bf10 = bf(t, n[1], n[2], rs))
large <- list()
for (n in c(20, 250)) for (t in c(10, 20, 30)) large[[length(large) + 1]] <- list(t = t, n = n, logbf10 = ttest.tstat(t, n, n, rscale = r)$bf)
fixed <- list()
for (n in c(50, 150)) for (delta in c(0, 0.5)) {
  tH1 <- uniroot(function(t) log(bf(t, n, n)) - log(10), c(0, 20), tol = 1e-13)$root
  tH0 <- if (bf(0, n, n) <= 1 / 6) uniroot(function(t) log(bf(t, n, n)) - log(1 / 6), c(0, 20), tol = 1e-13)$root else NA
  df <- 2 * n - 2; ncp <- delta * sqrt(n / 2)
  pH1 <- pt(tH1, df, ncp, lower.tail = FALSE) + pt(-tH1, df, ncp)
  pH0 <- if (is.na(tH0)) 0 else pt(tH0, df, ncp) - pt(-tH0, df, ncp)
  fixed[[length(fixed) + 1]] <- list(n = n, delta = delta, tH1 = tH1, tH0 = if (is.na(tH0)) NULL else tH0, h1Evidence = pH1, h0Evidence = pH0)
}
write_json(list(made_by = paste0("R ", R.version$major, ".", R.version$minor, ", BayesFactor ", packageVersion("BayesFactor"), " (test/bfda.R)"),
  grid = grid, large = large, fixed = fixed), "refs-bfda.json", digits = NA, auto_unbox = TRUE)
