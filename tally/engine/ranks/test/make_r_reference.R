# R cross-check numbers for tally/engine/ranks (written 18 November 2026).
# Run: Rscript make_r_reference.R   (writes r_reference.json beside it)
# R is GPL: used here only to compute reference numbers; no R code is copied into Tally.
# Versions on the day: R 4.6.2; coin 1.4.6, exactRankTests 0.8.37, clinfun 1.1.6, HardyWeinberg 1.7.9, jsonlite 2.0.0.
# Tally's two-sided rule: twice the smaller one-sided tail (capped at 1), so every two-sided number below is
# built that way from R's exact one-sided P values, never taken from R's own two-sided P.
suppressMessages({ library(coin); library(exactRankTests); library(clinfun); library(HardyWeinberg); library(jsonlite) })
cases <- list()
add <- function(id, fn, args, options = setNames(list(), character(0)), expect, tol, source) {
  cases[[length(cases) + 1]] <<- list(id = id, fn = fn, args = args, options = options, expect = expect, tol = tol, source = source)
}
dbl <- function(lo, hi) min(1, 2 * min(lo, hi))

# ---- Mann-Whitney with ties: exactRankTests::wilcox.exact (Streitberg-Roehmel), cross-checked with coin ----
mw <- function(id, x, y) {
  lo <- wilcox.exact(x, y, alternative = "less", exact = TRUE)$p.value
  hi <- wilcox.exact(x, y, alternative = "greater", exact = TRUE)$p.value
  g <- factor(rep(c("a", "b"), c(length(x), length(y)))); v <- c(x, y)
  # coin: alternative "less" refers to the first level being smaller, as in wilcox.test(x, y)
  clo <- pvalue(wilcox_test(v ~ g, distribution = exact(), alternative = "less"))
  chi <- pvalue(wilcox_test(v ~ g, distribution = exact(), alternative = "greater"))
  stopifnot(abs(lo - clo) < 1e-12, abs(hi - chi) < 1e-12)
  W <- unname(wilcox.exact(x, y, exact = TRUE)$statistic)
  add(id, "mannWhitney", list(x, y), expect = list(statistic = W, pLess = lo, pGreater = hi, p = dbl(lo, hi)), tol = 1e-10,
      source = "R exactRankTests::wilcox.exact, agrees with coin::wilcox_test(exact) to 1e-12; two-sided = twice the smaller tail")
}
mw("mw.ties.1", c(1, 2, 2, 5), c(2, 3, 6, 7, 8))
mw("mw.ties.2", c(12.1, 13.4, 13.4, 15, 15, 15, 17.2), c(9.8, 11, 13.4, 14, 14, 16))
mw("mw.ties.3", c(0, 0, 0, 1, 1, 2, 4), c(0, 1, 2, 2, 3, 5, 5, 8, 9))
mw("mw.noties.4", c(3.1, 4.7, 5.2, 8.8, 9.4), c(1.2, 2.2, 2.9, 3.3, 6.1, 7.7))
mw("mw.ties.5", c(5, 5, 5, 6, 6, 7, 8, 8, 9, 9), c(4, 5, 6, 6, 7, 7, 8, 10, 10, 11, 12))

# ---- signed-rank with ties and zeros (zeros dropped, Wilcoxon's rule) ----
sr <- function(id, x, mu = 0) {
  lo <- wilcox.exact(x, mu = mu, alternative = "less", exact = TRUE)$p.value
  hi <- wilcox.exact(x, mu = mu, alternative = "greater", exact = TRUE)$p.value
  d <- x - mu; g <- factor(rep(1, length(x)))
  clo <- pvalue(wilcoxsign_test(x ~ rep(mu, length(x)), distribution = exact(), alternative = "less", zero.method = "Wilcoxon"))
  chi <- pvalue(wilcoxsign_test(x ~ rep(mu, length(x)), distribution = exact(), alternative = "greater", zero.method = "Wilcoxon"))
  stopifnot(abs(lo - clo) < 1e-12, abs(hi - chi) < 1e-12)
  V <- unname(wilcox.exact(x, mu = mu, exact = TRUE)$statistic)
  add(id, "signedRank", list(x), if (mu != 0) list(mu = mu) else setNames(list(), character(0)),
      expect = list(statistic = V, pLess = lo, pGreater = hi, p = dbl(lo, hi)), tol = 1e-10,
      source = "R exactRankTests::wilcox.exact, agrees with coin::wilcoxsign_test(exact, zero.method Wilcoxon) to 1e-12; two-sided = twice the smaller tail")
}
sr("sr.ties.1", c(1.5, 2, -1, 3, 4.5, 2))
sr("sr.zeros.2", c(0, 0, 1, 2, 2, -3, 4, 5, 5, 6, -1))
sr("sr.mu.3", c(5.1, 6.3, 7.7, 4.9, 8.2, 6.3, 9.0, 3.8), mu = 5)
sr("sr.noties.4", c(0.8, -1.9, 2.4, 3.1, 4.6, -0.3, 5.5, 6.2, 7.9))

