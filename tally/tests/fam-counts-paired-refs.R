# References for McNemar's exact test and Cochran's Q on the Result page and in the report (job fam-3, 29 Nov 2026;
# tests/fam-counts-paired.test.mjs). Every number is worked out here in R from the units' answers, complete units only
# (a unit with a missing answer is left out whole), and written to fam-counts-paired-refs.json beside this script.
#   McNemar: exact P binom.test(b, b + c, 0.5) and exact2x2::mcnemar.exact (P and the conditional exact interval of
#   the matched odds ratio b / c); the share under each condition with its Wilson interval prop.test(correct = FALSE);
#   the paired difference in share with Newcombe's (1998) method 10 interval, from his formula.
#   Cochran's Q: nonpar::cochrans.q and the textbook formula; each pair of conditions by binom.test on its
#   discordant units, Holm by p.adjust, and the paired difference with the same Newcombe interval.
# Run: TALLY_ROOT=/path/to/repo Rscript fam-counts-paired-refs.R   (TALLY_ROOT holds tally/; default /workspace)
# MIT License, Copyright (c) 2026 Daniel Brady.
root <- Sys.getenv('TALLY_ROOT', '/workspace')
out <- file.path(root, 'tally', 'tests', 'fam-counts-paired-refs.json')
has_e2 <- requireNamespace('exact2x2', quietly = TRUE)
has_np <- requireNamespace('nonpar', quietly = TRUE)
if (has_e2) suppressPackageStartupMessages(library(exact2x2))   # mcnemar.exact calls the package's own functions unqualified

wilson <- function(x, n) as.numeric(suppressWarnings(prop.test(x, n, correct = FALSE)$conf.int))
# Newcombe (1998) method 10: paired difference p2 - p1 (a both yes, b yes in the second only, c yes in the first only, d both no)
newcombe10 <- function(a, b, c, d) {
  n <- a + b + c + d; p2 <- (a + b) / n; p1 <- (a + c) / n
  w2 <- wilson(a + b, n); w1 <- wilson(a + c, n)
  A <- (a + b) * (c + d) * (a + c) * (b + d); C <- a * d - b * c
  C <- if (C > n / 2) C - n / 2 else if (C >= 0) 0 else C
  phi <- if (A > 0) C / sqrt(A) else 0
  D <- p2 - p1
  c(D - sqrt((p2 - w2[1])^2 - 2 * phi * (p2 - w2[1]) * (w1[2] - p1) + (w1[2] - p1)^2),
    D + sqrt((w2[2] - p2)^2 - 2 * phi * (w2[2] - p2) * (p1 - w1[1]) + (p1 - w1[1])^2))
}
cells <- function(x1, x2) c(a = sum(x1 == 1 & x2 == 1), b = sum(x1 == 0 & x2 == 1), c = sum(x1 == 1 & x2 == 0), d = sum(x1 == 0 & x2 == 0))
mcn <- function(x1, x2) {
  k <- cells(x1, x2); a <- k[['a']]; b <- k[['b']]; c <- k[['c']]; d <- k[['d']]; n <- a + b + c + d
  p <- if (b + c == 0) 1 else binom.test(b, b + c, 0.5)$p.value
  or <- NULL
  if (b + c > 0) {
    q <- binom.test(b, b + c, 0.5)$conf.int
    or <- list(estimate = if (c == 0) NA else b / c, ci = c(q[1] / (1 - q[1]), if (q[2] >= 1) NA else q[2] / (1 - q[2])))   # NA: infinite (null in the JSON, as the engine's Infinity after JSON)
    if (has_e2) { e <- exact2x2::mcnemar.exact(matrix(c(a, c, b, d), 2)); or$e2_p <- e$p.value; or$e2_ci <- as.numeric(e$conf.int); or$e2_ci[!is.finite(or$e2_ci)] <- NA }
  }
  list(a = a, b = b, c = c, d = d, n = n, p = p, diff = (b - c) / n, newcombe = newcombe10(a, b, c, d),
    yes = c(a + c, a + b), wilson = list(wilson(a + c, n), wilson(a + b, n)), or = or)
}
cochran <- function(M) {
  k <- ncol(M); Rw <- rowSums(M); Cl <- colSums(M); Tt <- sum(Rw)
  Q <- (k - 1) * (k * sum(Cl^2) - Tt^2) / (k * Tt - sum(Rw^2))
  pairs <- list(); ps <- c()
  for (i in 1:(k - 1)) for (j in (i + 1):k) { m <- mcn(M[, i], M[, j]); pairs[[length(pairs) + 1]] <- list(later = j - 1, earlier = i - 1, diff = m$diff, newcombe = m$newcombe, p = m$p); ps <- c(ps, m$p) }
  h <- p.adjust(ps, 'holm'); for (i in seq_along(pairs)) pairs[[i]]$pHolm <- h[i]
  np <- if (has_np) { r <- nonpar::cochrans.q(M); num <- function(t) as.numeric(sub('.*[=s] +', '', t)); list(Q = num(r@TestStat), p = num(r@PVal)) } else NULL   # its slots are printed text, 15 digits
  list(n = nrow(M), Q = Q, df = k - 1, p = pchisq(Q, k - 1, lower.tail = FALSE), yes = unname(Cl), wilson = lapply(Cl, function(x) wilson(x, nrow(M))),
    informative = sum(Rw > 0 & Rw < k), pairs = pairs, nonpar = np)
}
complete <- function(M) M[stats::complete.cases(M), , drop = FALSE]
expand <- function(a, b, c, d) rbind(matrix(1, a, 2), cbind(rep(0, b), rep(1, b)), cbind(rep(1, c), rep(0, c)), matrix(0, d, 2))

