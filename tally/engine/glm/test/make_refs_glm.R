# R reference values for glm.mjs: writes test/refs-r.json. Run from this folder:
#   R_LIBS=/tmp/Rlib Rscript test/make_refs_glm.R
# Needs MASS, logistf, brglm2, jsonlite. Data: synthetic, made here from fixed seeds (no package
# data). R does the fitting; only its numbers are stored. Profile limits are computed two ways:
# MASS confint (profile on a grid, then spline interpolation: good to about 1e-4) and exact roots
# found with uniroot on R refits (glm.fit / glm.nb with the coefficient moved into the offset).
suppressMessages({ library(MASS); library(logistf); library(brglm2); library(jsonlite) })
args <- commandArgs(FALSE); here <- dirname(sub("--file=", "", grep("--file=", args, value = TRUE)))
ctl <- glm.control(epsilon = 1e-14, maxit = 200)
un <- function(x) unname(as.numeric(x))
cases <- list()
add <- function(id, model, data, expect, tol, source, note = NULL) {
  cases[[length(cases) + 1]] <<- list(id = id, model = model, data = data, expect = expect, tol = tol, source = source, note = note)
}

# Exact profile limits by refitting with column j held at b (in the offset). dev(b) is the
# deviance (or -2 log L for the negative binomial); stat = (dev(b) - dev0) / disp.
root_limits <- function(devf, est, se, dev0, crit, disp = 1) {
  g <- function(b) { v <- tryCatch(devf(b), error = function(e) NA); sign(b - est) * sqrt(max(0, (v - dev0) / disp)) }
  side <- function(s) {   # bracket by doubling; a refit that fails far out is retried half way back
    lo <- est; d <- crit * se
    for (k in 1:40) { b <- est + s * d; gb <- g(b)
      for (t in 1:30) { if (!is.na(gb)) break; b <- (lo + b) / 2; gb <- g(b) }
      if (s * gb >= crit) break; lo <- b; d <- 2 * d }
    uniroot(function(x) s * g(x) - crit, sort(c(lo, b)), tol = 1e-13 * (abs(est) + se), maxiter = 500)$root
  }
  c(side(-1), side(1))
}
glm_dev_at <- function(X, y, fam, w, off, j, start = NULL) { last <- start[-j]; function(b) {
  f <- function(st) glm.fit(X[, -j, drop = FALSE], y, weights = w, offset = off + b * X[, j], family = fam, control = ctl, start = st)
  if (is.null(start)) return(f(NULL)$deviance)
  # warm start (inverse links): from the last refit that worked, else the full fit, else cold
  r <- tryCatch(f(last), error = function(e) tryCatch(f(start[-j]), error = function(e) f(NULL)))
  if (r$converged) last <<- r$coefficients
  r$deviance
}}
# LR test of one coefficient against 0: chi-squared(1), or F(1, df) when the dispersion is estimated
lr_drop <- function(devf, dev0, disp = 1, df = NULL) { s <- (devf(0) - dev0) / disp; c(s, if (is.null(df)) pchisq(s, 1, lower.tail = FALSE) else pf(s, 1, df, lower.tail = FALSE)) }

# Everything R's glm gives for one fit, plus exact profile limits and LR tests.
glm_case <- function(fit, X, y, fam, w, off, crit, profile = TRUE, warm = FALSE) {
  s <- summary(fit); est <- coef(fit); se <- sqrt(diag(vcov(fit)))
  disp <- s$dispersion
  out <- list(coefficients = un(est), se = un(se), p = un(s$coefficients[, 4]), deviance = deviance(fit),
              nullDeviance = fit$null.deviance, dfResidual = fit$df.residual,
              pearsonChi2 = sum(residuals(fit, "pearson")^2))
  if (!fit$family$family %in% c("quasipoisson", "quasibinomial")) { out$logLik <- as.numeric(logLik(fit)); out$aic <- AIC(fit) } else out$dispersion <- disp
  if (profile) {
    lim <- lr <- list()
    for (j in seq_along(est)) {
      dv <- glm_dev_at(X, y, fam, w, off, j, if (warm) un(est))
      lim[[j]] <- root_limits(dv, est[[j]], se[[j]], deviance(fit), crit, disp)
      lr[[j]] <- lr_drop(dv, deviance(fit), disp, if (fit$family$family %in% c("quasipoisson", "quasibinomial", "Gamma", "inverse.gaussian")) fit$df.residual)
    }
    out$profile <- lim; out$lr <- sapply(lr, `[`, 1); out$lrP <- sapply(lr, `[`, 2)
    out$confintMASS <- unname(lapply(seq_along(est), function(j) un(suppressMessages(confint(fit))[j, ])))
  }
  out
}