# ---- exact r x c (Fisher-Freeman-Halton): base R fisher.test, network algorithm ----
rc <- function(id, m) {
  p <- fisher.test(m, workspace = 2e8)$p.value
  add(id, "fisherFreemanHalton", list(unname(split(m, row(m)))), expect = list(p = p), tol = 1e-9, source = "R 4.6.2 stats::fisher.test r x c, exact")
}
rc("rc.3x2", matrix(c(3, 1, 1, 4, 2, 2), 3, byrow = TRUE))
rc("rc.3x3", matrix(c(5, 2, 1, 1, 4, 3, 0, 2, 6), 3, byrow = TRUE))
rc("rc.2x4", matrix(c(8, 3, 1, 0, 2, 5, 6, 4), 2, byrow = TRUE))
rc("rc.4x3", matrix(c(4, 1, 0, 2, 3, 1, 0, 2, 5, 1, 1, 3), 4, byrow = TRUE))

# ---- exact CMH 2 x 2 x K: mantelhaen.test (exact conditional) and asymptotic Mantel-Haenszel ----
# Conditional exact inference at tight precision: R's own mantelhaen.test(exact = TRUE) finds the estimate and
# interval with uniroot's default tolerance (about 1e-4 relative), so it is used only as a coarse check (1e-3).
condDist <- function(a) {
  d <- 1; lo <- 0
  for (k in seq_len(dim(a)[3])) {
    m1 <- sum(a[1, , k]); c1 <- sum(a[, 1, k]); n <- sum(a[, , k])
    l <- max(0, m1 + c1 - n); h <- min(m1, c1); x <- l:h
    d <- as.vector(outer(d, dhyper(x, m1, n - m1, c1), "*") |> (\(m) tapply(m, outer(seq_along(d), seq_along(x), "+"), sum))())
    lo <- lo + l
  }
  list(lo = lo, p = d)
}
cmh <- function(id, strata) {
  K <- length(strata)
  a <- array(0, c(2, 2, K)); for (k in 1:K) a[, , k] <- matrix(unlist(strata[[k]]), 2, byrow = TRUE)
  as <- mantelhaen.test(a, correct = TRUE)
  lo <- mantelhaen.test(a, exact = TRUE, alternative = "less")$p.value
  hi <- mantelhaen.test(a, exact = TRUE, alternative = "greater")$p.value
  ex <- mantelhaen.test(a, exact = TRUE)
  cd <- condDist(a); s <- sum(a[1, 1, ]); sv <- cd$lo + seq_along(cd$p) - 1; i <- which(sv == s)
  w <- function(psi) { q <- cd$p * psi^(sv - cd$lo); q / sum(q) }
  mle <- uniroot(function(l) sum(sv * w(exp(l))) - s, c(-15, 15), tol = 1e-13)$root
  cil <- uniroot(function(l) sum(w(exp(l))[sv >= s]) - 0.025, c(-15, 15), tol = 1e-13)$root
  ciu <- uniroot(function(l) sum(w(exp(l))[sv <= s]) - 0.025, c(-15, 15), tol = 1e-13)$root
  stopifnot(abs(exp(mle) / ex$estimate - 1) < 1e-3, abs(exp(cil) / ex$conf.int[1] - 1) < 1e-3, abs(exp(ciu) / ex$conf.int[2] - 1) < 1e-3)
  stopifnot(abs(sum(cd$p[sv >= s]) - hi) < 1e-12, abs(sum(cd$p[sv <= s]) - lo) < 1e-12)
  add(id, "mantelHaenszel", list(strata), expect = list(
    chi2 = unname(as$statistic), p = as$p.value, oddsRatio = unname(as$estimate),
    `exact.pLess` = lo, `exact.pGreater` = hi, `exact.pDoubled` = dbl(lo, hi),
    `exact.oddsRatio` = exp(mle), `exact.ci.0` = exp(cil), `exact.ci.1` = exp(ciu)),
    tol = 1e-6, source = "R stats::mantelhaen.test (correct = TRUE; exact tails); exact estimate and interval re-solved in R with uniroot tol 1e-13 (R's own agree to 1e-3); doubled = twice the smaller tail")
}
cmh("cmh.2strata", list(list(c(3, 1), c(1, 3)), list(c(4, 2), c(2, 5))))
cmh("cmh.3strata", list(list(c(5, 2), c(1, 6)), list(c(3, 4), c(2, 4)), list(c(6, 1), c(3, 5))))
cmh("cmh.4strata", list(list(c(2, 5), c(4, 3)), list(c(6, 2), c(1, 4)), list(c(3, 3), c(2, 6)), list(c(7, 1), c(2, 2))))

