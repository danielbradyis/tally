# Reference values for plotdata survivalCurve and cumulativeIncidence.
# R survival (survfit, conf.type = 'log-log') and cmprsk (cuminc, timepoints): numbers only, no code copied.
# Run from this folder: Rscript make_survival_refs.R   (writes survival-refs.json)
suppressMessages({ library(survival); library(cmprsk); library(jsonlite) })
ver <- c(R = R.version.string, survival = as.character(packageVersion('survival')), cmprsk = as.character(packageVersion('cmprsk')))

km_case <- function(id, time, event, group, level, at) {
  g <- if (is.null(group)) rep('all', length(time)) else group
  fit <- survfit(Surv(time, event) ~ strata(g), conf.type = 'log-log', conf.int = level)
  if (is.null(group)) fit <- survfit(Surv(time, event) ~ 1, conf.type = 'log-log', conf.int = level)
  s <- summary(fit, censored = TRUE)
  a <- summary(fit, times = at, extend = TRUE)
  lev <- if (is.null(group)) 'all' else unique(g)
  sname <- function(x) if (is.null(group)) rep('all', length(x$time)) else sub('^.*=', '', as.character(x$strata))
  sg <- sname(s); ag <- sname(a)
  q <- quantile(fit, 0.5)
  med <- function(L) {
    pick <- function(m) unname(if (is.null(group)) m[1] else m[sub('^.*=', '', rownames(m)) == L, 1])
    list(t = pick(as.matrix(q$quantile)), lo = pick(as.matrix(q$lower)), hi = pick(as.matrix(q$upper)))
  }
  groups <- lapply(lev, function(L) {
    k <- sg == L; j <- ag == L
    list(group = L, t = s$time[k], nRisk = s$n.risk[k], nEvent = s$n.event[k], nCensor = s$n.censor[k],
         s = s$surv[k], lo = s$lower[k], hi = s$upper[k],
         at = list(t = a$time[j], nRisk = a$n.risk[j], s = a$surv[j], lo = a$lower[j], hi = a$upper[j]),
         median = med(L))
  })
  list(id = id, time = time, event = event, group = group, level = level, at = at, groups = groups)
}

cif_case <- function(id, time, status, group, at, level = 0.95) {
  g <- if (is.null(group)) rep('all', length(time)) else group
  fit <- if (is.null(group)) cuminc(time, status, cencode = 0) else cuminc(time, status, group, cencode = 0)
  causes <- sort(unique(status[status != 0])); lev <- unique(g)
  curves <- list()
  for (L in lev) for (cs in causes) {
    nm <- if (is.null(group)) paste('1', cs) else paste(L, cs)
    rows <- g == L; ts <- sort(unique(time[rows]))
    tp <- timepoints(fit[nm], ts); ta <- timepoints(fit[nm], at)
    curves[[length(curves) + 1]] <- list(group = L, cause = cs, t = ts,
      nRisk = sapply(ts, function(u) sum(time[rows] >= u)),
      nEvent = sapply(ts, function(u) sum(time[rows] == u & status[rows] == cs)),
      nCompeting = sapply(ts, function(u) sum(time[rows] == u & status[rows] != cs & status[rows] != 0)),
      nCensor = sapply(ts, function(u) sum(time[rows] == u & status[rows] == 0)),
      f = as.numeric(tp$est), se = sqrt(as.numeric(tp$var)),
      at = list(t = at, nRisk = sapply(at, function(u) sum(time[rows] >= u)), f = as.numeric(ta$est), se = sqrt(as.numeric(ta$var))))
  }
  list(id = id, time = time, status = status, group = group, at = at, level = level, curves = curves)
}

# Synthetic data only (fixed seeds); no package data sets are stored (licence rule).
set.seed(20261121)
n1 <- 24; t1 <- pmax(1, round(rweibull(n1, 1.3, 30))); c1 <- pmax(1, round(runif(n1, 10, 120)))
g1 <- rep(c('A', 'B'), length.out = n1)
s1 <- data.frame(time = pmin(t1, c1), event = as.numeric(t1 <= c1), g = g1)
n2 <- 220; t2 <- round(rweibull(n2, 1.4, ifelse(seq_len(n2) %% 2 == 0, 400, 300))); c2 <- round(runif(n2, 150, 1000))
s2 <- data.frame(time = pmax(5, pmin(t2, c2)), event = as.numeric(t2 <= c2), g = ifelse(seq_len(n2) %% 2 == 0, 'f', 'm'))
km <- list(
  km_case('small-2groups', s1$time, s1$event, s1$g, 0.95, c(0, 5, 12, 30, 48, 161, 200)),
  km_case('large-2groups', s2$time, s2$event, s2$g, 0.95, c(0, 100, 250, 500, 750, 1100)),
  km_case('flat-half', 1:6, rep(1, 6), NULL, 0.95, c(0, 3.5)),
  km_case('flat-half-to-end', c(1, 2, 3, 4, 4, 5, 6, 7), c(1, 1, 1, 1, 0, 0, 0, 0), NULL, 0.95, c(0, 8)),
  km_case('flat-half-8', 1:8, rep(1, 8), NULL, 0.95, 4),
  km_case('ties-90', c(1, 1, 2, 2, 2, 3, 4, 4, 5, 6, 6, 7), c(1, 0, 1, 1, 0, 0, 1, 0, 1, 0, 1, 1), NULL, 0.90, c(0, 0.5, 2, 4.5, 7, 9))
)
set.seed(20261119)
n <- 90; tt <- round(rexp(n, 0.25), 1); st <- sample(0:2, n, TRUE, c(0.3, 0.4, 0.3)); gr <- rep(c('A', 'B'), length.out = n)
cif <- list(
  cif_case('sim-2groups', tt, st, gr, c(0, 1, 2.5, 5, 10, 30)),
  cif_case('sim-numeric-groups-90', tt, st, ifelse(gr == 'A', 1, 2), c(0, 2, 8), 0.90),
  cif_case('ties-nogroup', c(1, 1, 1, 2, 2, 3, 3, 3, 4, 5, 5, 6, 7, 8, 8), c(1, 2, 0, 1, 1, 2, 0, 1, 2, 0, 1, 1, 2, 0, 1), NULL, c(0, 0.5, 1, 3, 6, 8))
)
write_json(list(versions = ver, km = km, cif = cif), 'survival-refs.json', digits = NA, auto_unbox = TRUE, null = 'null', na = 'null')
