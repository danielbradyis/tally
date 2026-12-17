# Reference values for interval2-r.test.mjs (interval.mjs, second block): run as
#   R_LIBS=<lib with interval, icenReg, Icens> Rscript interval2-r.R > interval2-r.json
# from tally/engine/survival/test. R 4.3.3, survival 3.5-8, interval, icenReg, Icens (GPL; run as
# references only, their numbers stored, no code taken into Tally). Data are made up here (set.seed).
suppressPackageStartupMessages({ library(survival); library(interval); library(icenReg); library(Icens) })
num <- function(x) ifelse(is.finite(x), x, NA)
cases <- list()

# 1. Irregular visits, continuous times (the speed case): 1,500 rows, 3 groups.
visits <- function(n, seed, digits = 3, gap = 3, horizon = 30) {
  set.seed(seed)
  g <- rep(c("a", "b", "c"), length.out = n)
  T <- rweibull(n, 1.5, 10 * (1 + 0.3 * (match(g, c("a", "b", "c")) - 1)))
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
npmleCase <- function(id, d, note) {
  f <- ic_np(cbind(d$left, d$right), B = c(0, 1), maxIter = 100000, tol = 1e-15)
  m <- f$T_bull_Intervals; p <- f$p_hat
  ord <- order(m[1, ], m[2, ])
  e <- EMICM(cbind(d$left, d$right), EMstep = TRUE, ICMstep = TRUE, tol = 1e-12, maxiter = 50000)  # closed [l, r]
  k <- if (nrow(d) > 500) list(intmap = matrix(numeric(0), 2), pf = numeric(0)) else icfit(Surv(ifelse(d$left <= 0, 0, d$left), d$right, type = "interval2") ~ 1, data = d,
             control = icfitControl(epsilon = 1e-12, maxit = 1e6))                         # (l, r]; EM, too slow at 1,500 rows
  list(id = id, note = note, args = list(list(left = d$left, right = num(d$right), group = d$group)),
       expect = list(left = m[1, ord], right = num(m[2, ord]), p = p[ord], llk = f$llk),
       checks = list(list(tool = "Icens EMICM", note = "treats rows as closed [l, r]: same model only without tied endpoints",
                          values = list(left = e$intmap[1, ], right = num(e$intmap[2, ]), p = e$pf)),
                     list(tool = "interval icfit", values = list(left = k$intmap[1, ], right = num(k$intmap[2, ]), p = unname(k$pf)))))
}
big <- visits(1500, 20261119)
cases[[length(cases) + 1]] <- npmleCase("ic2.npmle.speed1500", big, "irregular visits, 3-decimal times; icenReg ic_np (closed intervals [l, r] for exact rows)")

# 2. Exact times and tied endpoints: integer visit days, some exact deaths, left- and right-censoring.
set.seed(7)
n <- 90
g <- rep(c("ctrl", "trt"), each = n / 2)
T <- rweibull(n, 1.3, ifelse(g == "ctrl", 8, 12))
L <- floor(T); R <- ceiling(T)
ex <- sample(n, 25); L[ex] <- R[ex] <- round(T[ex])           # exact times, rounded (ties with interval ends)
L[L == 0 & R == 0] <- 1; R[L > R] <- L[L > R]
lc <- sample(setdiff(1:n, ex), 8); L[lc] <- 0                 # left-censored
rc <- which(T > 15); L[rc] <- 15; R[rc] <- Inf                # right-censored at 15
w <- sample(setdiff(1:n, c(ex, rc)), 12); R[w] <- R[w] + 2    # wider intervals, shared endpoints
tied <- data.frame(left = L, right = R, group = g)
cases[[length(cases) + 1]] <- npmleCase("ic2.npmle.tied", tied, "integer endpoints, 25 exact times tied with interval ends, left- and right-censoring")

# 3. Parametric AFT models: survreg(Surv(left, right, type = "interval2")); left 0 -> NA (left-censored).
para <- function(id, d, dist, grp) {
  l <- ifelse(d$left <= 0, NA, d$left); r <- ifelse(is.finite(d$right), d$right, NA)
  f <- if (grp) survreg(Surv(l, r, type = "interval2") ~ group, data = d, dist = dist, control = survreg.control(rel.tolerance = 1e-12, maxiter = 200))
       else survreg(Surv(l, r, type = "interval2") ~ 1, data = d, dist = dist, control = survreg.control(rel.tolerance = 1e-12, maxiter = 200))
  v <- vcov(f)
  list(id = id, args = list(list(left = d$left, right = num(d$right), group = if (grp) d$group else NULL), list(model = dist)),
       expect = list(coef = unname(coef(f)), se = unname(sqrt(diag(v))[seq_along(coef(f))]), scale = f$scale,
                     logScaleSe = unname(sqrt(v[nrow(v), nrow(v)])), loglik = f$loglik[2], vcov = unname(v)))
}
small <- visits(200, 11, digits = 2)
for (dist in c("weibull", "lognormal", "loglogistic")) {
  cases[[length(cases) + 1]] <- para(paste0("ic2.aft.", dist, ".tied.group"), tied, dist, TRUE)
  cases[[length(cases) + 1]] <- para(paste0("ic2.aft.", dist, ".visits.group"), small, dist, TRUE)
  cases[[length(cases) + 1]] <- para(paste0("ic2.aft.", dist, ".tied.nogroup"), tied, dist, FALSE)
}

# 4. k-sample tests, Sun's logrank1 and normal scores (interval::ictest, asymptotic, score and pclt).
tst <- function(id, d, scores, method) {
  f <- ictest(Surv(ifelse(d$left <= 0, 0, d$left), d$right, type = "interval2") ~ group, data = d,
              scores = scores, method = method, icontrol = icfitControl(epsilon = 1e-12, maxit = 1e6))
  list(id = id, args = list(list(left = d$left, right = num(d$right), group = d$group), list(scores = scores, method = method)),
       expect = list(statistic = unname(f$statistic), U = unname(f$U), p = f$p.value))
}
for (sc in c("logrank1", "normal", "logrank2", "wmw")) for (me in c("scoretest", "pclt")) {
  if (sc == "normal" && me == "scoretest") next  # interval: normal scores only for permutation methods
  cases[[length(cases) + 1]] <- tst(paste0("ic2.test.", sc, ".", me, ".tied"), tied, sc, me)
  cases[[length(cases) + 1]] <- tst(paste0("ic2.test.", sc, ".", me, ".visits"), small, sc, me)
}

out <- list(source = "interval2-r.R", R = R.version.string,
            packages = sapply(c("survival", "interval", "icenReg", "Icens"), function(p) as.character(packageVersion(p))), cases = cases)
cat(jsonlite::toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null"))
