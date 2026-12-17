# Reference for `computableTo` in the 3+ group tipping point (results.mjs tippingMulti; results-14). Written from the
# definition, not the engine code: for comparison [i, j] the fills of group i move to mean_i + s*delta and of group j to
# mean_j - s*delta, s = sign(mean_j - mean_i) (1 at 0), on natural logs; the comparison's class is not_computable once
# exp of its refitted Welch 95% interval is non-finite (the class of a pair depends on Holm only through excludesNull,
# not on finiteness, so the other groups' fills do not matter here). computableTo is the smallest such delta: a
# 20000-step grid on [0, h], 2000 steps in each doubling range to h * 2^40, then bisection in the first cell.
# Data: the two log cases of make_refs_tipping_multi.R, same seeds and rounding. Base R only.
# R 4.3.3, 19 November 2026. Writes refs-tipping-multi-computable.json beside this script.
wci <- function(a, b) {
  va <- var(a) / length(a); vb <- var(b) / length(b); se <- sqrt(va + vb)
  df <- (va + vb)^2 / (va^2 / (length(a) - 1) + vb^2 / (length(b) - 1)); mean(b) - mean(a) + c(-1, 1) * qt(0.975, df) * se
}
grid_of <- function(h) { g <- seq(0, h, length.out = 20001); for (k in 0:39) g <- c(g, seq(h * 2^k, h * 2^(k + 1), length.out = 2001)[-1]); g }
out <- character()
run <- function(id, groups, miss, control = NULL) {
  G <- lapply(groups, function(v) log(round(v, 3))); k <- length(G)
  pr <- if (is.null(control)) { r <- list(); for (i in 1:(k - 1)) for (j in (i + 1):k) r[[length(r) + 1]] <- c(i, j); r } else lapply(setdiff(1:k, control), function(j) c(control, j))
  for (p in pr) for (dir in c(1, -1)) {   # dir 1 'toward', -1 'apart' (policy 5.3, 19 November 2026)
    i <- p[1]; j <- p[2]; s <- sign(mean(G[[j]]) - mean(G[[i]])); if (s == 0) s <- 1; s <- s * dir
    nc <- function(d) { ci <- exp(wci(c(G[[i]], rep(mean(G[[i]]) + s * d, miss[i])), c(G[[j]], rep(mean(G[[j]]) - s * d, miss[j])))); !all(is.finite(ci)) }
    h <- max(1e-9, abs(mean(G[[j]]) - mean(G[[i]])) + sqrt(var(G[[i]]) + var(G[[j]]))); g <- grid_of(h); b <- NA
    for (n in 2:length(g)) if (nc(g[n])) { lo <- g[n - 1]; hi <- g[n]; for (t in 1:100) { m <- (lo + hi) / 2; if (nc(m)) hi <- m else lo <- m }; b <- hi; break }
    dn <- if (dir == 1) "toward" else "apart"
    cat(sprintf("%-26s of [%d,%d] %-6s computableTo %s\n", id, j - 1, i - 1, dn, format(b, digits = 17)))
    out <<- c(out, sprintf('{"id":"%s","of":[%d,%d],"direction":"%s","computableTo":%s}', id, j - 1, i - 1, dn, if (is.na(b)) "null" else formatC(b, digits = 17, format = "g")))
  }
}
set.seed(20261123); run("ratio.sesoi1.25.3g", list(rlnorm(10, 1.0, 0.3), rlnorm(10, 1.5, 0.3), rlnorm(9, 1.2, 0.3)), c(2, 1, 1))
set.seed(20261124); run("ratio.control.nosesoi.3g", list(rlnorm(7, 2.0, 0.5), rlnorm(8, 2.6, 0.5), rlnorm(8, 2.1, 0.5)), c(1, 1, 0), control = 1)
here <- tryCatch(dirname(normalizePath(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)))), error = function(e) ".")
writeLines(paste0('{"meta":{"R":"', R.version$major, ".", R.version$minor, '","made":"2026-11-19"},"pairs":[\n', paste(out, collapse = ",\n"), "]}"), file.path(here, "refs-tipping-multi-computable.json"))
