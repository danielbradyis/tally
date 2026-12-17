# R references for survival part Cox-3 (NOTES-COX-2.md, "Part Cox-3"), read by cox3-r.test.mjs.
# Run from tally/engine/survival:  Rscript test/cox3-r.R
# R 4.3.3, survival 3.5.8, jsonlite (Ubuntu archive r-base-core, r-cran-survival). Only R's output
# numbers are stored; no R code is copied. Data are simulated here from fixed seeds and stored.
suppressMessages({ library(survival); library(jsonlite) })
ctl <- coxph.control(eps = 1e-12, toler.chol = 1e-13, iter.max = 100)
out <- list(versions = list(R = R.version.string, survival = as.character(packageVersion("survival"))))

# ---- z3: a three-level factor (two dummy columns) and age, tied times, two strata, 25 clusters
set.seed(31119)
n <- 150
grp <- sample(c("a", "b", "c"), n, replace = TRUE)
z3 <- data.frame(b = as.integer(grp == "b"), c = as.integer(grp == "c"), age = round(rnorm(n, 50, 8), 1),
                 st = rep(1:2, length.out = n), cl = sample(1:25, n, replace = TRUE),
                 wi = as.numeric(sample(1:3, n, replace = TRUE)), wf = round(runif(n, 0.4, 2.2), 3))
lp <- 0.5 * z3$b - 0.4 * z3$c + 0.03 * (z3$age - 50)
z3$time <- pmax(1, round(rexp(n, exp(lp)) * 6 * ifelse(z3$b == 1, sqrt(seq_len(n) / n) + 0.5, 1)))
z3$event <- rbinom(n, 1, 0.8)
out$z3 <- list(data = z3)

zphOut <- function(z) list(table = unname(z$table[, 1:3]), rows = rownames(z$table))
fitz <- function(ties = "efron", strata = FALSE, w = NULL, robust = FALSE) {
  f <- if (strata) Surv(time, event) ~ b + c + age + strata(st) else Surv(time, event) ~ b + c + age
  if (is.null(w)) coxph(f, z3, control = ctl, ties = ties, robust = robust)
  else { z3$w <- w; coxph(f, z3, control = ctl, ties = ties, weights = w, robust = robust) }
}
# multi-column terms: R groups b and c when they come from one factor; refit with the factor
fitTerm <- function(ties, strata, w = NULL) {
  z3$g <- factor(grp); f <- if (strata) Surv(time, event) ~ g + age + strata(st) else Surv(time, event) ~ g + age
  if (is.null(w)) coxph(f, z3, control = ctl, ties = ties) else { z3$w <- w; coxph(f, z3, control = ctl, ties = ties, weights = w, robust = FALSE) }
}
zp <- list()
for (ties in c("efron", "breslow")) for (strata in c(FALSE, TRUE)) for (tr in c("km", "rank", "identity")) {
  key <- paste(ties, if (strata) "strata" else "plain", tr, sep = "_")
  ft <- fitTerm(ties, strata); fc <- fitz(ties, strata)
  stopifnot(max(abs(coef(ft) - coef(fc))) < 1e-10)
  zp[[key]] <- list(terms = zphOut(cox.zph(ft, transform = tr, terms = TRUE)),
                    columns = zphOut(cox.zph(ft, transform = tr, terms = FALSE)))
}
out$z3$zph <- zp
# case weights with zph (model variance: robust = FALSE), integer and non-integer
zw <- list()
for (wk in c("wi", "wf")) for (ties in c("efron", "breslow")) {
  ft <- fitTerm(ties, FALSE, z3[[wk]]); z <- cox.zph(ft, transform = "km", terms = TRUE)
  zc <- cox.zph(ft, transform = "km", terms = FALSE)
  zw[[paste(wk, ties, sep = "_")]] <- list(coef = unname(coef(ft)), terms = zphOut(z), columns = zphOut(zc),
    rank = zphOut(cox.zph(ft, transform = "rank", terms = TRUE)),
    y = unname(zc$y), x = unname(zc$x), time = unname(zc$time),
    sch = unname(residuals(ft, type = "schoenfeld")))
}
out$z3$zphWeighted <- zw

# ---- robust variance per row (no cluster): coxph(robust = TRUE)
rb <- list()
for (wk in c("none", "wi", "wf")) for (ties in c("efron", "breslow")) {
  w <- if (wk == "none") NULL else z3[[wk]]
  f <- fitz(ties, FALSE, w, robust = TRUE)
  rb[[paste(wk, ties, sep = "_")]] <- list(coef = unname(coef(f)), se = unname(sqrt(diag(f$naive.var))),
    rse = unname(sqrt(diag(f$var))), rcov = unname(f$var), rscore = unname(f$rscore), wald = unname(f$wald.test))
}
out$z3$robust <- rb

# ---- concordance SE by cluster
cc <- list()
for (wk in c("none", "wf")) for (strata in c(FALSE, TRUE)) {
  w <- if (wk == "none") NULL else z3$wf
  f <- fitz("efron", strata, w)
  c0 <- concordance(f); c1 <- concordance(f, cluster = z3$cl)
  cc[[paste(wk, if (strata) "strata" else "plain", sep = "_")]] <- list(C = unname(c0$concordance),
    se = sqrt(unname(c0$var)), seCluster = sqrt(unname(c1$var)), Ccluster = unname(c1$concordance))
}
out$z3$concordance <- cc

