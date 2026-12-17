# Independent reference for the policy 5.3 tipping point with three or more groups (results.mjs tippingMulti,
# reached through welchAnova with missing.reason 'possibly_related'). Written from the definition in README.md,
# not from the engine code: base R t quantiles and p values, p.adjust(method = "holm") padded to the planned family
# size, policy 4.2 classes, and a dense 20000-step grid on a wide range (not the engine's doubling + 200 cells),
# then bisection inside the first changed cell. Target: the complete-case class (R's own fit, no fills); a delta-0 fill that
# already changes it gives delta 0 (then also the first delta whose class leaves both, 'beyond'); 'not_computable' never counts as a change. Synthetic data from fixed seeds; no package or book data sets.
# Directions (policy 5.3, 19 November 2026): the above is 'toward'; for C3, C4, C5 and C0_inconclusive also 'apart' (the two
# fills move by -s*delta and +s*delta, the gap widens), searched and recorded the same way in `apart`.
# Run: Rscript make_refs_tipping_multi.R  (writes refs-tipping-multi.json beside it). R 4.3.3, 19 November 2026.
welch <- function(a, b) {
  va <- var(a) / length(a); vb <- var(b) / length(b); se <- sqrt(va + vb)
  df <- (va + vb)^2 / (va^2 / (length(a) - 1) + vb^2 / (length(b) - 1)); d <- mean(b) - mean(a); t <- d / se
  q <- qt(0.975, df); list(lo = d - q * se, hi = d + q * se, p = 2 * pt(-abs(t), df))
}
klass <- function(lo, hi, kind, sesoi, sig) {  # policy 4.2, significance from the Holm p
  if (!is.finite(lo) || !is.finite(hi)) return("not_computable")
  has <- !is.null(sesoi) && (if (kind == "ratio") sesoi > 1 else sesoi > 0)
  if (!has) return(if (sig) "C0_difference" else "C0_inconclusive")
  dn <- if (kind == "ratio") 1 / sesoi else -sesoi; up <- sesoi
  if (sig) { if (lo >= up || hi <= dn) return("C1"); if (lo > dn && hi < up) return("C3"); return("C2") }
  if (lo > dn && hi < up) "C5" else "C4"
}
holm_m <- function(p, m) {  # Holm with the planned size m; NA (left-out pairs) get no value
  ok <- !is.na(p); out <- rep(NA_real_, length(p)); if (!any(ok)) return(out)
  out[ok] <- p.adjust(c(p[ok], rep(1, m - sum(ok))), "holm")[seq_len(sum(ok))]; out
}
pairs_of <- function(k, control) {
  if (is.null(control)) { r <- list(); for (i in 1:(k - 1)) for (j in (i + 1):k) r[[length(r) + 1]] <- c(i, j); r }
  else lapply(setdiff(1:k, control), function(j) c(control, j))
}
classes_at <- function(G, kept, miss, shift, pr, kind, sesoi) {
  D <- lapply(seq_along(G), function(g) if (g %in% kept) c(G[[g]], rep(mean(G[[g]]) + shift[g], miss[g])) else G[[g]])
  fits <- lapply(pr, function(q) if (all(q %in% kept)) welch(D[[q[1]]], D[[q[2]]]) else NULL)
  adj <- holm_m(sapply(fits, function(f) if (is.null(f)) NA else f$p), length(pr))
  sapply(seq_along(pr), function(n) { f <- fits[[n]]; if (is.null(f)) return(NA)
    tr <- if (kind == "ratio") exp else identity; klass(tr(f$lo), tr(f$hi), kind, sesoi, adj[n] < 0.05) })
}
num <- function(x) if (is.null(x) || (length(x) == 1 && is.na(x))) "null" else paste0("[", paste(sprintf("%.17g", x), collapse = ","), "]")
s1 <- function(x) if (is.null(x) || is.na(x)) "null" else sprintf("%.17g", x)
str1 <- function(x) if (is.null(x) || is.na(x)) "null" else paste0('"', x, '"')
cases <- character()
add <- function(id, groups, miss, sesoi = NULL, log = FALSE, control = NULL, steps = 20000) {
  groups <- lapply(groups, function(v) round(v, 3)); kind <- if (log) "ratio" else "difference"
  G <- if (log) lapply(groups, log) else groups; k <- length(G)
  kept <- which(sapply(G, length) >= 2); pr <- pairs_of(k, control)
  res <- character()
  for (n in seq_along(pr)) {
    i <- pr[[n]][1]; j <- pr[[n]][2]
    if (!(i %in% kept && j %in% kept)) { res <- c(res, sprintf('{"of":[%d,%d],"reason":"group_left_out"}', j - 1, i - 1)); next }
    if (miss[i] + miss[j] == 0) { res <- c(res, sprintf('{"of":[%d,%d],"reason":"no_missing_units_in_this_comparison"}', j - 1, i - 1)); next }
    s <- sign(mean(G[[j]]) - mean(G[[i]])); if (s == 0) s <- 1
    # dir 1 'toward' (the gap closes), -1 'apart' (policy 5.3, 19 November 2026)
    cl_dir <- function(dir) function(d) { sh <- rep(0, k); sh[i] <- dir * s * d; sh[j] <- -dir * s * d; classes_at(G, kept, miss, sh, pr, kind, sesoi)[n] }
    cl <- cl_dir(1)
    prim <- classes_at(G, kept, rep(0, k), rep(0, k), pr, kind, sesoi)[n]  # complete case: no fills
    same <- function(c) c == prim || c == "not_computable"
    base <- cl(0)
    dmax <- 64 * (abs(mean(G[[j]]) - mean(G[[i]])) + sqrt(var(G[[i]]) + var(G[[j]])))
    grid <- seq(0, dmax, length.out = steps + 1)
    one_dir <- function(cl) {
      scan <- function(ok) {  # first grid cell whose class fails ok(), then bisection; NA if none
        first <- NA; for (g in 2:length(grid)) if (!ok(cl(grid[g]))) { first <- g; break }
        if (is.na(first)) return(NA)
        lo <- grid[first - 1]; hi <- grid[first]
        for (t in 1:200) { m <- (lo + hi) / 2; if (ok(cl(m))) lo <- m else hi <- m }
        hi
      }
      if (!same(base)) {  # delta 0; also the first delta whose class is neither the primary nor the mean-fill class
        bey <- scan(function(c) c %in% c(prim, base, "not_computable"))
        return(sprintf('"delta":0,"after":"%s",%s', base,
          if (is.na(bey)) sprintf('"beyond":"never","dmax":%s', s1(dmax)) else sprintf('"beyond":%s,"beyondAfter":"%s"', s1(bey), cl(bey))))
      }
      hi <- scan(same)
      if (is.na(hi)) return(sprintf('"never":true,"dmax":%s', s1(dmax)))
      sprintf('"delta":%s,"after":"%s"', s1(hi), cl(hi))
    }
    both <- prim %in% c("C3", "C4", "C5", "C0_inconclusive")   # policy 5.3: both directions searched
    res <- c(res, sprintf('{"of":[%d,%d],"primaryClass":"%s","baseClass":"%s",%s,"both":%s%s}', j - 1, i - 1, prim, base, one_dir(cl),
      tolower(both), if (both) sprintf(',"apart":{%s}', one_dir(cl_dir(-1))) else ""))
  }
  gj <- paste(sapply(groups, function(v) sprintf('{"values":%s}', if (length(v)) num(v) else "[]")), collapse = ",")
  cases <<- c(cases, sprintf('{"id":"%s","groups":[%s],"missing":%s,"sesoi":%s,"log":%s,"control":%s,"pairs":[%s]}',
    id, gj, num(miss), s1(sesoi), tolower(log), if (is.null(control)) "null" else control - 1, paste(res, collapse = ",")))
  cat(id, "done\n")
}
set.seed(20261119); add("all.nosesoi.3g", list(rnorm(8, 10, 2), rnorm(8, 13, 2), rnorm(7, 11, 2)), c(1, 1, 2))
set.seed(20261120); add("all.sesoi1.3g", list(rnorm(10, 10, 1.5), rnorm(9, 12, 1.5), rnorm(10, 10.3, 1.5)), c(2, 0, 1), sesoi = 1)
set.seed(20261121); add("control.sesoi2.4g", list(rnorm(12, 5, 1), rnorm(12, 7.5, 1), rnorm(11, 5.4, 1), rnorm(12, 9, 1)), c(1, 2, 0, 3), sesoi = 2, control = 1)
set.seed(20261122); add("all.4g.mixed", list(rnorm(6, 20, 3), rnorm(7, 26, 3), rnorm(6, 23, 3), rnorm(6, 21, 3)), c(2, 1, 1, 2), sesoi = 0.5)
set.seed(20261123); add("ratio.sesoi1.25.3g", list(rlnorm(10, 1.0, 0.3), rlnorm(10, 1.5, 0.3), rlnorm(9, 1.2, 0.3)), c(2, 1, 1), sesoi = 1.25, log = TRUE)
set.seed(20261124); add("ratio.control.nosesoi.3g", list(rlnorm(7, 2.0, 0.5), rlnorm(8, 2.6, 0.5), rlnorm(8, 2.1, 0.5)), c(1, 1, 0), log = TRUE, control = 1)
set.seed(20261125); add("leftout.3g", list(rnorm(9, 0, 1), rnorm(9, 1.6, 1), c(0.4)), c(1, 2, 3))
set.seed(20261126); add("control.inconclusive.3g", list(rnorm(6, 10, 3), rnorm(6, 10.5, 3), rnorm(6, 12, 3)), c(0, 2, 1), sesoi = 1, control = 1)
add("never.3g", list(c(1, 2, 3, 4, 5), c(1.1, 2.1, 2.9, 4.2, 5.0), c(1.2, 1.9, 3.1, 3.8, 5.1)), c(0, 1, 0), steps = 4000)
here <- dirname(normalizePath(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE))))
writeLines(sprintf('{"meta":{"r":"%s","made":"2026-11-19","grid_steps":20000,"bisection":200},"cases":[\n%s\n]}', R.version.string, paste(cases, collapse = ",\n")),
  file.path(here, "refs-tipping-multi.json"))
