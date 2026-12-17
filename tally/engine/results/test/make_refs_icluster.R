# Reference numbers for results/icluster.mjs from R: glm (binomial cloglog with offset; coefficients),
# geepack::geese (independence, coefficients and plain sandwich SE), a base-R Mancl-DeRouen covariance written
# from the paper (Mancl and DeRouen 2001), and survival::survreg (Weibull, interval2, cluster = vial: robust
# covariance as information); the rows are checked by maximising the flies' interval-censored likelihood directly
# (optim + numDeriv Newton, no rows), with the robust covariance V M V built here from exact per-fly scores (numDeriv
# Richardson derivatives of each fly's log-likelihood; survreg's dfbeta residuals are not the exact score for
# interval-censored rows, see NOTES in stage-6-icluster.md). The bin edges and rows are built here independently from the rule in icluster.mjs. Invented data,
# fixed seed, stored with the numbers in refs-icluster.json. Numbers only: no code is taken from R packages.
# Run from tally/engine/results/test:  Rscript make_refs_icluster.R
suppressPackageStartupMessages({ library(geepack); library(survival); library(jsonlite); library(numDeriv) })
set.seed(20261119)

# Flies in vials: 2 lines x 2 treatments, `per` vials a cell, ~10 flies a vial, gamma vial frailty, Weibull times,
# checks every `every` days per vial (offset `shift`), end at day `end`, some flies lost at a random check.
flies <- function(per, every, end, b, lost = 0.05) {
  out <- NULL
  for (w in 0:1) for (t in 0:1) for (v in seq_len(per)) {
    m <- sample(8:12, 1); fr <- rgamma(1, 1 / 0.3, 1 / 0.3); ev <- sample(every, 1); sh <- if (ev > 1) sample(0:(ev - 1), 1) else 0
    checks <- sort(unique(c(0, seq(sh, end, by = ev), end))); checks <- checks[checks >= 0]
    h <- 4e-4 * exp(b[1] * w + b[2] * t + b[3] * w * t) * fr
    T <- (-log(runif(m)) / h)^(1 / 2.2)
    cut <- ifelse(runif(m) < lost, sample(checks[checks > 0 & checks < end], m, replace = TRUE), Inf)
    la <- fd <- numeric(m)
    for (i in seq_len(m)) {
      if (cut[i] < T[i]) { la[i] <- cut[i]; fd[i] <- NA }
      else if (T[i] >= end) { la[i] <- end; fd[i] <- NA }
      else { k <- max(which(checks <= T[i])); la[i] <- checks[k]; fd[i] <- checks[k + 1] }
    }
    out <- rbind(out, data.frame(lastAlive = la, foundDead = fd, within = c("wt", "mut")[w + 1], treatment = c("std", "yeast")[t + 1],
                                 cluster = sprintf("v%d%d%02d", w, t, v)))
  }
  out
}

edgesOf <- function(L, R, maxK) {
  dt <- R[!is.na(R)]; all <- sort(unique(c(L, dt))); end <- max(all)
  cand <- all[all > 0 & all < end]
  cand <- cand[sapply(cand, function(x) !any(!is.na(R) & L < x & x < R))]
  D <- length(dt); cum <- function(x) sum(dt <= x); e <- 0
  if (maxK > 1) for (j in 1:(maxK - 1)) {
    ok <- cand[cand > e[length(e)] & sapply(cand, cum) >= j * D / maxK]
    if (!length(ok)) break
    b <- ok[1]; if (cum(b) > cum(e[length(e)]) && cum(b) < D) e <- c(e, b)
  }
  c(e, end)
}
rowsOf <- function(L, R, e) {
  out <- NULL
  for (i in seq_along(L)) for (j in 2:length(e)) {
    a <- e[j - 1]; b <- e[j]
    if (L[i] > a) out <- rbind(out, c(i, j - 1, 0, log(min(b, L[i]) - a)))
    if (!is.na(R[i]) && R[i] <= b) { out <- rbind(out, c(i, j - 1, 1, log(R[i] - L[i]))); break }
    if (is.na(R[i]) && L[i] <= b) break
  }
  data.frame(row = out[, 1], bin = out[, 2], y = out[, 3], off = out[, 4])
}
mergeOf <- function(L, R, e) repeat {
  pp <- rowsOf(L, R, e); K <- length(e) - 1
  bad <- which(sapply(1:K, function(j) !any(pp$bin == j & pp$y == 0)))
  if (!length(bad) || K == 1) return(e)
  e <- e[-(if (bad[1] == 1) 2 else bad[1])]
}

