# Reference for the policy 5.3 tipping point, paired t (paired.mjs tippingPaired, reached through pairedt with
# missing reason 'possibly_related'). Written from the definition in README.md, not from the engine code:
# - d = group 2 minus group 1 (on natural logs for a ratio); each lost pair is filled at mean(d) - s*delta,
#   s = sign(mean(d)) (1 at 0), so the fills move against the observed difference ('toward'); for C3, C4, C5 and
#   C0_inconclusive also 'apart' (s replaced by -s), recorded the same way in `apart` (policy 5.3, 19 November 2026);
# - the class is policy 4.2 on the refitted one-sample t 95% interval (exp for a ratio);
# - the target is the primary (complete-case) class: a delta-0 fill that already changes it gives delta 0;
# - after a delta-0 change, deltaBeyondMeanFill is the first delta whose class is neither the primary nor the mean-fill class;
# - a non-finite interval ('not_computable', overflow on logs) never counts as a change;
# - computableTo: if the search meets 'not_computable' before it stops, the smallest delta whose class is not_computable.
# Search here differs from the engine's: a 20000-step grid on [0, h], then 2000 steps in each doubling range up to
# h * 2^40, then bisection in the first changed cell. The script also runs the old rule (target = the delta-0 filled
# class, not_computable counted as a change) on the same grid and records whether it differs.
# Base R only (qt, var, mean). Synthetic data from fixed seeds. Run: Rscript make_refs_tipping_paired.R
# R 4.3.3, 19 November 2026. Writes refs-tipping-paired.json beside this script.

