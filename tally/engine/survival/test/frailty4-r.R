# R references for frailty.mjs part 4: log-normal (gaussian) frailty, read by frailty4-r.test.mjs.
# Run from tally/engine/survival:  Rscript test/frailty4-r.R
# R 4.3.3, survival 3.5.8 (Ubuntu archive), coxme 2.2.22 and bdsmatrix (CRAN). R is a reference only
# (survival LGPL, coxme LGPL): no code is copied. All data are simulated here from fixed seeds.
# Writes test/frailty4-r.json.
suppressMessages({ library(survival); library(coxme) })
num <- function(x) if (length(x) == 1) sprintf("%.17g", x) else paste0("[", paste(sprintf("%.17g", x), collapse = ","), "]")
js <- function(v) if (is.list(v)) paste0("{", paste(sprintf("\"%s\":%s", names(v), sapply(v, js)), collapse = ","), "}") else if (is.character(v)) sprintf("\"%s\"", v) else num(v)
# eps 1e-16: R's sparse inner iteration converges linearly, and at eps 1e-12 its frailties at 300 clusters
# were 4e-7 from the maximum (the engine's and R's at eps 1e-16 agree to 1e-12); R warns, silenced here
ctl <- suppressWarnings(coxph.control(eps = 1e-16, toler.chol = 1e-15, iter.max = 2000, outer.max = 100))
ctlD <- suppressWarnings(coxph.control(eps = 1e-16, toler.chol = 1e-15, iter.max = 25))   # full Newton: converged well before 25
ctlR <- coxph.control(eps = 1e-12, toler.chol = 1e-15, iter.max = 200, outer.max = 100)   # R's own outer search
mctl <- coxme.control(eps = 1e-12, toler.chol = 1e-15, iter.max = 100, inner.iter = 200, sparse = c(1e5, 0),
                      optpar = list(method = "BFGS", control = list(reltol = 1e-14)))

sim <- function(seed, G, m, s) {
  set.seed(seed); n <- G * m; cl <- rep(1:G, each = m); u <- exp(rnorm(G, 0, s))[cl]
  trt <- rbinom(n, 1, 0.5); z <- round(rnorm(n), 2)
  tt <- -log(runif(n)) / (0.02 * u * exp(0.5 * trt - 0.3 * z)); cens <- runif(n, 0, 100)
  data.frame(time = pmax(1, ceiling(pmin(tt, cens))), status = as.integer(tt <= cens), trt, z, cl)
}
rhs <- "trt + z"
# dense = TRUE: sparse = FALSE, R's full Newton (quadratic convergence), used for the loglik in the AIC
# criterion: R's sparse iteration converges linearly and at 300 clusters its loglik was still 8e-6 from the
# maximum after 2,000 steps (its full Newton fit agrees with the engine to 1e-10), which moves the argmax of
# the flat AIC criterion by about 1e-6; df stays from the sparse fit (R's df definition), 3e-9 there
fixedFit <- function(d, ties, th, w = NULL, lhs = "Surv(time, status)", extra = "", dense = FALSE) {
  f <- as.formula(sprintf("%s ~ %s%s + frailty(cl, distribution = 'gaussian', theta = %.17g%s)", lhs, rhs, extra, th, if (dense) ", sparse = FALSE" else ""))
  cc <- if (dense) ctlD else ctl
  suppressWarnings(if (is.null(w)) coxph(f, data = d, ties = ties, control = cc) else coxph(f, data = d, ties = ties, control = cc, weights = w))
}
p <- 2
slope5 <- function(f, s, h = 5e-3) (f(s - 2 * h) - 8 * f(s - h) + 8 * f(s + h) - f(s + 2 * h)) / (12 * h)   # five-point slope
# R keeps the frailties in frail/fvar when sparse (more than 5 clusters), else in coef/var after the p coefficients
frl <- function(f) if (length(f$frail)) unname(f$frail) else unname(coef(f)[-(1:p)])
fvr <- function(f) if (length(f$fvar)) f$fvar else diag(f$var)[-(1:p)]
# At theta: R's fixed-theta fit (coefficients, R's default se and se2, df, loglik, sum w^2, trace of fvar)
atTheta <- function(f, th) list(theta = th, coefficients = unname(coef(f))[1:p], se = sqrt(diag(f$var))[1:p], se2 = sqrt(diag(f$var2))[1:p],
  dfFrailty = f$df[p + 1], dfCoef = f$df[1:p], logLik = f$loglik[2], trH = sum(fvr(f)), frailty = frl(f))
