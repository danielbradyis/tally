# Reference values for the small-sample route of nbreg (NOTES.md, "nbreg: size at small samples, step 2"):
# every likelihood-ratio statistic divided by scale = max(1, Pearson chi-squared of the full fit / reference df) and
# referred to F on the reference df (the residual df, less 1 when the full model has a finite theta). R 4.3.3, MASS 7.3-60.0.1. Run in this folder: Rscript make_refs_nbreg_size.R
# (writes refs-nbreg-size.json). Written out from the definition: each model's negative binomial log-likelihood is
# maximised over theta (as make_refs_nbreg_limit.R, whose llmax is repeated here), Poisson being the limit; the
# Pearson chi-squared uses the variance mu + mu^2 / theta at the full model's theta (mu at the Poisson limit); the
# profile limits are the roots of sign * sqrt(LR(b) / scale) = qt(0.975, reference df), theta re-estimated at each b.
# The cases are the five of refs-nbreg-limit.json, nb2 and nb3 of refs-groups.json (a covariate), and four more
# invented ones. MASS is GPL: run as a reference only, no code copied.
suppressMessages({ library(MASS); library(jsonlite) })
ctl <- glm.control(epsilon = 1e-13, maxit = 500)
nbll <- function(y, mu, th) sum(dnbinom(y, size = th, mu = mu, log = TRUE))
llmax <- function(form, d) {
  f <- function(lt) { th <- exp(lt); g <- suppressWarnings(glm(form, family = negative.binomial(th), data = d, control = ctl)); nbll(d$y, fitted(g), th) }
  grid <- seq(log(1e-3), log(1e9), length.out = 61); v <- sapply(grid, f); k <- which.max(v)
  o <- optimize(f, c(grid[max(1, k - 1)], grid[min(61, k + 1)]), maximum = TRUE, tol = 1e-12)
  if (exp(o$maximum) < 1e8) {
    sc <- function(th) { mu <- fitted(suppressWarnings(glm(form, family = negative.binomial(th), data = d, control = ctl)))
      sum(digamma(d$y + th) - digamma(th) - log1p(mu / th) + (mu - d$y) / (mu + th)) }
    th0 <- exp(o$maximum); lo <- th0 / 1.2; hi <- th0 * 1.2
    if (sc(lo) > 0 && sc(hi) < 0) { th1 <- uniroot(sc, c(lo, hi), tol = 1e-13 * th0)$root; o <- list(maximum = log(th1), objective = max(o$objective, f(log(th1)))) }
  }
  p <- glm(form, family = poisson, data = d, control = ctl); lp <- as.numeric(logLik(p))
  if (o$objective > lp + 1e-9 && exp(o$maximum) < 1e8) { th <- exp(o$maximum); g <- suppressWarnings(glm(form, family = negative.binomial(th), data = d, control = ctl))
    list(ll = o$objective, theta = th, limit = FALSE, coef = coef(g), mu = fitted(g), dfres = g$df.residual, se = sqrt(diag(summary(g, dispersion = 1)$cov.scaled))) }
  else list(ll = max(lp, o$objective), theta = NULL, limit = TRUE, coef = coef(p), mu = fitted(p), dfres = p$df.residual, se = sqrt(diag(vcov(p))))
}
one <- function(y, ex, side, cov = NULL) {
  K <- max(side) + 1
  d <- data.frame(y = y, lex = log(ex)); for (k in 1:(K - 1)) d[[paste0("s", k)]] <- as.numeric(side == k)
  rhs <- paste0("s", 1:(K - 1)); if (!is.null(cov)) { d$c1 <- cov; base <- "c1" } else base <- "1"
  fm <- function(terms, off = "offset(lex)") as.formula(paste("y ~", paste(c(base, terms, off), collapse = " + ")))
  big <- llmax(fm(rhs), d); small <- llmax(fm(character(0)), d)
  lr <- 2 * (big$ll - small$ll); df <- K - 1
  dfr <- big$dfres - (if (big$limit) 0 else 1)   # reference df: theta counts as a fitted parameter when it is finite
  v <- if (big$limit) big$mu else big$mu + big$mu^2 / big$theta
  x2 <- sum((y - big$mu)^2 / v); pearson <- x2 / big$dfres; scale <- max(1, x2 / dfr); crit <- qt(0.975, dfr)
  ratios <- lapply(1:(K - 1), function(k) {
    nm <- paste0("s", k); est <- unname(big$coef[nm]); se <- unname(big$se[nm])
    root <- function(b) { d$o2 <- d$lex + b * d[[nm]]; g <- llmax(fm(setdiff(rhs, nm), "offset(o2)"), d); sign(b - est) * sqrt(max(0, 2 * (big$ll - g$ll)) / scale) }
    lim <- function(sgn) { w <- 0.5; while (sgn * root(est + sgn * w) < crit) w <- w * 2
      uniroot(function(b) sgn * root(b) - crit, sort(c(est, est + sgn * w)), tol = 1e-11)$root }
    r0 <- root(0)
    list(estimate = exp(est), ci = c(exp(lim(-1)), exp(lim(1))), f = r0^2, p = pf(r0^2, 1, dfr, lower.tail = FALSE),
         waldCi = c(exp(est - crit * sqrt(scale) * se), exp(est + crit * sqrt(scale) * se)))
  })
  list(y = y, exposure = ex, side = side, cov = cov, fullLimit = big$limit, fullTheta = big$theta, lr = lr, df = df, dfResidual = big$dfres, referenceDf = dfr,
       pearsonRatio = pearson, scale = scale, f = lr / df / scale, p = pf(lr / df / scale, df, dfr, lower.tail = FALSE), pChi2 = pchisq(lr, df, lower.tail = FALSE), ratios = ratios)
}
s2 <- rep(0:1, each = 4)
G <- fromJSON("refs-groups.json")
out <- list(
  lim2 = one(c(4, 5, 4, 5, 16, 18, 17, 19), c(1, 1.2, 0.9, 1.1, 0.8, 1, 0.9, 0.85), s2),
  lim3cov = one(c(3, 4, 3, 4, 7, 8, 7, 9, 14, 15, 13, 16), c(1, 1.3, 0.9, 1.2, 1, 1.1, 0.9, 1.2, 1, 1.1, 0.9, 1.2), rep(0:2, each = 4), c(0.2, 0.9, 0.1, 0.8, 0.3, 0.7, 0.2, 0.9, 0.4, 0.8, 0.1, 0.9)),
  bothlim = one(c(5, 6, 5, 6, 6, 5, 6, 7), c(1, 1.2, 1, 1.2, 1.1, 0.9, 1.1, 1.3), s2),
  smalllim = one(c(7, 2, 3, 7, 2, 6, 5, 4, 1, 5, 7, 2), c(2.91, 2.09, 0.89, 1.22, 1.14, 0.97, 2.81, 1.74, 0.61, 1.81, 1.98, 1.06), rep(0:1, each = 6)),
  stalled = one(c(9, 3, 8, 3, 6, 8, 4, 5), c(2.618, 1.034, 1.271, 0.744, 1.351, 2.765, 1.908, 1.343), s2),
  nb2 = one(G$nb2$y, G$nb2$exposure, G$nb2$side, G$nb2$cover),
  nb3 = one(G$nb3$y, G$nb3$exposure, G$nb3$side, G$nb3$cover),
  # the alternating search for theta stalls at some profile points on this route (the bounded search on log theta runs)
  stalled2 = one(c(3, 5, 3, 3, 1, 3, 2, 4), c(1.069, 2.402, 0.652, 1.229, 0.739, 1.902, 2.279, 1.711), s2),
  # three a side, strongly overdispersed: the scale is above 1
  three = one(c(2, 31, 7, 44, 9, 120), c(1, 1.5, 0.8, 1.2, 0.9, 1.4), rep(0:1, each = 3)),
  # unequal sides, three sides
  unequal3 = one(c(0, 5, 2, 14, 1, 9, 30, 3, 22, 6, 41, 11, 2, 60, 18, 7, 95, 4, 33), c(1, 2, 1.5, 2.5, 0.7, 1.1, 2.2, 0.6, 1.9, 1.3, 2.4, 1, 0.5, 2.8, 1.6, 0.9, 3, 0.8, 2.1), c(rep(0, 4), rep(1, 6), rep(2, 9))),
  # a scale well above 1 with a moderate sample
  heavy = one(c(1, 0, 3, 250, 2, 1, 0, 4, 6, 2, 9, 3, 14, 5, 7, 310), rep(1, 16), rep(0:1, each = 8))
)
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, null = "null", pretty = TRUE), "refs-nbreg-size.json")
for (n in names(out)) cat(n, "limit", out[[n]]$fullLimit, "lr", out[[n]]$lr, "scale", out[[n]]$scale, "F", out[[n]]$f, "p", out[[n]]$p, "pChi2", out[[n]]$pChi2, "\n")