## 1. Logistic, binary, continuous and factor predictors
set.seed(20261119)
n <- 80; x1 <- round(rnorm(n), 3); x2 <- round(runif(n, 0, 2), 3); g <- sample(c("a", "b", "c"), n, TRUE)
eta <- -0.4 + 0.9 * x1 - 0.7 * x2 + c(a = 0, b = 0.8, c = -0.5)[g]
y <- rbinom(n, 1, plogis(eta))
d <- data.frame(y, x1, x2, g = factor(g, levels = c("a", "b", "c")))
fit <- glm(y ~ x1 + x2 + g, binomial, d, control = ctl); X <- model.matrix(fit)
e <- glm_case(fit, X, y, binomial(), rep(1, n), rep(0, n), qnorm(0.975))
e$fitted <- un(fitted(fit)); e$residualsDeviance <- un(residuals(fit, "deviance"))
e$residualsPearson <- un(residuals(fit, "pearson")); e$leverage <- un(hatvalues(fit))
small <- glm(y ~ x1 + x2, binomial, d, control = ctl); a <- anova(small, fit, test = "Chisq")
e$compare <- list(dropTerms = list("g"), difference = a$Deviance[2], df = a$Df[2], p = a[2, "Pr(>Chi)"])
add("r.logit.binary", list(response = "y", terms = list("x1", "x2", "g"), family = "binomial", factors = list(g = list("a", "b", "c"))),
    list(y = y, x1 = x1, x2 = x2, g = g), e, list(rel = 1e-8, abs = 1e-10, relProfile = 1e-8, relMASS = 1e-3),
    "R glm (epsilon 1e-14); profile: uniroot on glm.fit refits (1e-13); confintMASS: MASS confint.glm")

## 2. Grouped binomial, probit and cloglog
set.seed(20261120)
k <- 24; dose <- round(rep(seq(0.2, 2.5, length.out = 8), 3), 3); grp <- rep(c("p", "q", "r"), each = 8)
m <- sample(15:30, k, TRUE)
for (lk in c("probit", "cloglog")) {
  fam <- binomial(link = lk)
  s_ <- rbinom(k, m, fam$linkinv(-1.6 + 1.1 * dose + c(p = 0, q = 0.4, r = -0.3)[grp]))
  dd <- data.frame(s = s_, m, dose, grp = factor(grp))
  fit <- glm(cbind(s, m - s) ~ dose + grp, fam, dd, control = ctl); X <- model.matrix(fit)
  e <- glm_case(fit, X, s_ / m, fam, m, rep(0, k), qnorm(0.975))
  e$fitted <- un(fitted(fit))
  add(paste0("r.", lk, ".grouped"), list(response = "s", trials = "m", terms = list("dose", "grp"), family = "binomial", link = lk, factors = list(grp = list("p", "q", "r"))),
      list(s = s_, m = m, dose = dose, grp = grp), e, list(rel = 1e-8, abs = 1e-10, relProfile = 1e-8, relMASS = 1e-3),
      "R glm (epsilon 1e-14); profile: uniroot on glm.fit refits; confintMASS: MASS confint.glm")
}

## 3. Poisson with offset and prior weights; quasi-Poisson
set.seed(20261121)
n <- 50; x <- round(runif(n, -1, 1), 3); tr <- sample(c("ctl", "trt"), n, TRUE); expo <- round(runif(n, 1, 5), 2)
w <- sample(1:3, n, TRUE); off <- log(expo)
yP <- rpois(n, expo * exp(0.3 + 0.6 * x + 0.5 * (tr == "trt")))
yQ <- rnbinom(n, mu = expo * exp(0.3 + 0.6 * x + 0.5 * (tr == "trt")), size = 2)
dd <- data.frame(yP, yQ, x, tr = factor(tr), off, w)
fit <- glm(yP ~ x + tr + offset(off), poisson, dd, weights = w, control = ctl); X <- model.matrix(fit)
e <- glm_case(fit, X, yP, poisson(), w, off, qnorm(0.975))
e$fitted <- un(fitted(fit)); e$residualsDeviance <- un(residuals(fit, "deviance"))
e$residualsPearson <- un(residuals(fit, "pearson")); e$leverage <- un(hatvalues(fit))
add("r.poisson.offset.weights", list(response = "y", terms = list("x", "tr"), family = "poisson", offset = "off", weights = "w", factors = list(tr = list("ctl", "trt"))),
    list(y = yP, x = x, tr = tr, off = off, w = w), e, list(rel = 1e-8, abs = 1e-10, relProfile = 1e-8, relMASS = 1e-3),
    "R glm (epsilon 1e-14); profile: uniroot on glm.fit refits; confintMASS: MASS confint.glm")
