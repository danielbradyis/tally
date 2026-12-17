# Makes did7-refs.json (did-7). Numbers only, no code read or copied (did, fixest are GPL). Run in this folder:
#   Rscript did7-refs.R            (R 4.6.2, did 2.5.1, fixest 0.14.2; about 3 minutes)
# 1. Weighted multiplier-bootstrap bands, R did att_gt(bstrap = TRUE, cband = TRUE, weightsname = "w") and
#    aggte(type = "dynamic", cband = TRUE): the sup-t critical value and bootstrap SE of every cell, for S seeds
#    (biters = 999). R's multiplier draws cannot be fed from outside, so the check is on the distribution.
# 2. Imputation first stage: feols(y ~ x | id + t, untreated observations, weights, cluster = ~id), coefficient
#    and SE (fixest default small-sample correction, singletons removed), and the pre-trend regression with
#    every lead but the one nearest 0 on the same observations (lead SEs, wald F, df2, p).
suppressMessages({ library(did); library(fixest) })
js <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) { if (!is.null(names(x))) return(paste0("{", paste0('"', names(x), '":', sapply(x, js), collapse = ","), "}")); return(paste0("[", paste(sapply(x, js), collapse = ","), "]")) }
  if (is.character(x)) { if (length(x) == 1) return(paste0('"', x, '"')); return(paste0("[", paste0('"', x, '"', collapse = ","), "]")) }
  v <- ifelse(is.finite(x), sprintf("%.15g", x), "null")
  if (length(x) == 1) v else paste0("[", paste(v, collapse = ","), "]")
}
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
S <- 1000
boot <- function(d, xf, est) {
  one <- function(s) {
    set.seed(s)
    r <- att_gt("y", "t", "id", "g", xformla = xf, data = d, control_group = "notyettreated", est_method = est, weightsname = "w",
                bstrap = TRUE, cband = TRUE, biters = 999)
    e <- aggte(r, type = "dynamic", cband = TRUE, bstrap = TRUE, biters = 999)
    list(gt = c(r$c, r$se), ev = c(e$crit.val.egt, e$se.egt))
  }
  o <- lapply(1:S, one)
  r0 <- att_gt("y", "t", "id", "g", xformla = xf, data = d, control_group = "notyettreated", est_method = est, weightsname = "w", bstrap = FALSE)
  e0 <- aggte(r0, type = "dynamic", bstrap = FALSE)
  G <- do.call(rbind, lapply(o, `[[`, "gt")); E <- do.call(rbind, lapply(o, `[[`, "ev"))
  list(g = r0$group, t = r0$t, seAnalytic = r0$se, e = e0$egt,
       critGt = G[, 1], seGtMean = colMeans(G[, -1]), seGtSd = apply(G[, -1], 2, sd),
       critEv = E[, 1], seEvMean = colMeans(E[, -1]), seEvSd = apply(E[, -1], 2, sd))
}
fs <- function(d, xs, a, W) {
  d$gs <- ifelse(d$g > 0, d$g - a, 0)
  u <- d[d$gs == 0 | d$t < d$gs, ]
  f <- feols(as.formula(paste("y ~", paste(xs, collapse = " + "), "| id + t")), u, weights = if (W) ~w else NULL, cluster = ~id)
  o <- list(est = unname(coef(f)[xs]), se = unname(se(f)[xs]), nobs = nobs(f))
  # pre-trend regression on the same observations (leads 'all': every observed lead but the one nearest 0)
  e <- ifelse(u$gs > 0, u$t - u$gs, -1e6); L <- sort(unique(e[e > -1e6])); keep <- L[-length(L)]
  u$lead <- ifelse(e %in% keep, e, -1e6)
  p <- feols(as.formula(paste("y ~ i(lead, ref = -1e6) +", paste(xs, collapse = " + "), "| id + t")), u, weights = if (W) ~w else NULL, cluster = ~id)
  li <- grepl("^lead::", names(coef(p)))
  if (sum(li) != length(keep)) return(c(o, list(pt = NULL)))   # fixest dropped a collinear lead (Tally refuses): no case
  wd <- wald(p, keep = "^lead::", print = FALSE)
  c(o, list(pt = list(e = keep - a, est = unname(coef(p)[li]), se = unname(se(p)[li]), waldF = wd$stat, df2 = wd$df2, p = wd$p)))
}
dat <- function(d, xs) c(list(id = d$id, t = d$t, g = d$g, y = d$y, w = d$w), setNames(lapply(xs, function(x) d[[x]]), xs))
fsSpec <- list(
  list(id = "fs-w-2x", seed = 711, n = 150, periods = 1:7, starts = c(0, 4, 5, 6), shares = c(.3, .25, .25, .2), a = 0, W = TRUE, xs = c("x1", "x2")),
  list(id = "fs-unw-1x", seed = 712, n = 120, periods = 1:6, starts = c(0, 3, 5), shares = c(.4, .3, .3), a = 0, W = FALSE, xs = "x1"),
  list(id = "fs-w-ant1-nonever", seed = 713, n = 140, periods = 1:7, starts = c(4, 5, 7), shares = c(.4, .3, .3), a = 1, W = TRUE, xs = c("x1", "x2")),
  # singletons (one untreated period: g = 2, or g = 3 with anticipation 1); fixest drops them before counting
  list(id = "fs-w-singletons", seed = 715, n = 90, periods = 1:6, starts = c(0, 2, 4, 5), shares = c(.3, .3, .2, .2), a = 0, W = TRUE, xs = c("x1", "x2")),
  list(id = "fs-unw-ant1-singletons", seed = 716, n = 80, periods = 1:6, starts = c(0, 3, 5), shares = c(.4, .3, .3), a = 1, W = FALSE, xs = "x1"),
  list(id = "fs-w-gapped", seed = 714, n = 130, periods = c(1, 2, 3, 5, 6, 8, 9), starts = c(0, 5, 8), shares = c(.4, .3, .3), a = 0, W = TRUE, xs = c("x2", "x1")))
fsCases <- lapply(fsSpec, function(c) {
  d <- sim(c$seed, c$n, c$periods, c$starts, c$shares, c$a, c$W)
  list(id = c$id, anticipation = c$a, weighted = c$W, xs = c$xs, data = dat(d, c$xs), x = fs(d, c$xs, c$a, c$W))
})
b1 <- sim(701, 200, 1:6, c(0, 3, 4, 5), c(0.3, 0.25, 0.25, 0.2))
b2 <- sim(702, 160, 1:6, c(0, 3, 5), c(0.4, 0.3, 0.3))
bootCases <- list(
  list(id = "boot-reg", est = "reg", xs = character(0), data = dat(b1, character(0)), r = boot(b1, ~1, "reg")),
  list(id = "boot-dr-x0", est = "dr", xs = "x0", data = dat(b2, "x0"), r = boot(b2, ~x0, "dr")))
cat(paste0('{"tool":"R ', R.version$major, ".", R.version$minor, "; did ", packageVersion("did"), "; fixest ", packageVersion("fixest"),
  '","S":', S, ',"boot":', js(bootCases), ',"firstStage":', js(fsCases), "}\n"), file = "did7-refs.json")
