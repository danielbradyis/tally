# Makes weights-refs.json: sampling weights (one per unit) in R did (weightsname), fixest sunab (weights =),
# didimputation (wname) and its pretrends, plus gapped-period panels with time-varying covariates (did-6).
# Numbers only, no code read or copied (did, fixest are GPL). Run in this folder: Rscript weights-refs.R
suppressMessages({ library(did); library(fixest); library(didimputation) })
js <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) { if (!is.null(names(x))) return(paste0("{", paste0('"', names(x), '":', sapply(x, js), collapse = ","), "}")); return(paste0("[", paste(sapply(x, js), collapse = ","), "]")) }
  if (is.character(x)) { if (length(x) == 1) return(paste0('"', x, '"')); return(paste0("[", paste0('"', x, '"', collapse = ","), "]")) }
  v <- ifelse(is.finite(x), sprintf("%.15g", x), "null")
  if (length(x) == 1) v else paste0("[", paste(v, collapse = ","), "]")
}
# periods: observed periods (may have gaps); weights w per unit (heterogeneous effects in w, so weighting matters);
# x0 fixed per unit (for did), x1, x2 time-varying.
sim <- function(seed, n, periods, starts, shares, a = 0, weighted = TRUE) {
  set.seed(seed)
  g <- sample(starts, n, replace = TRUE, prob = shares)
  al <- rnorm(n); sl <- runif(n, -1, 1); x0 <- rnorm(n)
  w <- if (weighted) round(exp(runif(n, -1, 1)), 4) else rep(1, n)
  T <- max(periods)
  do.call(rbind, lapply(1:n, function(i) {
    t <- periods
    x1 <- 0.5 * al[i] + 0.3 * t * (g[i] > 0) + rnorm(length(t))
    x2 <- sl[i] * t / T + rnorm(length(t), 0, 0.5)
    data.frame(id = i, t = t, g = g[i], w = w[i], x0 = x0[i], x1 = x1, x2 = x2,
      y = al[i] + 0.3 * t + 0.4 * x0[i] * t / T + 0.8 * x1 - 0.5 * x2 +
          ifelse(g[i] > 0 & t >= g[i] - a, 1 + 0.2 * g[i] + 0.4 * (t - g[i]) + 0.8 * (w[i] - 1), 0) + rnorm(length(t)))
  }))
}
csrun <- function(d, cg, est, ant, xf, base = "varying") {
  r <- att_gt(yname = "y", tname = "t", idname = "id", gname = "g", xformla = xf, data = d, control_group = cg, weightsname = "w",
              est_method = est, base_period = base, anticipation = ant, bstrap = FALSE, cband = FALSE, print_details = FALSE)
  out <- list(controlGroup = cg, estMethod = est, basePeriod = base, xs = all.vars(xf), cells = list(g = r$group, t = r$t, att = r$att, se = r$se))
  for (ty in c("simple", "group", "dynamic", "calendar")) {
    a <- aggte(r, type = ty, bstrap = FALSE, cband = FALSE, na.rm = TRUE)
    o <- list(overall = c(a$overall.att, a$overall.se))
    if (ty != "simple") { o$key <- a$egt; o$att <- a$att.egt; o$se <- a$se.egt }
    out[[ty]] <- o
  }
  out
}
lastAsControl <- function(d, a) { gmax <- max(d$g); d <- d[d$t < gmax - a, ]; d$g[d$g == gmax] <- 0; d }
# fixest on period ranks (so ref.p = -1 is the last observed period before g - a, as Tally); cells mapped back.
sa <- function(d, xs, a, W) {
  P <- sort(unique(d$t)); d$tr <- match(d$t, P); d$gr <- ifelse(d$g > 0, match(d$g, P), 0)
  stopifnot(all(d$g == 0 | d$g %in% P))
  fm <- as.formula(paste("y ~ sunab(gr, tr, ref.p = -1 -", a, ")", if (length(xs)) paste("+", paste(xs, collapse = " + ")) else "", "| id + t"))
  f <- if (W) feols(fm, data = d, cluster = ~id, weights = ~w) else feols(fm, data = d, cluster = ~id)
  cs <- summary(f, agg = FALSE); cc <- coef(cs); V <- vcov(cs)
  cell <- grepl("^tr::", names(cc))
  m <- regmatches(names(cc)[cell], regexec("^tr::(-?[0-9]+):cohort::([0-9]+)$", names(cc)[cell]))
  er <- sapply(m, function(z) as.numeric(z[2])); gr <- sapply(m, function(z) as.numeric(z[3]))
  gg <- P[gr]; tt <- P[gr + er]; e <- tt - gg
  att <- summary(f, agg = "ATT")
  # by period in units of t: cohort-share weights (shares as fixest's own ATT, checked equal to its overall below)
  sh <- tapply(if (W) d$w[!duplicated(d$id)] else rep(1, sum(!duplicated(d$id))), d$gr[!duplicated(d$id)], sum)
  bc <- cc[cell]; Vc <- V[cell, cell]
  aggr <- function(idx) { s <- sh[as.character(gr[idx])]; wv <- s / sum(s); c(sum(wv * bc[idx]), sqrt(drop(t(wv) %*% Vc[idx, idx, drop = FALSE] %*% wv))) }
  es <- sort(unique(e)); bp <- t(sapply(es, function(v) aggr(which(e == v))))
  list(cells = list(g = gg, t = tt, est = unname(bc), se = unname(sqrt(diag(Vc)))),
       x = list(est = unname(cc[xs]), se = unname(sqrt(diag(V))[xs])),
       byPeriod = list(e = es, est = bp[, 1], se = bp[, 2]), overall = c(unname(coef(att)["ATT"]), unname(se(att)["ATT"])),
       overallOwnShares = aggr(which(e >= 0)),
       # no gaps: fixest's own by-period aggregation (period ranks equal periods less the first)
       fixestByPeriod = if (all(diff(P) == 1)) { pc <- coef(summary(f)); k <- grepl("^tr::", names(pc)); list(est = unname(pc[k]), se = unname(se(summary(f))[k])) } else NULL)
}
shift <- function(d, a) { d$gs <- ifelse(d$g > 0, d$g - a, 0); d$post <- as.numeric(d$g > 0 & d$t >= d$g); d }
bjs <- function(d, xs, a, W) {
  d <- shift(d, a); fs <- if (length(xs)) as.formula(paste("~", paste(xs, collapse = " + "), "| id + t")) else NULL
  wn <- if (W) "w" else NULL
  o <- did_imputation(d, yname = "y", gname = "gs", tname = "t", idname = "id", first_stage = fs, wtr = "post", wname = wn)
  h <- did_imputation(d, yname = "y", gname = "gs", tname = "t", idname = "id", first_stage = fs, horizon = TRUE, wname = wn)
  u <- d[d$gs == 0 | d$t < d$gs, ]
  x <- if (length(xs)) { f1 <- feols(as.formula(paste("y ~", paste(xs, collapse = " + "), "| id + t")), u, weights = if (W) ~w else NULL); unname(coef(f1)[xs]) } else NULL
  # horizons: didimputation's term is t - gs; Tally's e = t - g
  hh <- as.numeric(h$term)
  sets <- c(list(d$t >= d$g), lapply(hh, function(v) d$t - d$gs == v))
  V <- bjsv(d, xs, W, sets)
  list(overall = c(o$estimate, o$std.error), byPeriod = list(e = hh - a, est = h$estimate, se = h$std.error), x = x,
       own = list(est = V[1, ], se = V[2, ], vy = V[3, ], vyDidimputation = V[4, ]))
}
# BJS Theorem 3 SE written out here (Matrix, base R), with the implied weights of the weighted point estimate:
# v = w~ on treated rows, v = -w_u z'(Z0' W Z0)^-1 Z1' w~ on untreated rows, so sum(v y) equals the estimate.
# didimputation 0.5.1 (MIT) uses Z0' W^2 Z0 and Z1' W w~ instead (rows of Z scaled by w); with unit weights the
# two agree. vyDidimputation: sum(v y) with its v, which then differs from the estimate.
bjsv <- function(d, xs, W, sets) {
  om <- if (W) d$w else rep(1, nrow(d))
  tr <- d$gs > 0 & d$t >= d$gs
  Z <- Matrix::sparse.model.matrix(as.formula(paste("~ 0 + factor(id) + factor(t)", if (length(xs)) paste("+", paste(xs, collapse = " + ")) else "")), d)
  Z0 <- Z[!tr, ]; Z1 <- Z[tr, ]
  S <- Matrix::crossprod(Z0, Z0 * om[!tr]); S2 <- Matrix::crossprod(Z0 * om[!tr])
  theta <- Matrix::solve(S, Matrix::crossprod(Z0, om[!tr] * d$y[!tr]))
  adj <- d$y - as.vector(Z %*% theta)
  key <- paste(d$gs, d$t - d$gs)
  sapply(sets, function(s) {
    wt <- ifelse(s & tr, om, 0); wt <- wt / sum(wt)
    v <- wt; v[!tr] <- -om[!tr] * as.vector(Z0 %*% Matrix::solve(S, Matrix::crossprod(Z1, wt[tr])))
    vd <- wt; vd[!tr] <- -om[!tr] * as.vector(Z0 %*% Matrix::solve(S2, Matrix::crossprod(Z1 * om[tr], wt[tr])))
    tau <- ave(v^2 * adj, key, FUN = sum) / ave(v^2, key, FUN = sum)
    eps <- ifelse(tr, adj - ifelse(is.finite(tau), tau, 0), adj)
    c(sum(wt * adj), sqrt(sum(tapply(v * eps, d$id, sum)^2)), sum(v * d$y), sum(vd * d$y))
  })
}
pt <- function(d, xs, a, W) {
  d <- shift(d, a); fs <- if (length(xs)) as.formula(paste("~", paste(xs, collapse = " + "), "| id + t")) else NULL
  o <- did_imputation(d, "y", "gs", "t", "id", first_stage = fs, pretrends = TRUE, wname = if (W) "w" else NULL)
  o <- o[o$term != "treat", ]
  u <- d[d$gs == 0 | d$t < d$gs, ]
  e <- ifelse(u$gs > 0, u$t - u$gs, -1e6)
  keep <- as.numeric(o$term)
  u$lead <- ifelse(e %in% keep, e, -1e6)
  f <- feols(as.formula(paste("y ~ i(lead, ref = -1e6)", if (length(xs)) paste("+", paste(xs, collapse = " + ")) else "", "| id + t")), u, cluster = ~id, weights = if (W) ~w else NULL)
  wd <- wald(f, keep = "^lead::", print = FALSE)
  li <- grepl("^lead::", names(coef(f)))
  list(leads = "all", e = keep - a, est = o$estimate, se = o$std.error, waldF = wd$stat, df1 = wd$df1, df2 = wd$df2, p = wd$p,
       fixestEst = unname(coef(f)[li]), fixestSe = unname(se(f)[li]),
       x = if (length(xs)) list(est = unname(coef(f)[xs]), se = unname(se(f)[xs])) else NULL)
}
cases <- list(
  list(id = "w.nt", seed = 31, n = 90, periods = 1:8, starts = c(0, 3, 5, 7), shares = c(.3, .25, .25, .2), xs = character(0), a = 0, ctl = "never", W = TRUE,
       cs = list(list("notyettreated", "dr", ~1), list("nevertreated", "reg", ~1))),
  list(id = "w.x", seed = 32, n = 100, periods = 1:7, starts = c(0, 3, 4, 6), shares = c(.3, .25, .25, .2), xs = c("x1", "x2"), a = 0, ctl = "never", W = TRUE,
       cs = list(list("notyettreated", "dr", ~x0), list("nevertreated", "reg", ~x0), list("nevertreated", "dr", ~x0), list("notyettreated", "dr", ~x0, "universal"))),
  list(id = "w.nonever", seed = 33, n = 80, periods = 1:8, starts = c(3, 5, 7), shares = c(.4, .35, .25), xs = "x1", a = 0, ctl = "auto", W = TRUE,
       cs = list(list("notyettreated", "dr", ~1))),
  list(id = "w.last.a1", seed = 34, n = 90, periods = 1:9, starts = c(0, 4, 6, 8), shares = c(.25, .25, .25, .25), xs = "x1", a = 1, ctl = "last", W = TRUE,
       cs = list(list("notyettreated", "dr", ~1))),
  list(id = "gap.x.w", seed = 35, n = 90, periods = c(1, 2, 3, 5, 6, 8, 9), starts = c(0, 3, 5, 8), shares = c(.3, .25, .25, .2), xs = c("x1", "x2"), a = 0, ctl = "never", W = TRUE, cs = list()),
  list(id = "gap.x", seed = 36, n = 80, periods = c(1, 3, 4, 6, 7, 8), starts = c(0, 4, 6, 7), shares = c(.3, .25, .25, .2), xs = "x1", a = 0, ctl = "never", W = FALSE, cs = list()))