one <- function(id, d) {
  L <- d$lastAlive; R <- d$foundDead; G <- length(unique(d$cluster))
  maxK <- max(1, min(10, G - 3 - 5)); e <- mergeOf(L, R, edgesOf(L, R, maxK)); K <- length(e) - 1
  pp <- rowsOf(L, R, e)
  pp$w <- as.numeric(d$within[pp$row] == "mut"); pp$t <- as.numeric(d$treatment[pp$row] == "yeast"); pp$wt <- pp$w * pp$t
  pp$vial <- d$cluster[pp$row]; pp$bin <- factor(pp$bin, levels = 1:K)
  pp <- pp[order(pp$vial, pp$row, as.integer(pp$bin), pp$y), ]
  fo <- if (K > 1) y ~ bin + w + t + wt + offset(off) else y ~ w + t + wt + offset(off)
  st <- c(log(sum(pp$y) / sum(exp(pp$off))), rep(0, K - 1 + 3))
  g <- glm(fo, family = binomial("cloglog"), data = pp, start = st, control = glm.control(epsilon = 1e-14, maxit = 100))
  X <- model.matrix(g); p <- ncol(X); b <- coef(g)
  for (it in 1:50) {   # Fisher scoring polish: glm's deviance criterion can stop with the score near 1e-8
    eta <- drop(X %*% b) + pp$off; mu <- 1 - exp(-exp(eta)); dmu <- exp(eta - exp(eta)); v <- mu * (1 - mu)
    step <- solve(crossprod(X * (dmu / sqrt(v))), colSums(X * ((pp$y - mu) / v * dmu))); b <- b + step
    if (max(abs(step)) < 1e-13) break }
  eta <- drop(X %*% b) + pp$off
  mu <- 1 - exp(-exp(eta)); dmu <- exp(eta - exp(eta)); v <- mu * (1 - mu)
  Xw <- X * (dmu / sqrt(v)); rw <- (pp$y - mu) / sqrt(v)
  Hi <- solve(crossprod(Xw)); ids <- split(seq_len(nrow(pp)), pp$vial); M <- Ml <- matrix(0, p, p)
  for (r in ids) { Xi <- Xw[r, , drop = FALSE]; S <- Xi %*% Hi %*% t(Xi)
    u <- t(Xi) %*% solve(diag(length(r)) - S, rw[r]); M <- M + u %*% t(u)
    ul <- t(Xi) %*% rw[r]; Ml <- Ml + ul %*% t(ul) }
  md <- Hi %*% M %*% Hi; lz <- Hi %*% Ml %*% Hi
  gp <- geese(fo, id = factor(vial), data = pp, family = binomial("cloglog"), corstr = "independence", b = unname(b),
              control = geese.control(epsilon = 1e-12, maxit = 100))
  df <- G - p; tq <- qt(0.975, df); ix <- function(n) which(names(b) == n)
  lc <- function(L) { est <- sum(L * b); s <- sqrt(drop(t(L) %*% md %*% L)); list(log = est, se = s, lower = est - tq * s, upper = est + tq * s, p = 2 * pt(-abs(est / s), df)) }
  Lof <- function(...) { L <- rep(0, p); for (n in c(...)) L[ix(n)] <- 1; L }
  # Weibull AFT on the intervals, robust by vial.
  dd <- d; dd$l <- ifelse(L > 0, L, NA); dd$r <- R
  sr <- survreg(Surv(l, r, type = "interval2") ~ within * treatment, data = transform(dd, within = factor(within, c("wt", "mut")), treatment = factor(treatment, c("std", "yeast"))),
                dist = "weibull", cluster = cluster, control = survreg.control(rel.tolerance = 1e-12, maxiter = 100))
  sb <- unname(c(coef(sr), log(sr$scale))); Xs <- model.matrix(~ factor(within, c("wt", "mut")) * factor(treatment, c("std", "yeast")), d)
  ll1 <- function(th, i) { eta <- sum(Xs[i, ] * th[1:4]); s <- exp(th[5]); S <- function(x) exp(-exp((log(x) - eta) / s))
    if (is.na(dd$l[i])) log(-expm1(-exp((log(dd$r[i]) - eta) / s))) else if (is.na(dd$r[i])) log(S(dd$l[i])) else log(S(dd$l[i]) - S(dd$r[i])) }
  U <- t(sapply(seq_len(nrow(d)), function(i) grad(function(x) ll1(x, i), sb)))
  Vn <- unname(sr$naive.var); rv <- Vn %*% crossprod(rowsum(U, d$cluster)) %*% Vn
  sig <- sr$scale; b3 <- sb[4]; gr <- c(-1 / sig, b3 / sig); vg <- drop(t(gr) %*% rv[4:5, 4:5] %*% gr)
  sse <- sqrt(vg * G / (G - 1)); stq <- qt(0.975, G - 1)
  # Independent check of the rows: maximise the interval-censored likelihood of the flies directly (piecewise-constant
  # hazard on the same edges; censored: -H(L) e^xb; dead: -H(L) e^xb + log(1 - exp(-(H(R) - H(L)) e^xb))), optim then
  # Newton steps with numDeriv; parameters mapped to glm's coding (intercept = log lambda_1, bin_j = log lambda_j - log lambda_1).
  xf <- cbind(as.numeric(d$within == "mut"), as.numeric(d$treatment == "yeast")); xf <- cbind(xf, xf[, 1] * xf[, 2])
  Hof <- function(tt, lam) sapply(tt, function(x) sum(lam * pmax(0, pmin(x, e[-1]) - e[-(K + 1)])))
  llf <- function(th) { lam <- exp(th[1:K]); r <- exp(drop(xf %*% th[K + 1:3])); HL <- Hof(L, lam) * r
    dead <- !is.na(R); HR <- numeric(length(L)); HR[dead] <- Hof(R[dead], lam) * r[dead]
    sum(-HL) + sum(log(-expm1(-(HR[dead] - HL[dead])))) }
  th <- optim(rep(c(log(sum(!is.na(R)) / sum(L)), 0), c(K, 3)), llf, method = "BFGS", control = list(fnscale = -1, reltol = 1e-15, maxit = 1000))$par
  for (k in 1:20) { gr0 <- grad(llf, th); st <- solve(hessian(llf, th), gr0); th <- th - st; if (max(abs(st)) < 1e-11) break }
  flyMLE <- c(th[1], if (K > 1) th[2:K] - th[1], th[K + 1:3])
  list(id = id, data = list(lastAlive = L, foundDead = R, within = d$within, treatment = d$treatment, cluster = d$cluster),
       edges = e, K = K, rows = nrow(pp), deaths = sum(pp$y), foundDead = sum(!is.na(R)), flyMLE = flyMLE, flyMLEGrad = max(abs(grad(llf, th))), G = G, df = df, names = names(b),
       glm = list(coefficients = unname(b), glmOnly = unname(coef(g))), geepack = list(coefficients = unname(gp$beta), se = unname(summary(gp)$mean[, "san.se"])),
       glmPolishSteps = it,
       md = list(se = unname(sqrt(diag(md))), cov = unname(md)), lz = list(se = unname(sqrt(diag(lz)))),
       interaction = lc(Lof("wt")), simple = list(lc(Lof("t")), lc(Lof("t", "wt"))), line = list(lc(Lof("w")), lc(Lof("w", "wt"))),
       survreg = list(coefficients = sb, naiveCov = Vn, robustCov = rv, survregRobustCov = unname(sr$var), scale = sig, logLik = sr$loglik[2],
                      interaction = list(log = -b3 / sig, se = sse, lower = -b3 / sig - stq * sse, upper = -b3 / sig + stq * sse, p = 2 * pt(-abs(-b3 / sig / sse), G - 1))))
}

d1 <- flies(5, 1, 50, c(0.3, 0.5, 0.5))            # daily checks, 20 vials: K = 10
d2 <- flies(3, c(1, 2), 45, c(0.2, 0.4, 0.7))      # vials checked every 1 or 2 days, 12 vials: K <= 4
d3 <- d2[d2$cluster %in% c("v0001", "v0002", "v0101", "v0102", "v1001", "v1002", "v1101", "v1102"), ]   # 8 vials: K = 1
cases <- list(one("daily_20vials", d1), one("mixed_checks_12vials", d2), one("one_bin_8vials", d3))
writeLines(toJSON(list(R = R.version.string, geepack = as.character(packageVersion("geepack")), survival = as.character(packageVersion("survival")), cases = cases),
                  digits = NA, auto_unbox = TRUE, na = "null"), "refs-icluster.json")
