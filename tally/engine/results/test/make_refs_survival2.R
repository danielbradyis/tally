# Reference numbers for results/survival2.mjs (test/survival2.test.mjs). MIT, Copyright (c) 2026 Daniel Brady.
# R survival, cmprsk, interval (GPL; numbers only, no code taken). Run from this folder:
#   Rscript make_refs_survival2.R      -> refs-survival2.json
suppressMessages({ library(survival); library(cmprsk); library(interval); library(jsonlite) })
fly <- read.csv("../../../docs/design/chat-trials/2026-11-17 Drosophila trial runs/ex3-infection.csv", stringsAsFactors = FALSE)
fly <- fly[!(fly$hours <= 3 & fly$dead == 1), ]
inf <- fly[fly$treatment == "P. rettgeri", ]
inf$mut <- as.integer(inf$genotype == "Rel[E20]")
out <- list(versions = list(R = R.version.string, survival = as.character(packageVersion("survival")),
  cmprsk = as.character(packageVersion("cmprsk")), interval = as.character(packageVersion("interval"))))

# ---- competing: cause 1 = dead, cause 2 = escaped (constructed competing event), 0 = alive at end or lost on transfer
comp <- function(d, groups) {
  st <- ifelse(d$dead == 1, 1, ifelse(d$note == "escaped", 2, 0))
  g <- factor(d$grp, levels = groups)
  ci <- cuminc(d$hours, st, g, cencode = 0)
  tau <- min(tapply(d$hours, g, max))
  tp <- timepoints(ci, tau)
  X <- sapply(groups[-1], function(lv) as.integer(g == lv)); X <- matrix(X, ncol = length(groups) - 1)
  fg <- crr(d$hours, st, X, failcode = 1, cencode = 0, gtol = 1e-12)
  cs <- coxph(Surv(d$hours, st == 1) ~ X, ties = "efron")
  r <- list(tau = tau, est = unname(tp$est[paste(groups, 1), 1]), var = unname(tp$var[paste(groups, 1), 1]),
    gray = unname(ci$Tests["1", "stat"]), grayP = unname(ci$Tests["1", "pv"]), grayDf = unname(ci$Tests["1", "df"]),
    fgCoef = unname(fg$coef), fgSe = unname(sqrt(diag(fg$var))), csCoef = unname(coef(cs)), csSe = unname(sqrt(diag(cs$var))))
  if (length(groups) == 2) { # cause-specific Cox profile limits by root-finding on the log partial likelihood
    ll <- function(b) coxph(Surv(d$hours, st == 1) ~ X, ties = "efron", init = b, control = coxph.control(iter.max = 0))$loglik[2]
    f <- function(b) 2 * (cs$loglik[2] - ll(b)) - qchisq(0.95, 1)
    b <- coef(cs); r$csProfile <- exp(c(uniroot(f, c(b - 3, b), tol = 1e-12)$root, uniroot(f, c(b, b + 3), tol = 1e-12)$root))
  }
  r
}
fly$grp <- paste(fly$genotype, fly$treatment, sep = "/")
inf$grp <- inf$genotype
out$competing4 <- comp(fly, c("w1118/sham", "w1118/P. rettgeri", "Rel[E20]/sham", "Rel[E20]/P. rettgeri"))
out$competing2 <- comp(inf, c("w1118", "Rel[E20]"))

# ---- vialfrailty, fly: infected flies, genotype, strata experiment, frailty by vial (8 vials: the boundary)
cf <- coxph(Surv(hours, dead) ~ mut + strata(experiment) + frailty(vial, distribution = "gamma"), inf)
cx <- coxph(Surv(hours, dead) ~ mut + strata(experiment), inf, cluster = vial, ties = "efron")
G <- length(unique(inf$vial)); rse <- sqrt(cx$var[1, 1]) * sqrt(G / (G - 1)); qt <- qt(0.975, G - 1)
out$frailtyFly <- list(theta = unname(cf$history[[1]]$theta), coef = unname(coef(cf)), se = unname(sqrt(cf$var[1, 1])),
  coxCoef = unname(coef(cx)), scaledSe = rse, scaledCi = unname(exp(coef(cx) + c(-1, 1) * qt * rse)), scaledP = 2 * pt(-abs(coef(cx) / rse), G - 1))

