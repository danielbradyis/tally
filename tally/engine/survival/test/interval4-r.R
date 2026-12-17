# Reference values for interval4-r.test.mjs (interval.mjs, the `reference` option): run as
#   R_LIBS=<lib with interval, icenReg, Icens> Rscript interval4-r.R > interval4-r.json
# from tally/engine/survival/test. interval and icenReg are GPL: run as references only, their numbers
# stored, no code taken into Tally. Data are made up here (set.seed).
# R ictest has no reference argument: it orders groups by first appearance (unique(group), also for a
# factor), and its two-group Z and one-sided p-values are for the group of the first row. icenReg ic_sp
# and survreg take the first factor level as the baseline, set here with relevel.
suppressPackageStartupMessages({ library(survival); library(interval); library(icenReg); library(jsonlite) })
num <- function(x) ifelse(is.finite(x), x, NA)
visits <- function(n, seed, labs, gap = 3, horizon = 30) {
  set.seed(seed)
  g <- rep(labs, length.out = n)   # first row in labs[1]
  T <- rweibull(n, 1.5, 10 * (1 + 0.3 * (match(g, sort(labs)) - 1)))
  L <- R <- numeric(n)
  for (i in 1:n) {
    t <- 0; prev <- 0; l <- NA; r <- NA
    repeat { t <- round(t + rexp(1, 1 / gap), 3); if (t >= horizon) break
      if (T[i] <= t) { l <- prev; r <- t; break }; prev <- t }
    if (is.na(l)) { l <- prev; r <- Inf }
    L[i] <- l; R[i] <- r
  }
  data.frame(left = L, right = R, group = g, stringsAsFactors = FALSE)
}
argsOf <- function(d) list(left = d$left, right = num(d$right), group = d$group)
cases <- list()
ctl <- icfitControl(epsilon = 1e-12, maxit = 1e6)
# Two groups, first row in "b" (the second sorted level), so R's z is for "b"
d2 <- visits(120, 41, c("b", "a"))
for (sc in c("logrank2", "logrank1", "wmw")) {
  r <- ictest(d2$left, d2$right, d2$group, scores = sc, method = "scoretest", icontrol = ctl)
  cases[[length(cases) + 1]] <- list(id = paste0("ic4.score.", sc), args = list(argsOf(d2)),
    expect = list(firstGroup = d2$group[1], Ugroups = names(r$U), U = unname(r$U), chisq = unname(r$statistic), p = r$p.value))
}
for (sc in c("logrank2", "logrank1", "wmw", "normal")) {
  r <- ictest(d2$left, d2$right, d2$group, scores = sc, method = "pclt", icontrol = ctl)
  rl <- ictest(d2$left, d2$right, d2$group, scores = sc, method = "pclt", alternative = "less", icontrol = ctl)
  rg <- ictest(d2$left, d2$right, d2$group, scores = sc, method = "pclt", alternative = "greater", icontrol = ctl)
  cases[[length(cases) + 1]] <- list(id = paste0("ic4.pclt.", sc), args = list(argsOf(d2)),
    expect = list(firstGroup = d2$group[1], Ugroups = names(r$U), U = unname(r$U), z = unname(r$statistic), p = r$p.value,
                  pLess = rl$p.value, pGreater = rg$p.value))
}
# Three groups, reference "b": ph against ic_sp and AFT against survreg with relevel(group, "b")
d3 <- visits(200, 43, c("c", "a", "b"))
d3f <- d3; d3f$group <- relevel(factor(d3$group), "b")
f <- ic_sp(cbind(left, right) ~ group, data = d3f, model = "ph", bs_samples = 0)
cases[[length(cases) + 1]] <- list(id = "ic4.ph.refb", args = list(argsOf(d3)),
  expect = list(terms = names(coef(f)), coef = unname(coef(f)), llk = f$llk))
for (m in c("weibull", "lognormal", "loglogistic")) {
  rr <- ifelse(is.finite(d3$right), d3$right, NA); ll <- ifelse(d3$left > 0, d3$left, NA)
  s <- survreg(Surv(ll, rr, type = "interval2") ~ group, data = d3f, dist = m, control = survreg.control(rel.tolerance = 1e-12, maxiter = 200))
  cases[[length(cases) + 1]] <- list(id = paste0("ic4.aft.", m, ".refb"), args = list(argsOf(d3)),
    expect = list(terms = names(coef(s)), coef = unname(coef(s)), se = unname(sqrt(diag(vcov(s)))[seq_along(coef(s))]),
                  scale = s$scale, loglik = s$loglik[2]))
}
cat(toJSON(list(versions = list(R = R.version.string, interval = as.character(packageVersion("interval")),
  icenReg = as.character(packageVersion("icenReg")), survival = as.character(packageVersion("survival"))),
  cases = cases), digits = NA, auto_unbox = TRUE, null = "null", na = "null", pretty = FALSE))
