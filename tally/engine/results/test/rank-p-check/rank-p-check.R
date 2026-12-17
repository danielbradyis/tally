# Rank P check, 19 November 2026: engine (results/index.mjs) against tester analyse.js (stats.js) on the three
# tester datasets whose P differed. Data are Tally's own synthetic sets (tools/session-tester/test/fixtures/analyse-cases.json).
# Run: R_LIBS=/tmp/Rlib Rscript rank-p-check.R > rank-p-check.out   (R 4.3.3, coin, exactRankTests)
suppressMessages({ library(coin); library(exactRankTests) })
options(digits = 10)
# exact conditional (ties kept, doubled midranks), two-sided = twice the smaller tail, capped at 1 (spec TA-G1-16, TA-G1-17)
exact2 <- function(x, y) {
  r <- round(2 * rank(c(x, y))); m <- length(x); w <- sum(r[1:m]); S <- sum(r)
  f <- matrix(0, m + 1, S + 1); f[1, 1] <- 1            # f[k+1, s+1] = number of k-subsets with sum s
  for (v in r) for (k in m:1) f[k + 1, (v + 1):(S + 1)] <- f[k + 1, (v + 1):(S + 1)] + f[k, 1:(S + 1 - v)]
  d <- f[m + 1, ] / sum(f[m + 1, ]); s <- 0:S
  min(1, 2 * min(sum(d[s <= w]), sum(d[s >= w])))
}
run <- function(name, x, y, engine, analyse) {   # x = group whose U is reported (treated / treated-first order)
  g <- factor(rep(c("x", "y"), c(length(x), length(y))), levels = c("x", "y")); v <- c(x, y)
  p <- c(
    engine = engine, analyse.js = analyse,
    exact_doubled_tail = exact2(x, y),
    exactRankTests_wilcox.exact = wilcox.exact(x, y, exact = TRUE)$p.value,
    coin_exact = pvalue(wilcox_test(v ~ g, distribution = "exact")),
    coin_asymptotic = pvalue(wilcox_test(v ~ g, distribution = "asymptotic")),
    wilcox.test_exactT_correctT = suppressWarnings(wilcox.test(x, y, exact = TRUE, correct = TRUE)$p.value),
    wilcox.test_exactF_correctT = wilcox.test(x, y, exact = FALSE, correct = TRUE)$p.value,
    wilcox.test_exactF_correctF = wilcox.test(x, y, exact = FALSE, correct = FALSE)$p.value)
  cat("\n==", name, " U =", wilcox.test(x, y, exact = FALSE)$statistic, "\n"); print(signif(p, 10))
}
ctl <- c(3,3,5,3,3,4,2,4,2,4,4,2,3,5,4); trt <- c(4,4,5,4,4,3,5,5,5,4,5,5,4,4)
run("mannwhitney", trt, ctl, 0.008898852947107455, 0.00813684976041647)
ctl <- c(9,16,20,36,19,10,16,22,19,17,20,23,13,9,22,15); trt <- c(24,30,42,31,47,29,24,19,40,18,47,30,29,21,24,25)
run("mannwhitney-count", trt, ctl, 0.000052967956582313364, 0.00017319416332861744)
# crossover by ranks: period differences; first = 1 means treated first (engine seq[0]: treated minus control),
# first = 0 control first (control minus treated); Mann-Whitney between the two orders (Koch 1972)
ctl <- c(5,4,5,3,4,2,4,6,2,6,3,3,2,3,3,1,1,4,3,2,4,7,4,5,5,3,1,5,6,4)
trt <- c(4,4,4,5,6,5,4,7,4,4,5,2,4,7,5,3,2,6,7,7,2,7,6,5,5,1,4,7,4,4)
first <- rep(c(1, 0), 15)
pB <- (trt - ctl)[first == 1]; pA <- (ctl - trt)[first == 0]
run("wilcoxon (xoverrank)", pB, pA, 0.011947406069926858, 0.013490342722469474)
cat("\nR", R.version$major, R.version$minor, " coin", as.character(packageVersion("coin")), " exactRankTests", as.character(packageVersion("exactRankTests")), "\n")