fit <- glm(yQ ~ x + tr + offset(off), quasipoisson, dd, control = ctl); X <- model.matrix(fit)
e <- glm_case(fit, X, yQ, quasipoisson(), rep(1, n), off, qt(0.975, fit$df.residual))
disp <- summary(fit)$dispersion   # limits with the normal cutoff too, for comparison with MASS
e$profileNormalCutoff <- lapply(1:3, function(j) root_limits(glm_dev_at(X, yQ, quasipoisson(), rep(1, n), off, j), coef(fit)[[j]], sqrt(vcov(fit)[j, j]), deviance(fit), qnorm(0.975), disp))
small <- glm(yQ ~ x + offset(off), quasipoisson, dd, control = ctl); a <- anova(small, fit, test = "F")
e$compare <- list(dropTerms = list("tr"), F = a$F[2], df1 = a$Df[2], df2 = a$`Resid. Df`[2], p = a[2, "Pr(>F)"])
add("r.quasipoisson.offset", list(response = "y", terms = list("x", "tr"), family = "poisson", offset = "off", dispersion = "estimate", factors = list(tr = list("ctl", "trt"))),
    list(y = yQ, x = x, tr = tr, off = off), e, list(rel = 1e-8, abs = 1e-10, relProfile = 1e-8, relMASS = 1e-3),
    "R glm quasipoisson; profile: uniroot on glm.fit refits with cutoff qt(0.975, df) on the deviance difference / dispersion; profileNormalCutoff: same with qnorm; confintMASS: MASS confint.glm")

## 4. Negative binomial (MASS::glm.nb), theta estimated
nb_fit <- function(Xr, y, o) glm.nb(y ~ Xr - 1 + offset(o), control = glm.control(epsilon = 1e-14, maxit = 200), method = "glm.fit")
polish <- function(f, y) { th <- theta.ml(y, fitted(f), limit = 200, eps = 1e-13); th }
set.seed(20261122)
n <- 70; x <- round(rnorm(n), 3); tr <- sample(c("ctl", "trt"), n, TRUE); expo <- round(runif(n, 1, 4), 2); off <- log(expo)
y <- rnbinom(n, mu = expo * exp(0.5 + 0.4 * x - 0.6 * (tr == "trt")), size = 1.5)
dd <- data.frame(y, x, tr = factor(tr), off)
fit <- glm.nb(y ~ x + tr + offset(off), dd, control = glm.control(epsilon = 1e-14, maxit = 200))
X <- model.matrix(fit); est <- coef(fit); se <- sqrt(diag(vcov(fit)))
nll <- function(par) -sum(dnbinom(y, size = par[4], mu = exp(off + X %*% par[1:3]), log = TRUE))
H <- optimHess(c(est, fit$theta), nll, control = list(ndeps = rep(1e-5, 4)))
e <- list(coefficients = un(est), se = un(se), seJoint = un(sqrt(diag(solve(H)))[1:3]), theta = fit$theta, seTheta = fit$SE.theta,
          thetaPolished = polish(fit, y), logLik = as.numeric(logLik(fit)), twologlik = fit$twologlik, aic = AIC(fit),
          deviance = deviance(fit), nullDeviance = fit$null.deviance, p = un(summary(fit)$coefficients[, 4]))
m2 <- -fit$twologlik; lim <- lr <- list()
for (j in 1:3) {
  devf <- function(b) -nb_fit(X[, -j, drop = FALSE], y, off + b * X[, j])$twologlik
  lim[[j]] <- root_limits(devf, est[[j]], se[[j]], m2, qnorm(0.975)); s <- devf(0) - m2
  lr[[j]] <- c(s, pchisq(s, 1, lower.tail = FALSE))
}
e$profile <- lim; e$lr <- sapply(lr, `[`, 1); e$lrP <- sapply(lr, `[`, 2)
e$confintMASSThetaFixed <- unname(lapply(1:3, function(j) un(suppressMessages(confint(fit))[j, ])))
add("r.negbin.offset", list(response = "y", terms = list("x", "tr"), family = "negativeBinomial", offset = "off", factors = list(tr = list("ctl", "trt"))),
    list(y = y, x = x, tr = tr, off = off), e, list(rel = 1e-8, abs = 1e-10, relTheta = 1e-8, relSeJoint = 2e-6, relProfile = 1e-8, relMASS = 1e-3),
    "MASS glm.nb (epsilon 1e-14); seJoint: optimHess of -log L (dnbinom) at (beta, theta); profile: uniroot on glm.nb refits, theta re-estimated at each point; confintMASSThetaFixed: MASS confint (theta held at its estimate)")

