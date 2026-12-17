# Independent reference for the policy 5.3a worst-rank analysis, three or more groups (results.mjs worstRankMulti,
# reached through welchAnova with missing reason 'died'). Written from the policy text, not from the engine code:
# - every death takes one common value below every survivor in every group (above when worse = "high"), so deaths tie;
# - every group with at least one unit enters, also a group the primary left out (fewer than 2 survivors);
# - Kruskal-Wallis: base R kruskal.test (tie-corrected H, chi-square on k - 1 df);
# - each planned comparison (all pairs, or each against the control): Mann-Whitney of group j against group i on its
#   own two groups; exact conditional P with ties by full enumeration of the midrank sums (combn), two-sided as
#   2 * min(P(W <= w), P(W >= w)) capped at 1; the same from coin::wilcox_test(distribution = "exact") one-sided P values;
# - Holm: p.adjust(method = "holm", n = planned family size); a comparison in which every unit died is not testable
#   (no p) and keeps its slot;
# - same: Holm verdict at 0.05 and direction (sign of U - n_i n_j / 2 against sign of the primary Welch difference)
#   both agree with the primary (pairwise Welch t on the survivors, groups with at least 2 survivors, Holm padded).
# Base R plus coin. Synthetic data from fixed seeds. Run: Rscript make_refs_worst_rank_multi.R
# R 4.3.3, coin 1.4.3, 19 November 2026. Writes refs-worst-rank-multi.json beside this script.
suppressMessages(library(coin))
welch_p <- function(a, b) { va <- var(a) / length(a); vb <- var(b) / length(b)
  df <- (va + vb)^2 / (va^2 / (length(a) - 1) + vb^2 / (length(b) - 1)); t <- (mean(b) - mean(a)) / sqrt(va + vb)
  list(p = 2 * pt(-abs(t), df), d = mean(b) - mean(a)) }