# REML reference: root of (sum w^2 + trace fvar) / (G theta) - 1 over R's fixed-theta fits (uniroot to 1e-14).
# AIC reference: maximum of loglik - df_frailty (R's `aic` history column): root of its central-difference
# slope on log theta (five-point, h = 5e-3). R's own outer searches (eps 1e-5 by default) are stored as `rDefault`.
brute <- function(d, ties, method, w = NULL, lhs = "Surv(time, status)", extra = "", range = log(c(0.02, 5))) {
  G <- length(unique(d$cl))
  if (method == "reml") {
    g <- function(s) { f <- fixedFit(d, ties, exp(s), w, lhs, extra); (sum(frl(f)^2) + sum(fvr(f))) / (G * exp(s)) - 1 }
    s <- uniroot(g, range, tol = 1e-14)$root
  } else {
    cr <- function(s) fixedFit(d, ties, exp(s), w, lhs, extra, dense = TRUE)$loglik[2] - fixedFit(d, ties, exp(s), w, lhs, extra)$df[p + 1]
    s <- uniroot(function(s) slope5(cr, s), range, tol = 1e-13)$root
  }
  c(atTheta(fixedFit(d, ties, exp(s), w, lhs, extra), exp(s)), list(logLikDense = fixedFit(d, ties, exp(s), w, lhs, extra, dense = TRUE)$loglik[2]))
}
rDefault <- function(d, ties, method, w = NULL) {
  f <- as.formula(sprintf("Surv(time, status) ~ %s + frailty(cl, distribution = 'gaussian', method = '%s')", rhs, method))
  fit <- if (is.null(w)) coxph(f, data = d, ties = ties, control = ctlR) else coxph(f, data = d, ties = ties, control = ctlR, weights = w)
  list(theta = fit$history[[1]]$theta, coefficients = unname(coef(fit))[1:p])
}
# coxme (Laplace ML): its own BFGS fit (dense: sparse = c(1e5, 0)) and the brute-force maximum of its
# Integrated loglik over vfixed fits (root of the five-point central-difference slope), with coefficients and SEs there.
cme <- function(d, ties, range = log(c(0.02, 5))) {
  f <- coxme(Surv(time, status) ~ trt + z + (1 | cl), data = d, ties = ties, control = mctl)
  il <- function(s) coxme(Surv(time, status) ~ trt + z + (1 | cl), data = d, ties = ties, control = mctl, vfixed = exp(s))$loglik[2]
  s <- uniroot(function(s) slope5(il, s), range, tol = 1e-13)$root
  g <- coxme(Surv(time, status) ~ trt + z + (1 | cl), data = d, ties = ties, control = mctl, vfixed = exp(s))
  list(own = list(theta = unname(unlist(VarCorr(f))), coefficients = unname(fixef(f)), se = unname(sqrt(diag(vcov(f)))), logLik = unname(f$loglik[2])),
       theta = exp(s), coefficients = unname(fixef(g)), se = unname(sqrt(diag(vcov(g)))), logLikIntegrated = unname(g$loglik[2]),
       logLikPenalised = unname(g$loglik[3]), logLikCox = unname(f$loglik[1]))
}
dat <- function(d) list(time = d$time, status = d$status, trt = d$trt, z = d$z, cl = d$cl)
out <- list()
# each part is cached in the scratch folder named by FRAILTY4_CACHE (if set), so a rerun skips finished parts
cached <- function(key, expr) { dir <- Sys.getenv("FRAILTY4_CACHE"); f <- file.path(dir, paste0(key, ".rds"))
  if (nzchar(dir) && file.exists(f)) return(readRDS(f)); message(key); v <- expr; if (nzchar(dir)) saveRDS(v, f); v }

a <- sim(11, 40, 5, 0.7)
out$a <- list(data = dat(a))
for (ties in c("efron", "breslow")) out$a[[ties]] <- cached(paste0("a-", ties), list(reml = brute(a, ties, "reml"), aic = brute(a, ties, "aic"),
  remlR = rDefault(a, ties, "reml"), aicR = rDefault(a, ties, "aic"), ml = cme(a, ties)))

big <- sim(12, 300, 3, 0.6)   # more than 200 clusters: the engine's sparse solver, R's sparse default
fd <- coxme(Surv(time, status) ~ trt + z + (1 | cl), data = big)   # coxme defaults (sparse above 50 levels)
out$big <- cached("big", list(data = dat(big), reml = brute(big, "efron", "reml"), remlR = local({ t0 <- proc.time()[["elapsed"]]; v <- rDefault(big, "efron", "reml"); c(v, list(seconds = proc.time()[["elapsed"]] - t0)) }), aic = brute(big, "efron", "aic"),
  ml = cme(big, "efron"), mlDefault = list(theta = unname(unlist(VarCorr(fd))), coefficients = unname(fixef(fd)))))

five <- sim(13, 5, 30, 0.7)   # 5 clusters: R's non-sparse default, the full trace
out$five <- cached("five", list(data = dat(five), reml = brute(five, "efron", "reml"), ml = cme(five, "efron")))

# counting process with strata: rows split at t = 10, a time-varying covariate zt = z after 10
cpb <- sim(14, 30, 4, 0.6); cpb$id <- seq_len(nrow(cpb)); cpb$s <- rbinom(nrow(cpb), 1, 0.5)
cps <- survSplit(Surv(time, status) ~ ., data = cpb, cut = 10, episode = "ep"); cps$z <- ifelse(cps$tstart >= 10, cps$z, 0)
out$cp <- cached("cp", list(data = list(start = cps$tstart, stop = cps$time, status = cps$status, trt = cps$trt, z = cps$z, cl = cps$cl, s = cps$s),
  reml = brute(cps, "efron", "reml", lhs = "Surv(tstart, time, status)", extra = " + strata(s)"),
  aic = brute(cps, "breslow", "aic", lhs = "Surv(tstart, time, status)", extra = " + strata(s)")))

# integer case weights: R coxph(weights =) and R on the replicated rows
wt <- rep(1:3, length.out = nrow(a)); rep_a <- a[rep(seq_len(nrow(a)), wt), ]
out$weights <- cached("weights", list(w = wt, reml = brute(a, "breslow", "reml", w = wt), remlRep = brute(rep_a, "breslow", "reml")))

# no frailty in the data: REML on a set where R's equation has no positive root, if any (theta at 1e-4)
nf <- sim(15, 30, 4, 0)
gnf <- function(th) { f <- fixedFit(nf, "efron", th); (sum(frl(f)^2) + sum(fvr(f))) / (30 * th) - 1 }
out$nofrailty <- list(data = dat(nf), g1e4 = gnf(1e-4), g1e2 = gnf(0.01), remlR = rDefault(nf, "efron", "reml"),
  cox = list(coefficients = unname(coef(coxph(Surv(time, status) ~ trt + z, data = nf, control = ctl)))))

writeLines(js(out), "test/frailty4-r.json")