out <- lapply(cases, function(c) {
  a <- c$a
  d <- sim(c$seed, c$n, c$periods, c$starts, c$shares, a, c$W)
  first <- min(c$periods)
  dr <- d[!(d$g > 0 & d$g - a <= first), ]
  ds <- if (c$ctl == "never") dr else lastAsControl(dr, a)
  db <- if (c$ctl == "auto") lastAsControl(dr, a) else dr
  x <- setNames(lapply(c$xs, function(v) d[[v]]), c$xs)
  data <- list(id = d$id, t = d$t, g = d$g, y = d$y)
  if (length(c$xs)) data$x <- x
  if (c$W) data$w <- d$w
  res <- list(id = c$id, controlGroup = if (c$ctl == "last") "lasttreated" else "nevertreated", anticipation = a, xs = c$xs, weighted = c$W,
       data = data, x0 = d$x0,
       sunab = sa(ds, c$xs, a, c$W), imputation = bjs(db, c$xs, a, c$W), pretrends = pt(db, c$xs, a, c$W))
  res$cs <- lapply(c$cs, function(s) c(list(anticipation = a), csrun(d, s[[1]], s[[2]], a, s[[3]], if (length(s) > 3) s[[4]] else "varying")))
  res
})
cat(paste0('{"tool":"R ', R.version$major, ".", R.version$minor, "; did ", packageVersion("did"), "; fixest ", packageVersion("fixest"), "; didimputation ",
  packageVersion("didimputation"), '","cases":', js(out), "}\n"), file = "weights-refs.json")