# ---- Hodges-Lehmann (no ties: R's exact interval; same achieved level rule) ----
hl2 <- function(id, x, y, conf = 0.95) {
  r <- wilcox.test(x, y, conf.int = TRUE, conf.level = conf, exact = TRUE)
  add(id, "hodgesLehmann", list(x, y), list(conf = conf), expect = list(estimate = unname(r$estimate), `ci.0` = r$conf.int[1], `ci.1` = r$conf.int[2]),
      tol = 1e-9, source = "R stats::wilcox.test(conf.int = TRUE, exact = TRUE), two samples")
}
hl1 <- function(id, x, conf = 0.95) {
  r <- wilcox.test(x, conf.int = TRUE, conf.level = conf, exact = TRUE)
  add(id, "hodgesLehmann", list(x), list(conf = conf), expect = list(estimate = unname(r$estimate), `ci.0` = r$conf.int[1], `ci.1` = r$conf.int[2]),
      tol = 1e-9, source = "R stats::wilcox.test(conf.int = TRUE, exact = TRUE), one sample (Walsh averages)")
}
hl2("hl.2s.1", c(1, 2, 4, 7, 9), c(3, 5, 8, 12, 15, 20))
hl2("hl.2s.2", c(10.2, 11.5, 12.1, 13.8, 14.4, 15.9, 17.3), c(8.1, 9.7, 10.9, 11.2, 12.6, 13.3, 14.9, 16.4), 0.9)
hl1("hl.1s.1", c(1.2, 2.5, 3.1, 4.8, 5.3, 6.9, 8.4))
hl1("hl.1s.2", c(0.4, 1.9, -0.7, 2.8, 3.6, 5.2, 1.1, 4.4, 6.0, 2.2), 0.99)

# ---- Jonckheere-Terpstra: clinfun exact (no ties); tied case by full enumeration in base R ----
jt <- function(id, groups) {
  v <- unlist(groups); g <- rep(seq_along(groups), lengths(groups))
  lo <- jonckheere.test(v, g, alternative = "decreasing")$p.value
  hi <- jonckheere.test(v, g, alternative = "increasing")$p.value
  JT <- unname(jonckheere.test(v, g)$statistic)
  add(id, "jonckheere", list(groups), list(method = "exact"), expect = list(statistic = JT, pLess = lo, pGreater = hi, p = dbl(lo, hi)),
      tol = 1e-9, source = "R clinfun::jonckheere.test (exact permutation distribution, no ties); two-sided = twice the smaller tail")
}
jt("jt.3g", list(c(1.1, 2.3, 3.2), c(2.9, 4.1, 5.5, 6.2), c(5.9, 7.4, 8.8)))
jt("jt.4g", list(c(3.4, 5.1), c(2.2, 6.3, 7.7), c(8.1, 9.9, 4.6), c(10.2, 11.3)))
# tied data: all permutations of 8 values into groups of 3, 2, 3, with the JT count (ties half)
enumJT <- function(groups) {
  v <- unlist(groups); ns <- lengths(groups); n <- length(v)
  stat <- function(vals) {
    idx <- split(seq_along(vals), rep(seq_along(ns), ns)); s <- 0
    for (i in 1:(length(ns) - 1)) for (j in (i + 1):length(ns)) s <- s + sum(outer(vals[idx[[i]]], vals[idx[[j]]], function(a, b) (a < b) + 0.5 * (a == b)))
    s
  }
  obs <- stat(v)
  # distinct arrangements: choose group memberships by recursive combination
  res <- numeric(0)
  rec <- function(avail, k, acc) {
    if (k > length(ns)) { res <<- c(res, stat(unlist(acc))); return(invisible()) }
    cm <- combn(length(avail), ns[k], simplify = FALSE)
    for (c in cm) rec(avail[-c], k + 1, c(acc, list(v[avail[c]])))
  }
  rec(seq_len(n), 1, list())
  list(obs = obs, lo = mean(res <= obs + 1e-9), hi = mean(res >= obs - 1e-9))
}
tg <- list(c(1, 2, 2), c(2, 3), c(3, 4, 4))
e <- enumJT(tg)
add("jt.ties.enum", "jonckheere", list(tg), list(method = "montecarlo", B = 200000), expect = list(statistic = e$obs, pLess = e$lo, pGreater = e$hi, p = dbl(e$lo, e$hi)),
    tol = 1e-9, source = "R base: full enumeration of all group assignments (ties count one half); engine has no exact test with ties: its Monte Carlo (B = 200000) must lie within 5 standard errors")
