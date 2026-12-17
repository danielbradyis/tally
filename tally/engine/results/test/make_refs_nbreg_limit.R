# Reference values for nbreg where a theta has no finite maximum (the Poisson limit) or its search stalls.
# R 4.3.3, MASS 7.3-60.0.1. Run in this folder: Rscript make_refs_nbreg_limit.R  (writes refs-nbreg-limit.json)
# The data are invented. MASS::glm.nb stops with a warning and a large arbitrary theta when theta runs to
# infinity, so the reference is the definition itself: for each model the negative binomial log-likelihood is
# maximised over theta (stats::optimize on log theta, glm with MASS::negative.binomial(theta) for the means) and
# set against the Poisson log-likelihood, its limit; the larger is the model's maximum. Where glm.nb converges
# without a warning at a theta below 1e6, its log-likelihood is checked against this maximum (the run stops otherwise).
# A theta above 1e8 counts as the limit, as in the engine. MASS is GPL: run as a reference only, no code copied.
suppressMessages({ library(MASS); library(jsonlite) })
ctl <- glm.control(epsilon = 1e-13, maxit = 500)
nbll <- function(y, mu, th) sum(dnbinom(y, size = th, mu = mu, log = TRUE))
llmax <- function(form, d) {
  f <- function(lt) { th <- exp(lt); g <- suppressWarnings(glm(form, family = negative.binomial(th), data = d, control = ctl)); nbll(d$y, fitted(g), th) }
  grid <- seq(log(1e-3), log(1e9), length.out = 61); v <- sapply(grid, f); k <- which.max(v)
  o <- optimize(f, c(grid[max(1, k - 1)], grid[min(61, k + 1)]), maximum = TRUE, tol = 1e-12)
  # optimize cannot place a flat maximum better than about 1e-6 in theta: where the maximum is interior, theta is
  # refined as the root of the theta score (the means refitted at each theta), which is its exact condition.
  if (exp(o$maximum) < 1e8) {
    sc <- function(th) { mu <- fitted(suppressWarnings(glm(form, family = negative.binomial(th), data = d, control = ctl)))
      sum(digamma(d$y + th) - digamma(th) - log1p(mu / th) + (mu - d$y) / (mu + th)) }
    th0 <- exp(o$maximum); lo <- th0 / 1.2; hi <- th0 * 1.2
    if (sc(lo) > 0 && sc(hi) < 0) { th1 <- uniroot(sc, c(lo, hi), tol = 1e-13 * th0)$root; o <- list(maximum = log(th1), objective = max(o$objective, f(log(th1)))) }
  }
  p <- glm(form, family = poisson, data = d, control = ctl); lp <- as.numeric(logLik(p))
  w <- FALSE; g <- tryCatch(withCallingHandlers(glm.nb(form, data = d, control = glm.control(epsilon = 1e-12, maxit = 200)), warning = function(e) { w <<- TRUE; invokeRestart("muffleWarning") }), error = function(e) NULL)
  clean <- !is.null(g) && !w
  # glm.nb's own log-likelihood loses digits at a huge theta (lgamma differences), so it is compared below 1e6 only;
  # it stops at a looser tolerance than this search, so it may be lower, never higher.
  if (clean && g$theta < 1e6) { dl <- as.numeric(logLik(g)) - max(o$objective, lp); stopifnot(dl < 1e-7, dl > -1e-4) }
  if (o$objective > lp + 1e-9 && exp(o$maximum) < 1e8) list(ll = o$objective, theta = exp(o$maximum), limit = FALSE, glmnbClean = clean,
      coef = coef(suppressWarnings(glm(form, family = negative.binomial(exp(o$maximum)), data = d, control = ctl))))
  else list(ll = max(lp, o$objective), theta = NULL, limit = TRUE, glmnbClean = clean, coef = coef(p))
}
one <- function(y, ex, side, cov = NULL) {
  K <- max(side) + 1
  d <- data.frame(y = y, lex = log(ex)); for (k in 1:(K - 1)) d[[paste0("s", k)]] <- as.numeric(side == k)
  rhs <- paste0("s", 1:(K - 1)); if (!is.null(cov)) { d$c1 <- cov; base <- "c1" } else base <- "1"
  fm <- function(terms, off = "offset(lex)") as.formula(paste("y ~", paste(c(base, terms, off), collapse = " + ")))
  big <- llmax(fm(rhs), d); small <- llmax(fm(character(0)), d)
  lr <- 2 * (big$ll - small$ll); crit <- qnorm(0.975)
  ratios <- lapply(1:(K - 1), function(k) {
    est <- unname(big$coef[paste0("s", k)])
    root <- function(b) { d$o2 <- d$lex + b * d[[paste0("s", k)]]; g <- llmax(fm(setdiff(rhs, paste0("s", k)), "offset(o2)"), d); sign(b - est) * sqrt(max(0, 2 * (big$ll - g$ll))) }
    lim <- function(sgn) { w <- 0.5; while (sgn * root(est + sgn * w) < crit) w <- w * 2
      uniroot(function(b) sgn * root(b) - crit, sort(c(est, est + sgn * w)), tol = 1e-11)$root }
    r0 <- root(0)
    list(estimate = exp(est), ci = c(exp(lim(-1)), exp(lim(1))), lr = r0^2, p = pchisq(r0^2, 1, lower.tail = FALSE))
  })
  list(y = y, exposure = ex, side = side, cov = cov, fullLimit = big$limit, fullTheta = big$theta, smallLimit = small$limit, smallTheta = small$theta,
       fullGlmnbClean = big$glmnbClean, smallGlmnbClean = small$glmnbClean, logLikFull = big$ll, logLikSmall = small$ll,
       lr = lr, df = K - 1, p = pchisq(lr, K - 1, lower.tail = FALSE), ratios = ratios)
}
s2 <- rep(0:1, each = 4)
out <- list(
  # full model at the Poisson limit, the smaller model negative binomial with a finite theta
  lim2 = one(c(4, 5, 4, 5, 16, 18, 17, 19), c(1, 1.2, 0.9, 1.1, 0.8, 1, 0.9, 0.85), s2),
  # the same with three sides and a covariate
  lim3cov = one(c(3, 4, 3, 4, 7, 8, 7, 9, 14, 15, 13, 16), c(1, 1.3, 0.9, 1.2, 1, 1.1, 0.9, 1.2, 1, 1.1, 0.9, 1.2), rep(0:2, each = 4), c(0.2, 0.9, 0.1, 0.8, 0.3, 0.7, 0.2, 0.9, 0.4, 0.8, 0.1, 0.9)),
  # both models at the Poisson limit
  bothlim = one(c(5, 6, 5, 6, 6, 5, 6, 7), c(1, 1.2, 1, 1.2, 1.1, 0.9, 1.1, 1.3), s2),
  # full model negative binomial, the smaller model at the Poisson limit
  smalllim = one(c(7, 2, 3, 7, 2, 6, 5, 4, 1, 5, 7, 2), c(2.91, 2.09, 0.89, 1.22, 1.14, 0.97, 2.81, 1.74, 0.61, 1.81, 1.98, 1.06), rep(0:1, each = 6)),
  # the alternating search for theta stalls at some profile points (very large finite theta)
  stalled = one(c(9, 3, 8, 3, 6, 8, 4, 5), c(2.618, 1.034, 1.271, 0.744, 1.351, 2.765, 1.908, 1.343), s2)
)
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, null = "null", pretty = TRUE), "refs-nbreg-limit.json")
for (n in names(out)) cat(n, "fullLimit", out[[n]]$fullLimit, "smallLimit", out[[n]]$smallLimit, "lr", out[[n]]$lr, "p", out[[n]]$p, "clean", out[[n]]$fullGlmnbClean, out[[n]]$smallGlmnbClean, "\n")
