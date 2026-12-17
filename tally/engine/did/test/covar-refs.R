# Makes covar-refs.json: R fixest::sunab and didimputation with time-varying covariates (numbers only, no code read or copied) on
# synthetic seeded staggered panels. Run in this folder: R_LIBS=/tmp/Rlib Rscript covar-refs.R
suppressMessages({ library(fixest); library(didimputation) })
js <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) { if (!is.null(names(x))) return(paste0("{", paste0('"', names(x), '":', sapply(x, js), collapse = ","), "}")); return(paste0("[", paste(sapply(x, js), collapse = ","), "]")) }
  if (is.character(x)) { if (length(x) == 1) return(paste0('"', x, '"')); return(paste0("[", paste0('"', x, '"', collapse = ","), "]")) }
  v <- ifelse(is.finite(x), sprintf("%.15g", x), "null")
  if (length(x) == 1) v else paste0("[", paste(v, collapse = ","), "]")
}
sim <- function(seed, n, T, starts, shares, a = 0) {   # effects start a periods before g; x1, x2 time-varying
  set.seed(seed)
  g <- sample(starts, n, replace = TRUE, prob = shares)
  al <- rnorm(n); sl <- runif(n, -1, 1)
  do.call(rbind, lapply(1:n, function(i) {
    t <- 1:T
    x1 <- 0.5 * al[i] + 0.3 * t * (g[i] > 0) + rnorm(T)
    x2 <- sl[i] * t / T + rnorm(T, 0, 0.5)
    data.frame(id = i, t = t, g = g[i], x1 = x1, x2 = x2,
      y = al[i] + 0.3 * t + 0.1 * t^1.5 / T + 0.8 * x1 - 0.5 * x2 +
          ifelse(g[i] > 0 & t >= g[i] - a, 1 + 0.2 * g[i] + 0.4 * (t - g[i]), 0) + rnorm(T))
  }))
}
lastAsControl <- function(d, a) { gmax <- max(d$g); d <- d[d$t < gmax - a, ]; d$g[d$g == gmax] <- 0; d }
sa <- function(d, xs, a) {
  f <- feols(as.formula(paste("y ~ sunab(g, t, ref.p = -1 -", a, ") +", paste(xs, collapse = " + "), "| id + t")), data = d, cluster = ~id)
  cs <- summary(f, agg = FALSE); cc <- coef(cs); ss <- se(cs)
  cell <- grepl("^t::", names(cc))
  per <- summary(f); pc <- coef(per); pc <- pc[grepl("^t::", names(pc))]; ps <- se(per)[names(pc)]
  att <- summary(f, agg = "ATT")
  list(cells = list(name = names(cc)[cell], est = unname(cc[cell]), se = unname(ss[cell])),
       x = list(est = unname(cc[xs]), se = unname(ss[xs])),
       byPeriod = list(name = names(pc), est = unname(pc), se = unname(ps)),
       overall = c(unname(coef(att)["ATT"]), unname(se(att)["ATT"])))
}
shift <- function(d, a) { d$gs <- ifelse(d$g > 0, d$g - a, 0); d$post <- as.numeric(d$g > 0 & d$t >= d$g); d }
bjs <- function(d, xs, a) {
  d <- shift(d, a); fs <- as.formula(paste("~", paste(xs, collapse = " + "), "| id + t"))
  o <- did_imputation(d, yname = "y", gname = "gs", tname = "t", idname = "id", first_stage = fs, wtr = "post")
  h <- did_imputation(d, yname = "y", gname = "gs", tname = "t", idname = "id", first_stage = fs, horizon = TRUE)
  # first-stage coefficients on the untreated observations (the same regression)
  u <- d[d$gs == 0 | d$t < d$gs, ]
  f1 <- feols(as.formula(paste("y ~", paste(xs, collapse = " + "), "| id + t")), u)
  list(overall = c(o$estimate, o$std.error), byPeriod = list(e = as.numeric(h$term) - a, est = h$estimate, se = h$std.error),
       x = unname(coef(f1)[xs]))
}
pt <- function(d, xs, a, leads) {
  d <- shift(d, a); fs <- as.formula(paste("~", paste(xs, collapse = " + "), "| id + t"))
  o <- did_imputation(d, "y", "gs", "t", "id", first_stage = fs, pretrends = if (isTRUE(leads)) TRUE else leads + a)
  o <- o[o$term != "treat", ]
  u <- d[d$gs == 0 | d$t < d$gs, ]
  e <- ifelse(u$gs > 0, u$t - u$gs, -1e6)
  keep <- as.numeric(o$term)
  u$lead <- ifelse(e %in% keep, e, -1e6)
  f <- feols(as.formula(paste("y ~ i(lead, ref = -1e6) +", paste(xs, collapse = " + "), "| id + t")), u, cluster = ~id)
  w <- wald(f, keep = "^lead::", print = FALSE)
  li <- grepl("^lead::", names(coef(f)))
  list(e = keep - a, est = o$estimate, se = o$std.error, waldF = w$stat, df1 = w$df1, df2 = w$df2, p = w$p,
       fixestEst = unname(coef(f)[li]), fixestSe = unname(se(f)[li]), x = list(est = unname(coef(f)[xs]), se = unname(se(f)[xs])))
}
cases <- list(
  list(id = "nt.x1", seed = 21, n = 80, T = 8, starts = c(0, 3, 5, 7), shares = c(.3, .25, .25, .2), xs = "x1", a = 0, ctl = "never", leads = list(TRUE, c(-2, -3))),
  list(id = "nonever.x2", seed = 22, n = 80, T = 8, starts = c(3, 5, 7), shares = c(.4, .35, .25), xs = c("x1", "x2"), a = 0, ctl = "auto", leads = list(TRUE)),
  list(id = "last.x2", seed = 23, n = 90, T = 9, starts = c(0, 4, 6, 8), shares = c(.25, .25, .25, .25), xs = c("x1", "x2"), a = 0, ctl = "last", leads = list(TRUE)),
  list(id = "first.x2", seed = 24, n = 75, T = 7, starts = c(0, 1, 3, 5), shares = c(.3, .2, .25, .25), xs = c("x2", "x1"), a = 0, ctl = "never", leads = list(TRUE, c(-2))),
  list(id = "a1.x1", seed = 25, n = 90, T = 9, starts = c(0, 4, 6, 8), shares = c(.3, .25, .25, .2), xs = "x1", a = 1, ctl = "never", leads = list(TRUE)))
out <- lapply(cases, function(c) {
  a <- c$a
  d <- sim(c$seed, c$n, c$T, c$starts, c$shares, a)
  dr <- d[!(d$g > 0 & d$g - a <= 1), ]   # no period before g - a: left out (as Tally does)
  ds <- if (c$ctl == "never") dr else lastAsControl(dr, a)
  db <- if (c$ctl == "auto") lastAsControl(dr, a) else dr
  x <- setNames(lapply(c("x1", "x2"), function(v) d[[v]]), c("x1", "x2"))[c$xs]
  list(id = c$id, controlGroup = if (c$ctl == "last") "lasttreated" else "nevertreated", anticipation = a, xs = c$xs,
       data = list(id = d$id, t = d$t, g = d$g, y = d$y, x = x),
       sunab = sa(ds, c$xs, a), imputation = bjs(db, c$xs, a),
       pretrends = lapply(c$leads, function(l) c(list(leads = if (isTRUE(l)) "all" else l), pt(db, c$xs, a, l))))
})
cat(paste0('{"tool":"R ', R.version$major, ".", R.version$minor, "; fixest ", packageVersion("fixest"), "; didimputation ",
  packageVersion("didimputation"), '","cases":', js(out), "}\n"), file = "covar-refs.json")