cases[[length(cases)]]$tol <- "mc"

# ---- Page's L test: base R enumeration of rank permutations within blocks ----
pg <- function(id, data) {
  data <- as.matrix(data); n <- nrow(data); k <- ncol(data)
  rk <- t(apply(data, 1, rank))                    # midranks within block
  L <- sum(colSums(rk) * seq_len(k))
  # null: each block's observed rank multiset assigned to the k columns in all orders
  ix <- as.matrix(expand.grid(rep(list(seq_len(k)), k))); ix <- ix[apply(ix, 1, function(z) length(unique(z)) == k), , drop = FALSE]
  allp <- function(r) unique(t(apply(ix, 1, function(z) r[z])))
  dist <- 0
  for (b in 1:n) {
    pb <- allp(rk[b, ]); contrib <- as.vector(pb %*% seq_len(k))
    dist <- if (length(dist) == 1 && b == 1) contrib else as.vector(outer(dist, contrib, "+"))
  }
  hi <- mean(dist >= L - 1e-9); lo <- mean(dist <= L + 1e-9)
  add(id, "page", list(unname(split(data, row(data)))), list(method = "exact"), expect = list(statistic = L, pLess = lo, pGreater = hi, p = dbl(lo, hi)),
      tol = 1e-9, source = "R base: exact enumeration of within-block rank permutations (permutation Page test); no package implements it")
}
pg("page.noties", rbind(c(1, 2, 3), c(2, 3, 5), c(1, 4, 3), c(2, 5, 6)))
pg("page.ties", rbind(c(1, 2, 2), c(2, 3, 5), c(4, 4, 6), c(1, 3, 5), c(2, 2, 7)))

# ---- Hardy-Weinberg exact: HardyWeinberg::HWExact ----
hw <- function(id, a, b, c) {
  s <- HWExact(c(AA = a, AB = b, BB = c), verbose = FALSE, pvaluetype = "selome")$pval
  m <- HWExact(c(AA = a, AB = b, BB = c), verbose = FALSE, pvaluetype = "midp")$pval
  add(id, "hardyWeinberg", list(a, b, c), expect = list(p = s, midP = m), tol = 1e-9,
      source = "R HardyWeinberg::HWExact, selome and midp P values (Wigginton, Cutler and Abecasis 2005)")
}
hw("hw.balanced", 10, 20, 10); hw("hw.deficit", 30, 8, 22); hw("hw.excess", 5, 40, 5); hw("hw.rare", 1, 12, 87)

out <- list(
  meta = list(made = "2026-11-18", R = R.version.string, coin = as.character(packageVersion("coin")), exactRankTests = as.character(packageVersion("exactRankTests")),
              clinfun = as.character(packageVersion("clinfun")), HardyWeinberg = as.character(packageVersion("HardyWeinberg"))),
  cases = cases)
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null"), "r_reference.json")
cat(length(cases), "cases written\n")
