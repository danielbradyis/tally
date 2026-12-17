# R reference values for glm.mjs predict(), anova() and robust(): writes test/refs-r-extra.json. Run from this folder:
#   R_LIBS=/tmp/Rlib Rscript test/make-refs-extra.R
# R 4.3.3, MASS, car, sandwich, lmtest, jsonlite. Data: synthetic, made here from fixed seeds (no package data).
# R does the fitting; only its numbers are stored (no code is taken from these packages).
#  predict: predict.glm(type = "link", se.fit = TRUE) and (type = "response", se.fit = TRUE); the interval is
#    eta -/+ crit se.fit carried through family$linkinv (crit qnorm, or qt on the residual df when the dispersion is
#    estimated), ends swapped for decreasing links.
#  anova: car::Anova(type = 2 | 3, test.statistic = "LR" | "Wald" | "F"); type 3 fits use contr.sum.
#  robust: sandwich::vcovHC(type = "HC0" .. "HC3"); lmtest::coeftest for the p-value convention.
suppressMessages({ library(MASS); library(car); library(sandwich); library(lmtest); library(jsonlite) })
args <- commandArgs(FALSE); here <- dirname(sub("--file=", "", grep("--file=", args, value = TRUE)))
ctl <- glm.control(epsilon = 1e-14, maxit = 500)
un <- function(x) unname(as.numeric(x))
cases <- list()
# run IRLS on to its fixed point (with epsilon 1e-14 R stops one step early: its covariance then comes from the
# previous step's weights, about 1e-8 off)
fp <- function(f) suppressWarnings(update(f, start = coef(f), control = glm.control(epsilon = 1e-300, maxit = 60)))
lev <- function(n, k, p) sample(paste0(p, 1:k), n, replace = TRUE)

pred_part <- function(fit, nd, est_disp, decreasing = FALSE) {
  pl <- predict(fit, nd, type = "link", se.fit = TRUE); pr <- predict(fit, nd, type = "response", se.fit = TRUE)
  crit <- if (est_disp) qt(0.975, fit$df.residual) else qnorm(0.975)
  lo <- family(fit)$linkinv(pl$fit - crit * pl$se.fit); hi <- family(fit)$linkinv(pl$fit + crit * pl$se.fit)
  list(eta = un(pl$fit), seEta = un(pl$se.fit), mu = un(pr$fit), seMu = un(pr$se.fit),
       lower = un(if (decreasing) hi else lo), upper = un(if (decreasing) lo else hi))
}
an_part <- function(fit, type, test) {
  a <- Anova(fit, type = type, test.statistic = test)
  st <- grep("Chisq|^F$|F value", colnames(a), value = TRUE)[1]; pc <- grep("^Pr", colnames(a), value = TRUE)
  df <- if ("Df" %in% colnames(a)) a[["Df"]] else a[[grep("Df", colnames(a))[1]]]
  keep <- rownames(a) != "Residuals" & rownames(a) != "(Intercept)"
  list(type = type, test = test, terms = rownames(a)[keep], statistic = un(a[[st]][keep]), df = un(df[keep]), p = un(a[[pc]][keep]))
}
rob_part <- function(fit) {
  out <- lapply(c("HC0", "HC1", "HC2", "HC3"), function(t) un(vcovHC(fit, type = t)))
  names(out) <- c("HC0", "HC1", "HC2", "HC3")
  ct <- coeftest(fit, vcov. = vcovHC(fit, type = "HC3"))
  c(out, list(HC3p = un(ct[, 4]), HC3stat = un(ct[, 3])))
}
add <- function(id, model, data, newdata, fit, est_disp, decreasing = FALSE, anova = list(), robust = TRUE) {
  cases[[length(cases) + 1]] <<- list(id = id, model = model, data = data, newdata = newdata,
    coefficients = un(coef(fit)),
    predict = pred_part(fit, as.data.frame(newdata), est_disp, decreasing), anova = anova,
    robust = if (robust) rob_part(fit) else NULL)
}