enum_p <- function(x, y) {   # x: group i, y: group j; statistic: rank sum of y
  r <- rank(c(x, y)); ny <- length(y); w <- sum(r[(length(x) + 1):length(r)])
  sums <- combn(r, ny, sum); eps <- 1e-9
  min(1, 2 * min(mean(sums <= w + eps), mean(sums >= w - eps)))
}
cases <- character()
num <- function(x) paste0("[", paste(sprintf("%.17g", x), collapse = ","), "]")
s1 <- function(x) if (is.null(x) || is.na(x)) "null" else sprintf("%.17g", x)
add <- function(id, groups, died, worse = "low", log = FALSE, control = NULL) {
  groups <- lapply(groups, function(v) round(v, 3)); k <- length(groups)
  pr <- if (is.null(control)) { r <- list(); for (i in 1:(k - 1)) for (j in (i + 1):k) r[[length(r) + 1]] <- c(i, j); r } else lapply(setdiff(1:k, control), function(j) c(control, j))
  m <- length(pr); surv <- unlist(groups)
  wv <- if (worse == "high") max(surv) + 1 else min(surv) - 1
  U <- lapply(1:k, function(g) c(groups[[g]], rep(wv, died[g])))
  used <- which(sapply(U, length) > 0)
  kw <- kruskal.test(U[used])
  # primary: pairwise Welch on survivors (logs for a ratio), Holm padded to m
  G <- if (log) lapply(groups, log) else groups; kept <- which(sapply(G, length) >= 2)
  prim <- lapply(pr, function(q) if (all(q %in% kept)) welch_p(G[[q[1]]], G[[q[2]]]) else NULL)
  padj <- p.adjust(sapply(prim, function(f) if (is.null(f)) NA else f$p), "holm", n = m)
  # worst-rank pairs
  wp <- sapply(pr, function(q) { i <- q[1]; j <- q[2]
    if (length(U[[i]]) == 0 || length(U[[j]]) == 0 || (length(groups[[i]]) == 0 && length(groups[[j]]) == 0)) NA else enum_p(U[[i]], U[[j]]) })
  wadj <- p.adjust(wp, "holm", n = m)
  res <- character()
  for (n in seq_along(pr)) { i <- pr[[n]][1]; j <- pr[[n]][2]
    if (is.na(wp[n])) { res <- c(res, sprintf('{"of":[%d,%d],"notTestable":true}', j - 1, i - 1)); next }
    x <- U[[i]]; y <- U[[j]]; Uy <- sum(rank(c(x, y))[(length(x) + 1):(length(x) + length(y))]) - length(y) * (length(y) + 1) / 2
    df <- data.frame(v = c(x, y), g = factor(rep(c("i", "j"), c(length(x), length(y)))))
    # coin's two-sided exact P is P(|T - E| >= |t - E|); with ties the null can be asymmetric, so the engine's
    # convention (twice the smaller one-sided P, as the shared ranks module and the two-group analysis) is taken from
    # coin's two one-sided exact P values; coin's own two-sided P is recorded as pCoinSymmetric.
    oneP <- function(alt) as.numeric(pvalue(wilcox_test(v ~ g, data = df, distribution = "exact", alternative = alt)))
    cp <- min(1, 2 * min(oneP("less"), oneP("greater"))); cps <- as.numeric(pvalue(wilcox_test(v ~ g, data = df, distribution = "exact")))
    so <- is.null(prim[[n]]); dir <- sign(Uy - length(x) * length(y) / 2)
    same <- if (so) "null" else tolower(((wadj[n] < 0.05) == (padj[n] < 0.05)) && dir == sign(prim[[n]]$d))
    res <- c(res, sprintf('{"of":[%d,%d],"U":%s,"p":%s,"pCoin":%s,"pCoinSymmetric":%s,"pHolm":%s,"sensitivityOnly":%s,"same":%s}', j - 1, i - 1,
      s1(Uy), s1(wp[n]), s1(cp), s1(cps), s1(wadj[n]), tolower(so), same))
    cat(sprintf("%-22s of [%d,%d] U %5.1f p %.10g coin %.10g holm %.6g same %s\n", id, j - 1, i - 1, Uy, wp[n], cp, wadj[n], same))
  }
  gj <- paste(sapply(groups, function(v) if (length(v)) num(v) else "[]"), collapse = ",")
  cases <<- c(cases, sprintf('{"id":"%s","groups":[%s],"died":%s,"worse":"%s","log":%s,"control":%s,"worstValue":%s,"kw":{"H":%s,"df":%d,"p":%s},"pairs":[%s]}',
    id, gj, num(died), worse, tolower(log), if (is.null(control)) "null" else control - 1, s1(wv), s1(unname(kw$statistic)), unname(kw$parameter), s1(kw$p.value), paste(res, collapse = ",")))
}
set.seed(20261127); add("all.3g.low", list(rnorm(6, 10, 2), rnorm(5, 14, 2), rnorm(6, 11, 2)), c(1, 2, 0))
set.seed(20261128); add("control.4g.high", list(rnorm(6, 5, 1), rnorm(5, 7, 1), rnorm(6, 5.2, 1), rnorm(4, 8, 1)), c(0, 1, 2, 3), worse = "high", control = 1)
set.seed(20261129); add("leftout.3g", list(rnorm(6, 0, 1), rnorm(6, 1.5, 1), c(0.2)), c(1, 0, 4))
set.seed(20261130); add("alldead.4g", list(rnorm(5, 3, 1), rnorm(5, 4, 1), numeric(0), numeric(0)), c(1, 1, 3, 4))
set.seed(20261131); add("ratio.3g", list(rlnorm(6, 1, 0.3), rlnorm(6, 1.4, 0.3), rlnorm(5, 1.1, 0.3)), c(2, 0, 2), log = TRUE)
set.seed(20261132); add("same.differs.3g", list(rnorm(7, 10, 1), rnorm(7, 12.5, 1), rnorm(7, 10.2, 1)), c(0, 4, 0), worse = "low")
here <- dirname(normalizePath(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE))))
writeLines(sprintf('{"meta":{"r":"%s","coin":"%s","made":"2026-11-19"},"cases":[\n%s\n]}', R.version.string, packageVersion("coin"), paste(cases, collapse = ",\n")),
  file.path(here, "refs-worst-rank-multi.json"))