## 5. Firth logistic (logistf; brglm2 AS_mean as a second route)
lctl <- logistf.control(maxit = 5000, lconv = 1e-11, gconv = 1e-11, xconv = 1e-11)
plctl <- logistpl.control(maxit = 5000, lconv = 1e-11, xconv = 1e-11)
# Exact penalised profile: logistf refits with column j held at b (logistf.mod.control terms.fit fits the other
# columns; init holds j; the penalty stays that of the full design). dev = -2 penalised log L.
firth_case <- function(fml, dd, nested = NULL, keep = NULL, route = "logistf") {
  f <- logistf(fml, dd, control = lctl, plcontrol = plctl)
  b <- glm(fml, binomial, dd, method = "brglmFit", type = "AS_mean", epsilon = 1e-13, maxit = 500)
  X <- model.matrix(b); est <- un(f$coefficients); k <- length(est); p <- c(plogis(X %*% est))
  seF <- sqrt(diag(solve(crossprod(X * sqrt(p * (1 - p))))))          # (X'WX)^-1, Heinze and Schemper (2002)
  dev0 <- -2 * un(f$loglik["full"])
  devf <- function(j) function(bj) { init <- est; init[j] <- bj
    -2 * un(suppressWarnings(logistf(fml, dd, control = lctl, pl = FALSE, modcontrol = logistf.mod.control(terms.fit = setdiff(1:k, j)), init = init))$loglik["full"]) }
  # route "optim": under separation logistf's restricted fits report a log-likelihood that does not
  # match its own coefficients (fitted probabilities 0 or 1), so maximise the penalised
  # log-likelihood l + 0.5 log det(X'WX) directly with R optim (BFGS, warm and cold starts, best kept)
  if (route == "optim") {
    yy <- model.response(model.frame(fml, dd))
    pll <- function(bb) { pr <- c(plogis(X %*% bb)); sum(dbinom(yy, 1, pr, log = TRUE)) + 0.5 * as.numeric(determinant(crossprod(X * sqrt(pr * (1 - pr))))$modulus) }
    devf <- function(j) function(bj) { full <- function(q) { bb <- est; bb[-j] <- q; bb[j] <- bj; -pll(bb) }
      best <- Inf; for (st in list(est[-j], rep(0, k - 1))) { o <- optim(st, full, method = "BFGS", control = list(reltol = 1e-15, maxit = 10000)); best <- min(best, o$value) }
      2 * best }
  }
  lim <- lapply(1:k, function(j) root_limits(devf(j), est[j], seF[j], dev0, qnorm(0.975)))
  lr <- sapply(1:k, function(j) devf(j)(0) - dev0)
  e <- list(coefficients = est, se = un(seF), penalizedLogLik = un(f$loglik["full"]),
            profile = lim, lr = lr, lrP = pchisq(lr, 1, lower.tail = FALSE),
            logistf = list(se = un(sqrt(diag(f$var))), lower = un(f$ci.lower), upper = un(f$ci.upper), p = un(f$prob)),
            brglm2 = list(coefficients = un(coef(b)), se = un(sqrt(diag(vcov(b))))))
  if (!is.null(nested)) {
    a <- anova(f, formula = nested)   # logistf penalised LR test; the nested fit keeps the full model's penalty
    e$compare <- list(keepTerms = as.list(keep), difference = un(a$chisq), df = a$df, p = un(a$pval))
  }
  e
}
set.seed(20261123)
n <- 40; x1 <- round(rnorm(n), 3); x2 <- round(rnorm(n), 3); x3 <- rbinom(n, 1, 0.4)
y <- rbinom(n, 1, plogis(-0.5 + 1.2 * x1 + 0.5 * x2 + 1.0 * x3))
dd <- data.frame(y, x1, x2, x3)
add("r.firth.logit.binary", list(response = "y", terms = list("x1", "x2", "x3"), family = "binomial", firth = TRUE),
    list(y = y, x1 = x1, x2 = x2, x3 = x3), firth_case(y ~ x1 + x2 + x3, dd, nested = ~ x2 + x3, keep = "x1"),
    list(rel = 1e-8, abs = 1e-10, relProfile = 1e-8, relP = 1e-8),
    "logistf (conv 1e-11): coefficients, penalised log-likelihood; se: (X'WX)^-1 at the estimate in R; profile, lr: uniroot on logistf refits with the coefficient held (logistf.mod.control terms.fit, init); logistf: its own var, PL limits and p as printed; compare: logistf anova(formula = ~ x2 + x3) (nested model keeps the full model's penalty); brglm2 brglmFit AS_mean")