# ---- vialfrailty, simulated: 20 vials of 8 flies, gamma frailty variance 0.8, two groups (data stored with the numbers)
set.seed(20261119)
v <- rep(1:20, each = 8); z <- rgamma(20, shape = 1 / 0.8, scale = 0.8)[v]; grp <- rep(c(0, 1), each = 80)
t <- round(rexp(160, 0.02 * z * exp(0.7 * grp))); cen <- round(runif(160, 20, 120)); time <- pmax(1, pmin(t, cen)); ev <- as.integer(t <= cen)
sim <- data.frame(time, ev, grp, vial = paste0("V", v))
sf <- coxph(Surv(time, ev) ~ grp + frailty(vial, distribution = "gamma", sparse = FALSE, eps = 1e-10), sim)
s0 <- coxph(Surv(time, ev) ~ grp, sim, ties = "efron")
# R's own outer search stops early here (inner-loop warnings; theta 0.73528, IL -478.82966). The reference is the maximum of R's
# integrated likelihood over theta from fixed-theta fits at tight tolerances (optimize, tol 1e-9).
fixed <- function(th) suppressWarnings(coxph(Surv(time, ev) ~ grp + frailty(vial, theta = th, sparse = FALSE), sim,
  control = coxph.control(iter.max = 200, eps = 1e-12, toler.chol = 1e-13, outer.max = 50)))
th <- optimize(function(t) fixed(t)$history[[1]]$c.loglik, c(0.3, 1.5), maximum = TRUE, tol = 1e-9)$maximum; sf0 <- sf; sf <- fixed(th)
il <- sf$history[[1]]$c.loglik; stat <- 2 * (il - s0$loglik[2])
sc <- coxph(Surv(time, ev) ~ grp, sim, cluster = vial, ties = "efron"); G2 <- 20; rse2 <- sqrt(sc$var[1, 1]) * sqrt(G2 / (G2 - 1))
out$frailtySim <- list(data = sim, theta = th, rDefaultTheta = unname(sf0$history[[1]]$theta), rDefaultIl = sf0$history[[1]]$c.loglik, coef = unname(coef(sf)[1]), se = unname(sqrt(sf$var[1, 1])),
  il = il, coxLoglik = s0$loglik[2], stat = stat, p = 0.5 * pchisq(stat, 1, lower.tail = FALSE),
  scaledCi = unname(exp(coef(sc) + c(-1, 1) * qt(0.975, G2 - 1) * rse2)))

# ---- dailychecks, fly: checks at 0, 3, 6, 12, ..., 48, 60, ..., 120 hours; death in (previous check, found dead]
sched <- c(0, 3, 6, 12, 18, 24, 30, 36, 42, 48, 60, 72, 84, 96, 108, 120)
L <- ifelse(inf$dead == 1, sched[match(inf$hours, sched) - 1], inf$hours); R <- ifelse(inf$dead == 1, inf$hours, Inf)
g <- factor(inf$genotype, levels = c("w1118", "Rel[E20]"))
fitG <- lapply(levels(g), function(lv) { f <- icfit(L[g == lv], R[g == lv], control = icfitControl(epsilon = 1e-12)); list(left = unname(f$intmap[1, ]), right = unname(f$intmap[2, ]), p = unname(f$pf)) })
lr2 <- ictest(L, R, g, scores = "logrank2", method = "scoretest", icontrol = icfitControl(epsilon = 1e-12))
wmw <- ictest(L, R, g, scores = "wmw", method = "scoretest", icontrol = icfitControl(epsilon = 1e-12))
# grouped-continuous PH on the common grid = cloglog binomial on person-intervals; SE from the observed information (optimHess)
cuts <- sched[sched > 0]; pp <- do.call(rbind, lapply(seq_along(L), function(i) {
  k <- if (is.finite(R[i])) cuts[cuts <= R[i]] else cuts[cuts <= L[i]]; if (!length(k)) return(NULL)
  data.frame(cut = factor(k, levels = cuts), y = as.integer(is.finite(R[i]) & k == R[i]), mut = as.integer(g[i] == "Rel[E20]")) }))
evCut <- unique(pp$cut[pp$y == 1]); pp <- pp[pp$cut %in% evCut, ]; pp$cut <- droplevels(pp$cut) # cuts without deaths add nothing at the maximum
gl <- glm(y ~ 0 + cut + mut, family = binomial("cloglog"), data = pp)
X <- model.matrix(gl); nll <- function(b) { p <- 1 - exp(-exp(drop(X %*% b))); -sum(pp$y * log(p) + (1 - pp$y) * log1p(-p)) }
H <- optimHess(coef(gl), nll); seObs <- sqrt(diag(solve(H)))[["mut"]]
out$zBonferroni3 <- qnorm(1 - 0.05 / 6)
out$daily <- list(npmle = fitG, logrank2 = unname(lr2$statistic), logrank2P = lr2$p.value, wmw = unname(wmw$statistic), wmwP = wmw$p.value,
  phCoef = unname(coef(gl)["mut"]), phSe = seObs, phLogLik = as.numeric(logLik(gl)))
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, pretty = FALSE), "refs-survival2.json")