# 1. binary logit, y ~ A * B + x (n = 160)
set.seed(301); n <- 160
d <- data.frame(A = lev(n, 3, "a"), B = lev(n, 2, "b"), x = round(rnorm(n), 3))
eta <- -0.3 + 0.6 * (d$A == "a2") - 0.5 * (d$A == "a3") + 0.4 * (d$B == "b2") + 0.7 * (d$A == "a2") * (d$B == "b2") + 0.8 * d$x
d$y <- rbinom(n, 1, plogis(eta))
nd <- list(A = c("a1", "a2", "a3", "a1", "a3", "a2"), B = c("b1", "b2", "b1", "b2", "b2", "b1"), x = c(0, 1.5, -2, 0.3, 2.5, -0.7))
m <- list(response = "y", terms = c("A", "B", "x", "A:B"), family = "binomial")
f <- fp(glm(y ~ A * B + x, binomial, d, control = ctl))
op <- options(contrasts = c("contr.sum", "contr.poly")); f3 <- fp(glm(y ~ A * B + x, binomial, d, control = ctl)); options(op)
add("logit.AxB", m, d, nd, f, FALSE, anova = list(an_part(f, 2, "LR"), an_part(f, 2, "Wald"), an_part(f3, 3, "LR"), an_part(f3, 3, "Wald")))
cases[[length(cases)]]$anovaSum <- TRUE   # type 3 parts were fitted with sum contrasts

# 2. binary probit, y ~ A + x (predict only)
set.seed(302); n <- 120
d <- data.frame(A = lev(n, 3, "a"), x = round(rnorm(n), 3)); d$y <- rbinom(n, 1, pnorm(0.2 + 0.5 * (d$A == "a2") + 0.7 * d$x))
f <- fp(glm(y ~ A + x, binomial("probit"), d, control = ctl))
add("probit.A", list(response = "y", terms = c("A", "x"), family = "binomial", link = "probit"), d,
    list(A = c("a1", "a2", "a3"), x = c(-1, 0.5, 2)), f, FALSE, robust = FALSE)

# 3. Poisson with an offset, y ~ A * x + offset(log t) (type 3: covariate in an interaction)
set.seed(303); n <- 150
d <- data.frame(A = lev(n, 3, "a"), x = round(runif(n, -1, 1), 3), t = round(runif(n, 1, 5), 2))
d$lt <- log(d$t); d$y <- rpois(n, d$t * exp(0.4 + 0.3 * (d$A == "a2") - 0.2 * (d$A == "a3") + 0.5 * d$x + 0.4 * (d$A == "a3") * d$x))
m <- list(response = "y", terms = c("A", "x", "A:x"), family = "poisson", offset = "lt")
f <- fp(glm(y ~ A * x + offset(lt), poisson, d, control = ctl))
op <- options(contrasts = c("contr.sum", "contr.poly")); f3 <- fp(glm(y ~ A * x + offset(lt), poisson, d, control = ctl)); options(op)
nd <- list(A = c("a1", "a2", "a3", "a3"), x = c(0, 0.5, -0.9, 0.9), lt = log(c(1, 2, 3.5, 4.2)))
add("poisson.Axx", m, d, nd, f, FALSE, anova = list(an_part(f, 2, "LR"), an_part(f, 2, "Wald"), an_part(f3, 3, "LR"), an_part(f3, 3, "Wald")))
cases[[length(cases)]]$anovaSum <- TRUE

# 4. quasi-Poisson, y ~ A + x (predict with the t interval; anova LR, F and Wald; robust)
set.seed(304); n <- 90
d <- data.frame(A = lev(n, 2, "a"), x = round(runif(n), 3)); d$y <- rnbinom(n, mu = exp(1 + 0.5 * (d$A == "a2") + d$x), size = 3)
f <- fp(glm(y ~ A + x, quasipoisson, d, control = ctl))
add("quasipoisson.A", list(response = "y", terms = c("A", "x"), family = "poisson", dispersion = "estimate"), d,
    list(A = c("a1", "a2"), x = c(0.1, 0.9)), f, TRUE, anova = list(an_part(f, 2, "LR"), an_part(f, 2, "F"), an_part(f, 2, "Wald")))

