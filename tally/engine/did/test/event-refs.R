# Makes event-refs.json: R fixest::sunab and didimputation (numbers only, no code read or copied) on
# synthetic seeded staggered panels. Run in this folder: R_LIBS=/tmp/Rlib Rscript event-refs.R
suppressMessages({ library(fixest); library(didimputation) })
js <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) { if (!is.null(names(x))) return(paste0("{", paste0('"', names(x), '":', sapply(x, js), collapse = ","), "}")); return(paste0("[", paste(sapply(x, js), collapse = ","), "]")) }
  if (is.character(x)) { if (length(x) == 1) return(paste0('"', x, '"')); return(paste0("[", paste0('"', x, '"', collapse = ","), "]")) }
  v <- ifelse(is.finite(x), sprintf("%.15g", x), "null")
  if (length(x) == 1) v else paste0("[", paste(v, collapse = ","), "]")
}
sim <- function(seed, n, T, starts, shares) {
  set.seed(seed)
  g <- sample(starts, n, replace = TRUE, prob = shares)
  a <- rnorm(n)
  do.call(rbind, lapply(1:n, function(i) data.frame(id = i, t = 1:T, g = g[i],
    y = a[i] + 0.3 * (1:T) + 0.1 * (1:T)^1.5 / T +
        ifelse(g[i] > 0 & (1:T) >= g[i], 1 + 0.2 * g[i] + 0.4 * ((1:T) - g[i]), 0) + rnorm(T, 0, 1))))
}
sa <- function(d) {   # d: never treated coded 0
  f <- feols(y ~ sunab(g, t) | id + t, data = d, cluster = ~id)
  cs <- summary(f, agg = FALSE); cc <- coef(cs); cn <- names(cc)
  per <- summary(f); pc <- coef(per)
  att <- summary(f, agg = "ATT")
  list(cells = list(name = cn, est = unname(cc), se = unname(se(cs))),
       byPeriod = list(name = names(pc), est = unname(pc), se = unname(se(per))),
       overall = c(unname(coef(att)["ATT"]), unname(se(att)["ATT"])))
}
bjs <- function(d) {
  o <- did_imputation(d, yname = "y", gname = "g", tname = "t", idname = "id")
  h <- did_imputation(d, yname = "y", gname = "g", tname = "t", idname = "id", horizon = TRUE)
  list(overall = c(o$estimate, o$std.error), byPeriod = list(e = as.numeric(h$term), est = h$estimate, se = h$std.error))
}
lastAsControl <- function(d) { gmax <- max(d$g); d <- d[d$t < gmax, ]; d$g[d$g == gmax] <- 0; d }
cases <- list(
  list(id = "nt1", seed = 1, n = 60, T = 8, starts = c(0, 3, 5, 7), shares = c(.3, .25, .25, .2), sa = "never"),
  list(id = "nt2", seed = 2, n = 90, T = 6, starts = c(0, 2, 4), shares = c(.2, .5, .3), sa = "never"),
  list(id = "nolast", seed = 3, n = 70, T = 8, starts = c(3, 5, 7), shares = c(.4, .35, .25), sa = "auto"),
  list(id = "last", seed = 4, n = 80, T = 9, starts = c(0, 4, 6, 8), shares = c(.25, .25, .25, .25), sa = "last"),
  list(id = "first", seed = 5, n = 75, T = 7, starts = c(0, 1, 3, 5), shares = c(.3, .2, .25, .25), sa = "never"))
out <- lapply(cases, function(cs) {
  d <- sim(cs$seed, cs$n, cs$T, cs$starts, cs$shares)
  dr <- d[d$g != 1, ]   # units treated in the first period have no pre-period: left out (as Tally does)
  ds <- if (cs$sa == "never") dr else lastAsControl(dr)
  db <- if (cs$sa == "auto") lastAsControl(dr) else dr
  list(id = cs$id, controlGroup = if (cs$sa == "last") "lasttreated" else "nevertreated",
       data = list(id = d$id, t = d$t, g = d$g, y = d$y), sunab = sa(ds), imputation = bjs(db))
})
cat(paste0('{"tool":"R ', R.version$major, ".", R.version$minor, "; fixest ", packageVersion("fixest"), "; didimputation ",
  packageVersion("didimputation"), '","cases":', js(out), "}\n"), file = "event-refs.json")