sets <- list(
  mcnemar = list(
    m1_missing = list(names = c('Before', 'After'), M = cbind(c(1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0), c(1, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, NA))),
    m2_fifty = list(names = c('Before', 'After'), M = expand(20, 12, 4, 14)),
    m3_less = list(names = c('Placebo', 'Drug'), M = expand(5, 1, 8, 6)),
    m4_none_changed = list(names = c('Left', 'Right'), M = expand(6, 0, 0, 4))),
  cochranq = list(
    c1_sixteen = list(names = c('Day 1', 'Day 2', 'Day 3'), M = matrix(c(1,1,1, 1,0,0, 0,0,0, 1,1,0, 1,0,1, 0,0,1, 1,1,1, 0,1,1, 1,0,0, 0,0,0, 1,1,0, 1,0,0, 1,1,1, 0,0,0, 1,0,1, 0,1,0), ncol = 3, byrow = TRUE)),
    c2_missing = list(names = c('Low', 'Mid', 'High'), M = matrix(c(0,1,1, 0,0,1, 0,1,1, 1,1,1, 0,0,1, 0,1,NA, 0,0,0, 0,1,1, 1,1,1, 0,0,1), ncol = 3, byrow = TRUE)),
    c3_four = list(names = c('T0', 'T1', 'T2', 'T3'), M = matrix(c(0,0,1,1, 0,1,1,1, 0,0,0,1, 0,0,1,1, 1,1,1,1, 0,0,0,0, 0,1,1,1, 0,0,1,1, 0,0,0,1, 0,1,1,1, 0,0,1,0, 1,0,1,1), ncol = 4, byrow = TRUE)),
    c4_small = list(names = c('A', 'B', 'C'), M = matrix(c(1,0,1, 1,1,1, 0,0,0, 1,0,0, 0,1,1, 1,0,1, 1,1,0, 1,0,1), ncol = 3, byrow = TRUE))))

res <- list(R = R.version.string, exact2x2 = if (has_e2) as.character(packageVersion('exact2x2')) else NULL, nonpar = if (has_np) as.character(packageVersion('nonpar')) else NULL, mcnemar = list(), cochranq = list())
for (nm in names(sets$mcnemar)) { s <- sets$mcnemar[[nm]]; M <- complete(s$M); res$mcnemar[[nm]] <- c(list(names = s$names, data = s$M), mcn(M[, 1], M[, 2])) }
for (nm in names(sets$cochranq)) { s <- sets$cochranq[[nm]]; res$cochranq[[nm]] <- c(list(names = s$names, data = s$M), cochran(complete(s$M))) }

# a small JSON writer (no package needed): numbers with 17 significant digits, NA as null, matrices as rows
js <- function(x) {
  if (is.null(x)) return('null')
  if (is.list(x)) { if (!is.null(names(x)) && all(names(x) != '')) return(paste0('{', paste(sprintf('"%s": %s', names(x), vapply(x, js, '')), collapse = ', '), '}'))
    return(paste0('[', paste(vapply(x, js, ''), collapse = ', '), ']')) }
  if (is.matrix(x)) return(paste0('[', paste(apply(x, 1, function(r) js(as.vector(r))), collapse = ', '), ']'))
  one <- function(v) if (is.character(v)) sprintf('"%s"', v) else if (is.na(v)) 'null' else if (is.logical(v)) tolower(v) else sprintf('%.17g', v)
  v <- vapply(as.vector(x), one, ''); if (length(x) == 1 && is.null(dim(x))) v else paste0('[', paste(v, collapse = ', '), ']')
}
writeLines(js(res), out)
cat('wrote', out, '\n')
