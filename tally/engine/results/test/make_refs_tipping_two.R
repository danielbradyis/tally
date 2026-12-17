# Reference for the policy 5.3 tipping point, two groups (results.mjs tippingPoint, reached through welch with
# missing reason 'possibly_related'). Written from the definition in README.md, not from the engine code:
# - each group's missing units are filled at its observed mean (on logs for a ratio); group a's fills move to
#   mean_a + s*delta and group b's to mean_b - s*delta, s = sign(mean_b - mean_a) (1 at 0);
# - the class is policy 4.2 on the refitted Welch 95% interval (exp for a ratio);
# - the target is the primary (complete-case) class: a delta-0 fill that already changes it gives delta 0;
# - after a delta-0 change, deltaBeyondMeanFill is the first delta whose class is neither the primary nor the mean-fill class;
# - a non-finite interval ('not_computable', overflow on logs) never counts as a change;
# - directions (policy 5.3, 19 November 2026): 'toward' as above; for C3, C4, C5 and C0_inconclusive also 'apart'
#   (s replaced by -s), each searched and recorded the same way (field `apart`);
# - computableTo (results-14): if the search meets 'not_computable' before it stops, the smallest delta whose class is not_computable.
# Search here differs from the engine's: a 20000-step grid on [0, h], then 2000 steps in each doubling range up to
# h * 2^40, then bisection in the first changed cell. The script also runs the old rule (target = the delta-0 filled
# class, not_computable counted as a change) on the same grid and records whether it differs.
# Base R only (qt, var, mean). Synthetic data from fixed seeds. Run: Rscript make_refs_tipping_two.R
# R 4.3.3, 19 November 2026. Writes refs-tipping-two.json beside this script.