klass <- function(lo, hi, kind, sesoi) {
  if (!is.finite(lo) || !is.finite(hi)) return("not_computable")
  nul <- if (kind == "ratio") 1 else 0
  ex <- lo > nul || hi < nul
  if (is.null(sesoi)) return(if (ex) "C0_difference" else "C0_inconclusive")
  dn <- if (kind == "ratio") 1 / sesoi else -sesoi; up <- sesoi
  if (ex) { if (lo >= up || hi <= dn) return("C1"); if (lo > dn && hi < up) return("C3"); return("C2") }
  if (lo > dn && hi < up) "C5" else "C4"
}
tci <- function(d) mean(d) + c(-1, 1) * qt(0.975, length(d) - 1) * sqrt(var(d) / length(d))
cls_at <- function(d, miss, kind, sesoi, delta, dir = 1) {   # dir 1 'toward', -1 'apart' (policy 5.3, 19 Nov)
  s <- sign(mean(d)); if (s == 0) s <- 1; s <- s * dir
  ci <- tci(c(d, rep(mean(d) - s * delta, miss))); if (kind == "ratio") ci <- exp(ci)
  klass(ci[1], ci[2], kind, sesoi)
}
grid_of <- function(h) { g <- seq(0, h, length.out = 20001); for (k in 0:39) g <- c(g, seq(h * 2^k, h * 2^(k + 1), length.out = 2001)[-1]); g }
bisect <- function(f, lo, hi, same) { for (t in 1:100) { m <- (lo + hi) / 2; if (same(f(m))) lo <- m else hi <- m }; hi }
nc_at <- NA; nc_prev <- NA   # first grid cell with a not_computable class met by any scan of the current case
first_change <- function(f, g, same, track = TRUE) {
  for (k in 2:length(g)) {
    c <- f(g[k])
    if (track && c == "not_computable" && (is.na(nc_at) || g[k] < nc_at)) { nc_at <<- g[k]; nc_prev <<- g[k - 1] }
    if (!same(c)) return(bisect(f, g[k - 1], g[k], same))
  }
  NA
}
cases <- list()
add <- function(id, x, y, miss, sesoi = NULL, log = FALSE) {
  x <- round(x, 3); y <- round(y, 3)
  d <- if (log) log(y) - log(x) else y - x
  kind <- if (log) "ratio" else "difference"
  f <- function(v) cls_at(d, miss, kind, sesoi, v)
  ci0 <- tci(d); if (log) ci0 <- exp(ci0)
  primary <- klass(ci0[1], ci0[2], kind, sesoi); base <- f(0)
  h <- max(1e-9, abs(mean(d)) + sqrt(var(d))); g <- grid_of(h)
  same <- function(c) c == primary || c == "not_computable"
  run_dir <- function(f) {
    nc_at <<- NA; nc_prev <<- NA; beyond <- NA
    if (!same(base)) { delta <- 0; after <- base; beyond <- first_change(f, g, function(c) c %in% c(primary, base, "not_computable")) } else { delta <- first_change(f, g, same); after <- if (is.na(delta)) NA else f(delta) }
    comp <- if (is.na(nc_at)) NA else bisect(f, nc_prev, nc_at, function(c) c != "not_computable")
    list(never = is.na(delta), delta = if (is.na(delta)) NULL else delta, after = if (is.na(delta)) NULL else after,
      beyond = if (identical(delta, 0)) (if (is.na(beyond)) "never" else beyond) else NULL,
      beyondAfter = if (identical(delta, 0) && !is.na(beyond)) f(beyond) else NULL, computableTo = if (is.na(comp)) NULL else comp)
  }
  tw <- run_dir(f); delta <- if (tw$never) NA else tw$delta; after <- if (tw$never) NA else tw$after
  comp <- if (is.null(tw$computableTo)) NA else tw$computableTo
  both <- primary %in% c("C3", "C4", "C5", "C0_inconclusive")   # policy 5.3: both directions searched
  ap <- if (both) run_dir(function(v) cls_at(d, miss, kind, sesoi, v, -1)) else NULL
  old <- first_change(f, g, function(c) c == base, track = FALSE)   # the old rule
  differs <- !identical(is.na(old), is.na(delta)) || (!is.na(old) && abs(old - delta) > 1e-8 * max(1, delta))
  cat(sprintf("%-24s primary %-16s base %-16s delta %-22s after %-16s comp %-12s old %-22s differs %s\n", id, primary, base,
              format(delta, digits = 17), after, format(comp, digits = 6), format(old, digits = 17), differs))
  if (both) cat(sprintf("%-24s   apart: delta %-22s after %-16s beyond %s\n", id, format(if (ap$never) NA else ap$delta, digits = 17),
    if (ap$never) NA else ap$after, if (is.null(ap$beyond)) "-" else format(ap$beyond, digits = 17)))
  cases[[length(cases) + 1]] <<- list(id = id, x = x, y = y, missing = miss, sesoi = sesoi, log = log, primary = primary,
    base = base, never = tw$never, delta = tw$delta, after = tw$after, searchedTo = h * 2^40, beyond = tw$beyond,
    beyondAfter = tw$beyondAfter, computableTo = tw$computableTo, oldDelta = if (is.na(old)) NULL else old, oldDiffers = differs,
    both = both, apart = ap)
}
pairs <- function(n, mu, shift, sd_unit, sd_d) { x <- rnorm(n, mu, sd_unit); list(x = x, y = x + rnorm(n, shift, sd_d)) }
lpairs <- function(n, mu, ratio, sd_unit, sd_d) { x <- rlnorm(n, mu, sd_unit); list(x = x, y = x * exp(rnorm(n, log(ratio), sd_d))) }
P <- function(id, p, miss, sesoi = NULL, log = FALSE) add(id, p$x, p$y, miss, sesoi, log)
set.seed(20261120)
P("diff.nosesoi.1", pairs(10, 20, 2, 3, 1.5), 1)
P("diff.sesoi1.2", pairs(12, 20, 1.6, 3, 1), 2, sesoi = 1)
P("diff.sesoi2.3", pairs(15, 5, 0.3, 1, 0.8), 3, sesoi = 2)
P("diff.negative.2", pairs(9, 30, -3, 4, 1.5), 2, sesoi = 1)
P("diff.c3.4", pairs(40, 0, 0.4, 1, 0.5), 4, sesoi = 2)
P("ratio.sesoi1.25.2", lpairs(10, 1, 1.4, 0.3, 0.15), 2, sesoi = 1.25, log = TRUE)
P("ratio.nosesoi.1", lpairs(8, 2, 1.3, 0.5, 0.2), 1, log = TRUE)
P("ratio.negative.3", lpairs(12, 2, 0.7, 0.4, 0.25), 3, sesoi = 1.25, log = TRUE)
# small samples, many lost pairs: the mean fill alone narrows the interval and can change the class
P("small.diff.4", pairs(4, 10, 2, 2, 1.6), 4)
P("small.diff.sesoi.4", pairs(5, 10, 1.4, 2, 1), 4, sesoi = 1)
for (k in 1:4) P(paste0("near.", k, ".3"), pairs(4, 10, 1.8, 2, 1.5), 3)
P("meanfill.ratio.4", lpairs(4, 2, 1.5, 0.4, 0.3), 4, sesoi = 1.25, log = TRUE)
# inconclusive on logs: no class change, the interval overflows at huge delta (old rule counted that as a change)
P("overflow.ratio.1", lpairs(8, 1, 1.02, 0.5, 0.3), 1, log = TRUE)
P("ratio.c5.2", lpairs(10, 2, 1.05, 0.6, 0.3), 2, sesoi = 1.25, log = TRUE)
P("never.diff.1", list(x = c(1, 2, 3, 4, 5), y = c(1.1, 2.1, 2.9, 4.2, 5.0)), 1)
tojson <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) { if (!is.null(names(x))) return(paste0("{", paste0('"', names(x), '":', vapply(x, tojson, ""), collapse = ","), "}"))
    return(paste0("[", paste(vapply(x, tojson, ""), collapse = ",\n"), "]")) }
  if (is.logical(x)) return(if (length(x) == 1) tolower(as.character(x)) else paste0("[", paste(tolower(x), collapse = ","), "]"))
  if (is.character(x)) return(paste0('"', x, '"'))
  v <- formatC(x, digits = 17, format = "g"); if (length(x) == 1 && is.null(attr(x, "arr"))) v else paste0("[", paste(v, collapse = ","), "]")
}
for (i in seq_along(cases)) for (k in c("x", "y")) attr(cases[[i]][[k]], "arr") <- TRUE
out <- paste0('{"meta":{"R":"', R.version$major, ".", R.version$minor, '","made":"2026-11-19"},\n"cases":', tojson(cases), "}\n")
here <- tryCatch(dirname(normalizePath(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)))), error = function(e) ".")
writeLines(out, file.path(here, "refs-tipping-paired.json"))