# 5. gamma log, y ~ A * B + x with prior weights
set.seed(305); n <- 140
d <- data.frame(A = lev(n, 3, "a"), B = lev(n, 2, "b"), x = round(rnorm(n), 3), w = sample(1:3, n, TRUE))
mu <- exp(1 + 0.3 * (d$A == "a2") + 0.2 * (d$B == "b2") - 0.4 * (d$A == "a3") * (d$B == "b2") + 0.3 * d$x)
d$y <- rgamma(n, shape = 2 * d$w, rate = 2 * d$w / mu)
m <- list(response = "y", terms = c("A", "B", "x", "A:B"), family = "gamma", link = "log", weights = "w")
f <- fp(glm(y ~ A * B + x, Gamma("log"), d, weights = w, control = ctl))
op <- options(contrasts = c("contr.sum", "contr.poly")); f3 <- fp(glm(y ~ A * B + x, Gamma("log"), d, weights = w, control = ctl)); options(op)
nd <- list(A = c("a1", "a2", "a3", "a2"), B = c("b1", "b2", "b2", "b1"), x = c(0, 1, -1.5, 2))
add("gamma.AxB", m, d, nd, f, TRUE, anova = list(an_part(f, 2, "LR"), an_part(f, 2, "F"), an_part(f, 2, "Wald"),
    an_part(f3, 3, "LR"), an_part(f3, 3, "F"), an_part(f3, 3, "Wald")))
cases[[length(cases)]]$anovaSum <- TRUE

# 6. inverse Gaussian 1/mu^2, y ~ x (predict only: the decreasing link)
set.seed(306); n <- 80
d <- data.frame(x = round(runif(n), 3)); mu <- 1 / sqrt(0.5 + 0.8 * d$x); d$y <- statmod_free <- NA
# inverse Gaussian draws by the Michael, Schucany and Haas transformation, written here (lambda = 4)
v <- rnorm(n)^2; lam <- 4; xx <- mu + mu^2 * v / (2 * lam) - mu / (2 * lam) * sqrt(4 * mu * lam * v + mu^2 * v^2)
d$y <- ifelse(runif(n) <= mu / (mu + xx), xx, mu^2 / xx); d$statmod_free <- NULL
f <- fp(glm(y ~ x, inverse.gaussian("1/mu^2"), d, control = ctl))
add("invgauss.x", list(response = "y", terms = c("x"), family = "inverseGaussian"), d, list(x = c(0, 0.5, 1)), f, TRUE, decreasing = TRUE, robust = FALSE)

# 7. negative binomial (theta estimated), y ~ A + B + x
set.seed(307); n <- 200
d <- data.frame(A = lev(n, 3, "a"), B = lev(n, 2, "b"), x = round(rnorm(n), 3))
d$y <- rnbinom(n, mu = exp(0.8 + 0.4 * (d$A == "a2") - 0.3 * (d$A == "a3") + 0.2 * (d$B == "b2") + 0.5 * d$x), size = 2.5)
f <- glm.nb(y ~ A + B + x, d, control = ctl)
op <- options(contrasts = c("contr.sum", "contr.poly")); f3 <- glm.nb(y ~ A + B + x, d, control = ctl); options(op)
add("negbin.ABx", list(response = "y", terms = c("A", "B", "x"), family = "negativeBinomial"), d,
    list(A = c("a1", "a2", "a3"), B = c("b2", "b1", "b2"), x = c(0, 1, -1)), f, FALSE,
    anova = list(an_part(f, 2, "LR"), an_part(f, 2, "Wald"), an_part(f3, 3, "LR"), an_part(f3, 3, "Wald")))
cases[[length(cases)]]$theta <- f$theta

out <- list(made = "R 4.3.3; MASS, car, sandwich, lmtest", versions = list(R = R.version.string,
  MASS = as.character(packageVersion("MASS")), car = as.character(packageVersion("car")),
  sandwich = as.character(packageVersion("sandwich")), lmtest = as.character(packageVersion("lmtest"))), cases = cases)
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, null = "null", dataframe = "columns"), file.path(here, "refs-r-extra.json"))
cat("cases:", length(cases), "\n")
