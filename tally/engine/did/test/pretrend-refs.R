# Makes pretrend-refs.json: R didimputation (pretrends) lead estimates and SEs, and fixest::wald on the same
# untreated-observation regression for the joint test (numbers only, no code read or copied), on synthetic
# seeded staggered panels. Run in this folder: R_LIBS=/tmp/Rlib Rscript pretrend-refs.R
suppressMessages({ library(fixest); library(didimputation) })
js <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) { if (!is.null(names(x))) return(paste0("{", paste0('"', names(x), '":', sapply(x, js), collapse = ","), "}")); return(paste0("[", paste(sapply(x, js), collapse = ","), "]")) }
  if (is.character(x)) { if (length(x) == 1) return(paste0('"', x, '"')); return(paste0("[", paste0('"', x, '"', collapse = ","), "]")) }
  v <- ifelse(is.finite(x), sprintf("%.15g", x), "null")
  if (length(x) == 1) v else paste0("[", paste(v, collapse = ","), "]")
}
sim <- function(seed, n, times, starts, shares, trend = 0) {   # trend: a pre-trend in ever-treated units
  set.seed(seed)
  g <- sample(starts, n, replace = TRUE, prob = shares)
  a <- rnorm(n)
  do.call(rbind, lapply(1:n, function(i) data.frame(id = i, t = times, g = g[i],
    y = a[i] + 0.3 * times + 0.1 * times^1.5 / max(times) + (g[i] > 0) * trend * (times - g[i]) +
        ifelse(g[i] > 0 & times >= g[i], 1 + 0.2 * g[i] + 0.4 * (times - g[i]), 0) + rnorm(length(times), 0, 1))))
}
lastAsControl <- function(d) { gmax <- max(d$g); d <- d[d$t < gmax, ]; d$g[d$g == gmax] <- 0; d }
pt <- function(d, leads) {
  o <- if (isTRUE(leads)) did_imputation(d, "y", "g", "t", "id", pretrends = TRUE) else did_imputation(d, "y", "g", "t", "id", pretrends = leads)
  o <- o[o$term != "treat", ]
  u <- d[d$g == 0 | d$t < d$g, ]
  e <- ifelse(u$g > 0, u$t - u$g, -1e6)
  keep <- as.numeric(o$term)
  u$lead <- ifelse(e %in% keep, e, -1e6)
  f <- feols(y ~ i(lead, ref = -1e6) | id + t, u, cluster = ~id)
  w <- wald(f, print = FALSE)
  list(e = keep, est = o$estimate, se = o$std.error, waldF = w$stat, df1 = w$df1, df2 = w$df2, p = w$p,
       fixestEst = unname(coef(f)), fixestSe = unname(se(f)))
}
cases <- list(
  list(id = "nt1", seed = 1, n = 60, times = 1:8, starts = c(0, 3, 5, 7), shares = c(.3, .25, .25, .2), leads = list(TRUE, c(-1, -2))),
  list(id = "nolast", seed = 3, n = 70, times = 1:8, starts = c(3, 5, 7), shares = c(.4, .35, .25), leads = list(TRUE, c(-3))),
  list(id = "first", seed = 5, n = 75, times = 1:7, starts = c(0, 1, 3, 5), shares = c(.3, .2, .25, .25), leads = list(TRUE)),
  list(id = "gapped", seed = 6, n = 80, times = c(1, 2, 4, 5, 7, 8), starts = c(0, 4, 7), shares = c(.3, .4, .3), leads = list(TRUE, c(-2))),
  list(id = "pretrend", seed = 7, n = 120, times = 1:10, starts = c(0, 4, 6, 9), shares = c(.25, .25, .25, .25), trend = 0.15, leads = list(TRUE, c(-1, -2, -3))))
out <- lapply(cases, function(cs) {
  d <- sim(cs$seed, cs$n, cs$times, cs$starts, cs$shares, if (is.null(cs$trend)) 0 else cs$trend)
  dr <- d[d$g != min(cs$times), ]   # units treated in the first period are left out (as Tally does)
  if (!any(dr$g == 0)) dr <- lastAsControl(dr)
  list(id = cs$id, data = list(id = d$id, t = d$t, g = d$g, y = d$y),
       runs = lapply(cs$leads, function(l) list(leads = if (isTRUE(l)) "all" else l, r = pt(dr, l))))
})
cat(paste0('{"tool":"R ', R.version$major, ".", R.version$minor, "; fixest ", packageVersion("fixest"), "; didimputation ",
  packageVersion("didimputation"), '","cases":', js(out), "}\n"), file = "pretrend-refs.json")