set.seed(20261124)
n <- 30; z <- round(rnorm(n), 3); xs <- round(rnorm(n), 3); y <- as.numeric(xs + 0.1 > 0)   # x separates y completely
dd <- data.frame(y, z, xs)
add("r.firth.logit.separated", list(response = "y", terms = list("z", "x"), family = "binomial", firth = TRUE),
    list(y = y, z = z, x = xs), firth_case(y ~ z + xs, dd, route = "optim"),
    list(rel = 1e-8, abs = 1e-10, relProfile = 1e-8, relP = 1e-8),
    "logistf (conv 1e-11) on completely separated data: estimates, penalised log-likelihood; logistf: its PL lower limits and p (upper limits did not converge); profile, lr: uniroot on R optim (BFGS) maxima of the penalised log-likelihood with the coefficient held; brglm2 brglmFit AS_mean")

## 6. Firth Poisson (brglm2 AS_mean: for a canonical link mean bias reduction is the Jeffreys penalty)
set.seed(20261125)
n <- 36; g <- rep(c("a", "b", "c"), each = 12); x <- round(runif(n), 3)
y <- rpois(n, exp(0.4 + 0.5 * x + c(a = 0, b = 0.6, c = -0.2)[g])); y[g == "a"] <- 0   # a group of zeros
dd <- data.frame(y, g = factor(g), x)
b <- glm(y ~ g + x, poisson, dd, method = "brglmFit", type = "AS_mean", epsilon = 1e-13, maxit = 500)
Xb <- model.matrix(b); mu <- fitted(b)
e <- list(coefficients = un(coef(b)), se = un(sqrt(diag(vcov(b)))),
          penalizedLogLik = sum(dpois(y, mu, log = TRUE)) + 0.5 * as.numeric(determinant(crossprod(Xb * sqrt(mu)))$modulus))
add("r.firth.poisson.zeroGroup", list(response = "y", terms = list("g", "x"), family = "poisson", firth = TRUE, factors = list(g = list("a", "b", "c"))),
    list(y = y, g = g, x = x), e, list(rel = 1e-8, abs = 1e-10),
    "brglm2 brglmFit AS_mean (epsilon 1e-13); penalised log-likelihood: R dpois + 0.5 log det(X'WX) at the brglm2 estimate")

## 7. Gamma (log, inverse) and inverse Gaussian (1/mu^2, log); identity is not an engine link
# The dispersion is estimated (Pearson chi-squared / df), so profile limits use the qt cutoff on
# (deviance difference) / dispersion and LR tests F(1, df), as the engine. AIC: R's AIC() counts the
# dispersion (+1) at deviance / sum(w) (aicR, logLikR, dispersionR); the engine follows statsmodels
# (log-likelihood at the Pearson dispersion with shape w / phi, dispersion not counted). logLik and aic
# below are that convention, evaluated here with R's dgamma and the inverse Gaussian density formula.
rinvg <- function(n, mu, lambda) {   # Michael, Schucany and Haas (1976)
  v <- rnorm(n)^2; x <- mu + mu^2 * v / (2 * lambda) - mu / (2 * lambda) * sqrt(4 * mu * lambda * v + mu^2 * v^2)
  ifelse(runif(n) <= mu / (mu + x), x, mu^2 / x)
}
set.seed(20261126); ctl7 <- glm.control(epsilon = 1e-300, maxit = 500)
n <- 60; x <- round(runif(n, 0, 2), 3); g <- sample(c("u", "v", "w"), n, TRUE); w <- sample(1:3, n, TRUE)
specs <- list(
  list(id = "r.gamma.log", fam = Gamma("log"), link = "log", wts = FALSE, eta = function() 0.8 + 0.5 * x + c(u = 0, v = 0.4, w = -0.3)[g]),
  list(id = "r.gamma.inverse.weights", fam = Gamma("inverse"), link = "inverse", wts = TRUE, eta = function() 0.6 + 0.3 * x + c(u = 0, v = 0.2, w = -0.1)[g]),
  list(id = "r.invgauss.inverseSquared", fam = inverse.gaussian("1/mu^2"), link = "inverseSquared", wts = FALSE, eta = function() 0.5 + 0.4 * x + c(u = 0, v = 0.3, w = 0.1)[g]),
  list(id = "r.invgauss.log.weights", fam = inverse.gaussian("log"), link = "log", wts = TRUE, eta = function() 0.3 + 0.4 * x + c(u = 0, v = 0.3, w = -0.2)[g]))
