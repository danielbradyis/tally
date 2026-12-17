# Reference for sv.clusterMaxT (QUESTIONS.md 19 November 2026, "Cox few clusters: max-t df rule").
# R 4.3.3, survival, mvtnorm, multcomp. Run: Rscript test/maxt-r.R  (writes test/maxt-r.json; about 50 minutes)
# The CR2 parts (shares, CR2 adjustment, HTZ df) are the plain-loop functions of test/fewcluster-r.R,
# taken from it by evaluating only its function definitions. Per contrast i vs j: estimate, SE
# sqrt(c'Vc), Bell-McCaffrey df and design df for that contrast row. The simultaneous values at a
# fractional df are a different route from the engine's: P(max |T| <= c) = integral over the
# chi scale s of mvtnorm's pmvnorm (Genz-Bretz, singular correlations allowed) at s c, by R's
# integrate() against the density of s = sqrt(chi2_df / df); the critical value by uniroot.
# Whole-number df: multcomp glht (summary single-step, confint) and mvtnorm qmvt directly.
suppressMessages({ library(survival); library(mvtnorm); library(multcomp) })
ex <- parse("test/fewcluster-r.R")
for (e in ex) if (is.call(e) && identical(e[[1]], as.name("<-")) && is.call(e[[3]]) && identical(e[[3]][[1]], as.name("function"))) eval(e)
designParts <- function(d, X, w) { Om <- designOm(d, X, w); list(Om = Om, Bs = cr2Bs(Om), cov = solve(Reduce(`+`, Om))) } # as designDf in fewcluster-r.R
# P(max |T_i| <= c), T multivariate t with correlation R on df (fractional allowed)
pmax2 <- function(c, R, df) {
  f <- function(s) sapply(s, function(si) pmvnorm(lower = rep(-si * c, nrow(R)), upper = rep(si * c, nrow(R)), corr = R,
    algorithm = GenzBretz(maxpts = 1e6, abseps = 2e-7, releps = 0))) * 2 * df * s * dchisq(df * s^2, df)
  integrate(f, 0, Inf, rel.tol = 1e-6, abs.tol = 1e-7, subdivisions = 200, stop.on.error = FALSE)$value
}
family <- function(k, fam) {
  if (fam == "control") return(lapply(2:k, function(i) c(i, 1)))
  pr <- list(); for (j in 1:k) for (i in (j + 1):k) if (i > j && i <= k) pr[[length(pr) + 1]] <- c(i, j); pr
}
caseOf <- function(d, xs, ties, level = 0.95) {
  set.seed(1)
  X <- as.matrix(d[, xs, drop = FALSE]); w <- rep(1, nrow(d))
  fit <- coxph(as.formula(paste("Surv(time, event) ~", paste(xs, collapse = " + "), if (!is.null(d$strata)) "+ strata(strata)" else "")), data = d, cluster = cluster, ties = ties)
  b <- coef(fit); cov <- fit$naive.var; p <- length(b)
  sg <- rowsum(residuals(fit, type = "score", weighted = TRUE), d$cluster, reorder = TRUE)
  Om <- withSs(shares(d, X, b, ties, w), cov); G <- length(Om); Bs <- cr2Bs(Om)
  V <- Reduce(`+`, lapply(1:G, function(g) { dg <- cov %*% Bs[[g]] %*% sg[g, ]; dg %*% t(dg) }))
  dp <- designParts(d, X, w); k <- p + 1
  out <- list(data = list(time = d$time, event = d$event, cluster = d$cluster, strata = if (is.null(d$strata)) NULL else d$strata, x = setNames(lapply(xs, function(v) num(d[[v]])), xs)), ties = ties, coef = num(b))
  for (fam in c("control", "pairs")) {
    pr <- family(k, fam)
    C <- t(sapply(pr, function(ij) { r <- rep(0, p); if (ij[1] > 1) r[ij[1] - 1] <- 1; if (ij[2] > 1) r[ij[2] - 1] <- r[ij[2] - 1] - 1; r }))
    est <- drop(C %*% b); S <- C %*% V %*% t(C); se <- sqrt(diag(S)); R <- cov2cor(S); tt <- est / se
    df <- sapply(seq_along(pr), function(r) htz(Om, Bs, cov, C[r, , drop = FALSE]))
    dDf <- sapply(seq_along(pr), function(r) htz(dp$Om, dp$Bs, dp$cov, C[r, , drop = FALSE]))
    joint <- min(df, dDf)
    crit <- uniroot(function(c) pmax2(c, R, joint) - level, c(1.5, 8), tol = 1e-7)$root
    padj <- sapply(tt, function(v) 1 - pmax2(abs(v), R, joint))
    # whole-number check: multcomp at floor(joint) df
    d0 <- floor(joint)
    g <- glht(parm(b, V, df = d0), linfct = C)
    sm <- summary(g, test = adjusted("single-step"))
    ci <- confint(g, level = level, calpha = univariate_calpha()); set.seed(2)
    cq <- qmvt(level, tail = "both.tails", corr = R, df = d0, algorithm = GenzBretz(maxpts = 2e6, abseps = 1e-7, releps = 0))$quantile
    set.seed(3); cg <- confint(g, level = level)
    out[[fam]] <- list(levels = lapply(pr, function(ij) num(ij - 1)), estimate = num(est), se = num(se), df = num(df), designDf = num(dDf), joint = joint,
      corr = mat(R), t = num(tt), critical = crit, pAdjusted = num(padj), lower = num(exp(est - crit * se)), upper = num(exp(est + crit * se)),
      whole = list(df = d0, critical = cq, criticalGlht = attr(cg$confint, "calpha"), pAdjusted = num(sm$test$pvalues), lower = num(exp(cg$confint[, "lwr"])), upper = num(exp(cg$confint[, "upr"]))))
  }
  out
}
# three groups per vial, 12 vials (k = 3), and fewcluster-r.R's coxA design: four groups, 12 vials
simK <- function(seed, G, k, theta = 0.5, sizes = c(10, 10), end = 40) {
  set.seed(seed); rows <- list()
  for (g in 1:G) {
    fr <- if (theta > 0) rgamma(1, 1 / theta, scale = theta) else 1; m <- if (sizes[1] == sizes[2]) sizes[1] else sample(sizes[1]:sizes[2], 1)
    tt <- rexp(m, fr / 30); lv <- (g - 1) %% k
    rows[[g]] <- data.frame(time = ceiling(pmin(tt, end)), event = as.integer(tt <= end), cluster = g, x1 = as.integer(lv == 1), x2 = as.integer(lv == 2), x3 = as.integer(lv == 3))
  }
  do.call(rbind, rows)
}
a <- simK(20261131, 12, 3)
b <- simCox(20261121, 12, "vial")
cc <- simK(20261132, 15, 4, theta = 0, sizes = c(6, 14), end = 20)
big <- simK(20261133, 30, 3)  # smallest df above 8: the rule's max-t branch
# stratified (results-24: stratlogrank and the survival2 cox_cluster_cr2 sensitivity): vials nested in experiments
# (strata), every treatment level in every experiment, a stratum effect on the baseline hazard (hazard x 1, 1.8, 0.6)
simS <- function(seed, S, perS, k, theta = 0.5, sizes = c(10, 10), end = 40) {
  set.seed(seed); rows <- list(); g <- 0
  for (s in 1:S) for (v in 1:perS) {
    g <- g + 1; fr <- if (theta > 0) rgamma(1, 1 / theta, scale = theta) else 1; m <- if (sizes[1] == sizes[2]) sizes[1] else sample(sizes[1]:sizes[2], 1)
    tt <- rexp(m, fr * c(1, 1.8, 0.6)[s] / 30); lv <- (v - 1) %% k
    rows[[g]] <- data.frame(time = ceiling(pmin(tt, end)), event = as.integer(tt <= end), cluster = g, strata = s, x1 = as.integer(lv == 1), x2 = as.integer(lv == 2), x3 = as.integer(lv == 3))
  }
  do.call(rbind, rows)
}
s3 <- simS(20261141, 2, 12, 3)                                       # 3 groups, 2 experiments of 12 vials
s4 <- simS(20261142, 3, 8, 4, theta = 0, sizes = c(6, 14), end = 20) # 4 groups, 3 experiments of 8 vials, Breslow
s3big <- simS(20261143, 3, 15, 3)                                     # 3 groups, 45 vials: the max-t branch
out <- list(versions = list(R = R.version.string, survival = as.character(packageVersion("survival")), mvtnorm = as.character(packageVersion("mvtnorm")), multcomp = as.character(packageVersion("multcomp"))),
  k3 = caseOf(a, c("x1", "x2"), "efron"), k4 = caseOf(b, c("x1", "x2", "x3"), "efron"), k4b = caseOf(cc, c("x1", "x2", "x3"), "breslow"), k3big = caseOf(big, c("x1", "x2"), "efron"),
  s3 = caseOf(s3, c("x1", "x2"), "efron"), s4 = caseOf(s4, c("x1", "x2", "x3"), "breslow"), s3big = caseOf(s3big, c("x1", "x2"), "efron"))
writeLines(toJSON(out), "test/maxt-r.json")