# ---- Kaplan-Meier: a median limit exactly at 0.5 over a flat stretch (the midpoint branch)
set.seed(4)
m <- 24
km1 <- data.frame(time = sort(sample(1:40, m, replace = TRUE)), event = rbinom(m, 1, 0.7))
km1$event[c(1, m)] <- c(1, 0)
f0 <- survfit(Surv(time, event) ~ 1, km1, conf.type = "log-log")
dt <- which(f0$n.event > 0)
ucl <- function(z, k) { s <- f0$surv[k]; v <- sum((f0$n.event / (f0$n.risk * (f0$n.risk - f0$n.event)))[1:k]); s^exp(-z * sqrt(v) / abs(log(s))) }
lcl <- function(z, k) { s <- f0$surv[k]; v <- sum((f0$n.event / (f0$n.risk * (f0$n.risk - f0$n.event)))[1:k]); s^exp(z * sqrt(v) / abs(log(s))) }
# a death step k whose next row is a censoring (a flat stretch) and whose limit can be put on 0.5
pick <- function(lim) {
  for (k in dt) {
    if (k >= length(f0$time) || f0$n.event[k + 1] > 0 || f0$surv[k] >= 0.5 || f0$surv[k] <= 0.2) next
    r <- try(uniroot(function(z) lim(z, k) - 0.5, c(0.3, 4), tol = 1e-15), silent = TRUE)
    if (!inherits(r, "try-error")) return(list(k = k, z = r$root))
  }
  NULL
}
mk <- list()
for (side in c("upper", "lower")) {
  pk <- pick(if (side == "upper") ucl else lcl)
  if (is.null(pk)) next
  level <- 2 * pnorm(pk$z) - 1
  f <- survfit(Surv(time, event) ~ 1, km1, conf.type = "log-log", conf.int = level)
  tab <- summary(f)$table
  mk[[side]] <- list(level = level, flatStart = f0$time[pk$k], median = unname(tab["median"]),
    lower = unname(tab[grep("LCL", names(tab))]), upper = unname(tab[grep("UCL", names(tab))]),
    limitAtStep = unname(if (side == "upper") f$upper[pk$k] else f$lower[pk$k]))
}
out$kmMidpoint <- list(data = km1, cases = mk)

# ---- row 12.1 reporting set: two and three groups, ties, censoring
set.seed(1201)
mkset <- function(k, nper, rates) {
  g <- rep(letters[1:k], each = nper); g <- g[order(runif(length(g)))]; g[seq_len(k)] <- letters[1:k]
  t <- pmax(1, round(rexp(length(g), rates[match(g, letters)]) * 5))
  data.frame(time = t, event = rbinom(length(g), 1, 0.75), group = g)
}
r2 <- mkset(2, 35, c(0.08, 0.15)); r3 <- mkset(3, 30, c(0.08, 0.12, 0.2))
rep121 <- function(d) {
  d$group <- factor(d$group)
  sd <- survdiff(Surv(time, event) ~ group, d)
  f <- survfit(Surv(time, event) ~ group, d, conf.type = "log-log")
  tab <- summary(f)$table
  rv <- summary(survfit(Surv(time, 1 - event) ~ group, d, conf.type = "log-log"))$table
  res <- list(obs = unname(sd$obs), exp = unname(sd$exp), var = unname(sd$var), chisq = unname(sd$chisq),
    median = unname(tab[, "median"]), events = unname(tab[, "events"]),
    reverse = list(median = unname(rv[, "median"]), lower = unname(rv[, "0.95LCL"]), upper = unname(rv[, "0.95UCL"])))
  if (nlevels(d$group) == 2) {
    z <- qnorm(0.975); oe <- sd$obs[1] - sd$exp[1]; v <- sd$var[1, 1]
    res$hrMH <- c(exp(oe / v), exp(oe / v - z / sqrt(v)), exp(oe / v + z / sqrt(v)))
    lr <- log((sd$obs[1] / sd$exp[1]) / (sd$obs[2] / sd$exp[2])); s <- sqrt(1 / sd$exp[1] + 1 / sd$exp[2])
    res$hrOE <- c(exp(lr), exp(lr - z * s), exp(lr + z * s))
    m <- tab[, "median"]; e <- tab[, "events"]; s <- sqrt(1 / e[1] + 1 / e[2])
    res$medianRatio <- unname(c(m[1] / m[2], m[1] / m[2] * exp(-z * s), m[1] / m[2] * exp(z * s)))
  }
  res
}
out$rep121 <- list(two = list(data = r2, r = rep121(r2)), three = list(data = r3, r = rep121(r3)))

# ---- per-transfer entry (TA-G6-4): 3 vials, 4 transfers; R expands the counts with rep()
tr <- data.frame(vial = rep(c("A", "B", "C"), each = 4), group = rep(c("ctrl", "ctrl", "mut"), each = 4),
                 day = rep(c(3, 6, 9, 12), 3),
                 dead = c(1, 3, 6, 8, 0, 2, 5, 9, 4, 7, 9, 5), censored = c(0, 1, 0, 2, 1, 0, 0, 1, 2, 0, 1, 0))
start <- c(A = 30, B = 25, C = 28)
rows <- do.call(rbind, lapply(names(start), function(v) {
  s <- tr[tr$vial == v, ]; left <- start[[v]] - sum(s$dead) - sum(s$censored)
  data.frame(vial = v, group = s$group[1],
             time = c(rep(s$day, s$dead), rep(s$day, s$censored), rep(max(s$day), left)),
             event = c(rep(1, sum(s$dead)), rep(0, sum(s$censored) + left)))
}))
ft <- survfit(Surv(time, event) ~ group, rows)
out$transfer <- list(entries = tr, start = as.list(start), nRows = nrow(rows), deaths = sum(rows$event),
  censored = sum(1 - rows$event), km = list(strata = unname(ft$strata), time = ft$time, surv = ft$surv, n.risk = ft$n.risk))

cat(toJSON(out, digits = NA, auto_unbox = TRUE, matrix = "rowmajor"), file = "test/cox3-r.json")