klass <- function(lo, hi, kind, sesoi) {
  if (!is.finite(lo) || !is.finite(hi)) return("not_computable")
  nul <- if (kind == "ratio") 1 else 0
  ex <- lo > nul || hi < nul
  if (is.null(sesoi)) return(if (ex) "C0_difference" else "C0_inconclusive")
  dn <- if (kind == "ratio") 1 / sesoi else -sesoi; up <- sesoi
  if (ex) { if (lo >= up || hi <= dn) return("C1"); if (lo > dn && hi < up) return("C3"); return("C2") }
  if (lo > dn && hi < up) "C5" else "C4"
}
wci <- function(a, b) {
  va <- var(a) / length(a); vb <- var(b) / length(b); se <- sqrt(va + vb)
  df <- (va + vb)^2 / (va^2 / (length(a) - 1) + vb^2 / (length(b) - 1)); d <- mean(b) - mean(a)
  d + c(-1, 1) * qt(0.975, df) * se
}
cls_at <- function(a, b, miss, kind, sesoi, delta, dir = 1) {   # dir 1 'toward' (gap closes), -1 'apart' (policy 5.3, 19 Nov)
  s <- sign(mean(b) - mean(a)); if (s == 0) s <- 1; s <- s * dir
  A <- c(a, rep(mean(a) + s * delta, miss[1])); B <- c(b, rep(mean(b) - s * delta, miss[2]))
  ci <- wci(A, B); if (kind == "ratio") ci <- exp(ci)
  klass(ci[1], ci[2], kind, sesoi)
}
# grid of the search: dense on [0, h], then each doubling range
grid_of <- function(h) { g <- seq(0, h, length.out = 20001); for (k in 0:39) g <- c(g, seq(h * 2^k, h * 2^(k + 1), length.out = 2001)[-1]); g }
nc_at <- NA; nc_prev <- NA   # results-14: first grid cell with a not_computable class met by the new-rule scans
first_change <- function(f, g, same, track = TRUE) {
  for (k in 2:length(g)) { c <- f(g[k])
  if (track && c == "not_computable" && (is.na(nc_at) || g[k] < nc_at)) { nc_at <<- g[k]; nc_prev <<- g[k - 1] }
  if (!same(c)) {
    lo <- g[k - 1]; hi <- g[k]
    for (t in 1:100) { m <- (lo + hi) / 2; if (same(f(m))) lo <- m else hi <- m }
    return(hi)
  } }
  NA
}
cases <- list()
add <- function(id, a, b, miss, sesoi = NULL, log = FALSE) {
  a <- round(a, 3); b <- round(b, 3)
  la <- if (log) log(a) else a; lb <- if (log) log(b) else b
  kind <- if (log) "ratio" else "difference"
  f <- function(d) cls_at(la, lb, miss, kind, sesoi, d)
  ci0 <- wci(la, lb); if (log) ci0 <- exp(ci0)
  primary <- klass(ci0[1], ci0[2], kind, sesoi); base <- f(0)
  h <- max(1e-9, abs(mean(lb) - mean(la)) + sqrt(var(la) + var(lb))); g <- grid_of(h)
  same <- function(c) c == primary || c == "not_computable"
  run_dir <- function(f) {
    beyond <- NA; nc_at <<- NA; nc_prev <<- NA
    if (!same(base)) { delta <- 0; after <- base; beyond <- first_change(f, g, function(c) c %in% c(primary, base, "not_computable")) } else { delta <- first_change(f, g, same); after <- if (is.na(delta)) NA else f(delta) }
    comp <- NA; if (!is.na(nc_at)) { lo <- nc_prev; hi <- nc_at; for (t in 1:100) { m <- (lo + hi) / 2; if (f(m) == "not_computable") hi <- m else lo <- m }; comp <- hi }
    list(never = is.na(delta), delta = if (is.na(delta)) NULL else delta, after = if (is.na(delta)) NULL else after,
      beyond = if (identical(delta, 0)) (if (is.na(beyond)) "never" else beyond) else NULL,
      beyondAfter = if (identical(delta, 0) && !is.na(beyond)) f(beyond) else NULL, computableTo = if (is.na(comp)) NULL else comp)
  }
  tw <- run_dir(f); delta <- if (tw$never) NA else tw$delta; after <- if (tw$never) NA else tw$after
  both <- primary %in% c("C3", "C4", "C5", "C0_inconclusive")   # policy 5.3: both directions searched
  ap <- if (both) run_dir(function(d) cls_at(la, lb, miss, kind, sesoi, d, -1)) else NULL
  old <- first_change(f, g, function(c) c == base, track = FALSE)   # the old rule
  differs <- !identical(is.na(old), is.na(delta)) || (!is.na(old) && abs(old - delta) > 1e-8 * max(1, delta))
  cat(sprintf("%-26s primary %-16s base %-16s delta %-22s after %-16s old %-22s differs %s\n", id, primary, base,
              format(delta, digits = 17), after, format(old, digits = 17), differs))
  if (both) cat(sprintf("%-26s   apart: delta %-22s after %-16s beyond %s\n", id, format(if (ap$never) NA else ap$delta, digits = 17),
    if (ap$never) NA else ap$after, if (is.null(ap$beyond)) "-" else format(ap$beyond, digits = 17)))
  cases[[length(cases) + 1]] <<- list(id = id, a = a, b = b, missing = miss, sesoi = sesoi, log = log, primary = primary,
    base = base, never = tw$never, delta = tw$delta, after = tw$after, searchedTo = h * 2^40, beyond = tw$beyond,
    beyondAfter = tw$beyondAfter, oldDelta = if (is.na(old)) NULL else old, oldDiffers = differs, computableTo = tw$computableTo,
    both = both, apart = ap)
}
set.seed(20261119)
add("diff.nosesoi.1.1", rnorm(8, 10, 2), rnorm(8, 13, 2), c(1, 1))
add("diff.sesoi1.2.0", rnorm(10, 10, 1.5), rnorm(9, 12, 1.5), c(2, 0), sesoi = 1)
add("diff.sesoi2.0.3", rnorm(12, 5, 1), rnorm(12, 5.4, 1), c(0, 3), sesoi = 2)
add("diff.sesoi0.5.3.2", rnorm(15, 20, 3), rnorm(14, 26, 3), c(3, 2), sesoi = 0.5)
add("diff.negative.2.2", rnorm(9, 30, 4), rnorm(10, 22, 4), c(2, 2), sesoi = 3)
add("diff.c3.4.4", rnorm(40, 0, 0.5), rnorm(40, 0.5, 0.5), c(4, 4), sesoi = 2)
add("ratio.sesoi1.25.2.1", rlnorm(10, 1, 0.3), rlnorm(10, 1.5, 0.3), c(2, 1), sesoi = 1.25, log = TRUE)
add("ratio.nosesoi.1.1", rlnorm(7, 2, 0.5), rlnorm(8, 2.6, 0.5), c(1, 1), log = TRUE)
# small groups, many missing: the mean fill alone narrows the interval and can change the class (meanfill.ratio.3.3
# and ratio.nosesoi.1.1 do; the others are near the boundary but keep their class)
add("small.diff.4.4", rnorm(5, 10, 3), rnorm(5, 14, 3), c(4, 4))
add("small.diff.sesoi.3.3", rnorm(6, 10, 2), rnorm(6, 12.5, 2), c(3, 3), sesoi = 1)
for (k in 1:4) add(paste0("near.", k, ".3.3"), rnorm(5, 10, 3), rnorm(5, 13.5, 3), c(3, 3))
add("meanfill.ratio.3.3", rlnorm(5, 2, 0.4), rlnorm(5, 2.5, 0.4), c(3, 3), sesoi = 1.5, log = TRUE)
# inconclusive on logs: no class change, the interval overflows at huge delta (old rule counted that as a change)
add("overflow.ratio.1.0", rlnorm(8, 1, 0.5), rlnorm(8, 1.05, 0.5), c(1, 0), log = TRUE)
add("ratio.c4.2.2", rlnorm(10, 2, 0.6), rlnorm(10, 2.1, 0.6), c(2, 2), sesoi = 1.25, log = TRUE)
add("never.diff.0.1", c(1, 2, 3, 4, 5), c(1.1, 2.1, 2.9, 4.2, 5.0), c(0, 1))
tojson <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) { if (!is.null(names(x))) return(paste0("{", paste0('"', names(x), '":', vapply(x, tojson, ""), collapse = ","), "}"))
    return(paste0("[", paste(vapply(x, tojson, ""), collapse = ",\n"), "]")) }
  if (is.logical(x)) return(if (length(x) == 1) tolower(as.character(x)) else paste0("[", paste(tolower(x), collapse = ","), "]"))
  if (is.character(x)) return(paste0('"', x, '"'))
  v <- formatC(x, digits = 17, format = "g"); if (length(x) == 1 && is.null(attr(x, "arr"))) v else paste0("[", paste(v, collapse = ","), "]")
}
for (i in seq_along(cases)) for (k in c("a", "b", "missing")) attr(cases[[i]][[k]], "arr") <- TRUE
out <- paste0('{"meta":{"R":"', R.version$major, ".", R.version$minor, '","made":"2026-11-19"},\n"cases":', tojson(cases), "}\n")
here <- tryCatch(dirname(normalizePath(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)))), error = function(e) ".")
writeLines(out, file.path(here, "refs-tipping-two.json"))
