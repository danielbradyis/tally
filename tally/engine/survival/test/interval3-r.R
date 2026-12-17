# Reference values for interval3-r.test.mjs (interval.mjs, third block): run as
#   R_LIBS=<lib with interval, icenReg, Icens> Rscript interval3-r.R > interval3-r.json
# from tally/engine/survival/test. interval and icenReg are GPL: run as references only, their numbers
# stored, no code taken into Tally. Data are made up here (set.seed).
suppressPackageStartupMessages({ library(survival); library(interval); library(icenReg); library(jsonlite) })
num <- function(x) ifelse(is.finite(x), x, NA)
cases <- list()
visits <- function(n, seed, digits = 3, gap = 3, horizon = 30, x = NULL) {  # as interval2-r.R
  set.seed(seed)
  g <- rep(c("a", "b", "c"), length.out = n)
  T <- rweibull(n, 1.5, 10 * (1 + 0.3 * (match(g, c("a", "b", "c")) - 1)) * (if (is.null(x)) 1 else exp(x)))
  L <- R <- numeric(n)
  for (i in 1:n) {
    t <- 0; prev <- 0; l <- NA; r <- NA
    repeat { t <- round(t + rexp(1, 1 / gap), digits); if (t >= horizon) break
      if (T[i] <= t) { l <- prev; r <- t; break }; prev <- t }
    if (is.na(l)) { l <- prev; r <- Inf }
    L[i] <- l; R[i] <- r
  }
  data.frame(left = L, right = R, group = g)
}
spCase <- function(id, d, form, xcols, note) {
  f <- ic_sp(form, data = d, model = "ph", bs_samples = 0)
  args <- list(left = d$left, right = num(d$right))
  if (!is.null(d$group)) args$group <- d$group
  if (length(xcols)) args$x <- as.list(d[xcols])
  list(id = id, note = note, args = list(args),
       expect = list(coef = unname(coef(f)), terms = names(coef(f)), llk = f$llk))
}

# 1. The 1,500-row speed case of interval2-r.R, ph on the 3-level group.
big <- visits(1500, 20261119)
cases[[length(cases) + 1]] <- spCase("ic3.ph.speed1500", big, Surv(left, right, type = "interval2") ~ group, character(0),
  "irregular visits, 3 groups; icenReg ic_sp (model ph)")

# 2. Covariates beyond one grouping factor: group plus a continuous and a binary column (400 rows).
set.seed(31); n <- 400; xc <- round(rnorm(n), 3); xb <- rbinom(n, 1, 0.4)
d2 <- visits(n, 32, x = -0.4 * xc + 0.5 * xb); d2$age <- xc; d2$sex <- xb
cases[[length(cases) + 1]] <- spCase("ic3.ph.cov400", d2, Surv(left, right, type = "interval2") ~ group + age + sex, c("age", "sex"),
  "group (3 levels) + continuous age + binary sex; icenReg ic_sp")
# 2b. Numeric columns only, no group.
d2b <- d2[1:250, ]; d2b$group <- NULL
cases[[length(cases) + 1]] <- spCase("ic3.ph.xonly250", d2b, Surv(left, right, type = "interval2") ~ age + sex, c("age", "sex"),
  "numeric columns only (no group); icenReg ic_sp")

# 3. Permutation tests, 2 groups (exact.network) and 3 groups (exact.mc).
small <- function(n, seed, levels = c("b", "a")) {
  set.seed(seed)
  g <- rep(levels, length.out = n)
  T <- rexp(n, ifelse(g == levels[2], 0.1, 0.2)); L <- floor(T); R <- L + 1 + rbinom(n, 1, 0.5)
  R[T > 8] <- Inf; L[T > 8] <- 8
  data.frame(left = L, right = R, group = g)
}
permCase <- function(id, d, scores, method, note, nmc = NULL) {
  ctl <- if (is.null(nmc)) mControl() else mControl(nmc = nmc)
  t <- ictest(Surv(left, right, type = "interval2") ~ group, data = d, scores = scores, method = method, mControl = ctl)
  pv <- as.list(t$p.values)
  tp <- ictest(Surv(left, right, type = "interval2") ~ group, data = d, scores = scores, method = "pclt")  # its statistic
  list(id = id, note = note, scores = scores, method = method,
       args = list(list(left = d$left, right = num(d$right), group = d$group)),
       expect = list(p = t$p.value, pvalues = pv, U = unname(t$U), Ugroups = sub("^group=", "", names(t$U)),
                     statistic = unname(tp$statistic)))
}
dA <- small(24, 7)
for (sc in c("logrank2", "logrank1", "wmw", "normal"))
  cases[[length(cases) + 1]] <- permCase(paste0("ic3.exact.", sc), dA, sc, "exact.network",
    "24 rows, 2 groups, first row in group b (not the first sorted level)")
dB <- small(40, 8)
cases[[length(cases) + 1]] <- permCase("ic3.exact.logrank2.n40", dB, "logrank2", "exact.network", "40 rows, ties")
dC <- small(60, 9, c("x", "y", "z"))
set.seed(10)
cases[[length(cases) + 1]] <- permCase("ic3.mc3.logrank2", dC, "logrank2", "exact.mc", "60 rows, 3 groups; R's own Monte Carlo, nmc 999999", nmc = 999999)

cat(toJSON(list(source = "interval3-r.R", R = R.version.string,
  packages = c(as.character(packageVersion("survival")), as.character(packageVersion("interval")), as.character(packageVersion("icenReg"))),
  cases = cases), auto_unbox = TRUE, digits = NA, na = "null"))