for (sp in specs) {
  mu0 <- sp$fam$linkinv(sp$eta()); wt <- if (sp$wts) w else rep(1, n)
  y <- round(if (sp$fam$family == "Gamma") rgamma(n, shape = 4 * wt, scale = mu0 / (4 * wt)) else rinvg(n, mu0, 20 * wt), 5)
  dd <- data.frame(y, x, g = factor(g, levels = c("u", "v", "w")), wt)
  # R stops when the deviance changes by less than epsilon, and its dispersion and covariance use the weights of the
  # step before the last; for these links that leaves them about 1e-8 off R's own fixed point. So IRLS is run for a fixed
  # 500 iterations (epsilon 1e-300; R warns that it did not "converge"), after which the last two steps agree to rounding.
  fit <- suppressWarnings(glm(y ~ x + g, sp$fam, dd, weights = wt, control = ctl7)); X <- model.matrix(fit)
  disp <- summary(fit)$dispersion; df <- fit$df.residual; mu <- fitted(fit); rk <- fit$rank
  e <- glm_case(fit, X, y, sp$fam, wt, rep(0, n), qt(0.975, df), warm = TRUE)
  e$confintMASS <- NULL; e$logLik <- NULL; e$aic <- NULL
  e$dispersion <- disp
  ll <- if (sp$fam$family == "Gamma") sum(dgamma(y, shape = wt / disp, scale = mu * disp / wt, log = TRUE))
        else sum(0.5 * log(wt / (2 * pi * disp * y^3)) - wt * (y - mu)^2 / (2 * disp * y * mu^2))
  e$logLik <- ll; e$aic <- -2 * ll + 2 * rk
  e$logLikR <- as.numeric(logLik(fit)); e$aicR <- AIC(fit); e$dispersionR <- deviance(fit) / sum(wt); e$rank <- rk
  e$fitted <- un(mu); e$residualsDeviance <- un(residuals(fit, "deviance"))
  e$residualsPearson <- un(residuals(fit, "pearson")); e$leverage <- un(hatvalues(fit))
  small <- suppressWarnings(glm(y ~ x, sp$fam, dd, weights = wt, control = ctl7)); a <- anova(small, fit, test = "F")
  e$compare <- list(dropTerms = list("g"), F = a$F[2], df1 = a$Df[2], df2 = a$`Resid. Df`[2], p = a[2, "Pr(>F)"])
  fam <- if (sp$fam$family == "Gamma") "gamma" else "inverseGaussian"
  model <- list(response = "y", terms = list("x", "g"), family = fam, link = sp$link, factors = list(g = list("u", "v", "w")))
  data <- list(y = y, x = x, g = g)
  if (sp$wts) { model$weights <- "w"; data$w <- wt }
  add(sp$id, model, data, e, list(rel = 1e-8, abs = 1e-10, relProfile = 1e-8, relP = 1e-7),
      "R glm run 500 IRLS iterations (to its fixed point), dispersion Pearson / df; profile: uniroot on glm.fit refits, cutoff qt(0.975, df) on deviance difference / dispersion; lrP: F(1, df); logLik, aic: statsmodels convention evaluated in R (dgamma / inverse Gaussian density at the Pearson dispersion, shape w / phi; dispersion not counted); logLikR, aicR: R logLik and AIC (dispersion deviance / sum(w), counted); compare: anova F")
}

ver <- function(p) as.character(packageVersion(p))
out <- list(about = "glm.mjs references from R; see make_refs_glm.R. Level 0.95.",
            versions = list(r = R.version.string, MASS = ver("MASS"), logistf = ver("logistf"), brglm2 = ver("brglm2"), jsonlite = ver("jsonlite")),
            cases = cases)
writeLines(toJSON(out, auto_unbox = TRUE, digits = I(17), null = "null", pretty = FALSE), file.path(here, "refs-r.json"))
cat("wrote", length(cases), "cases\n")
