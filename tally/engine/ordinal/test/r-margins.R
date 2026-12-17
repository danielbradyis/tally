# Reference numbers for test/margins.test.mjs: predicted probabilities and marginal effects with
# delta-method SEs, proportional odds (logit, probit) and multinomial. Run from tally/engine/ordinal:
#   R_LIBS=/tmp/Rlib Rscript test/r-margins.R > test/r-margins.json
# R 4.3.3; MASS (polr), nnet (multinom), numDeriv, emmeans, marginaleffects, jsonlite. Synthetic data, fixed seed.
# Two routes. "hand": the model fitted by polr / multinom (tight tolerances), then everything
# written out here from the formulas: probabilities from the link, slopes from the model matrix
# differenced in x (central difference, exact for terms of degree 2 in x), covariance the inverse
# of numDeriv's Richardson Hessian of a log-likelihood written here, gradients by numDeriv's
# Richardson jacobian. "pkg": emmeans (predictions at given values) and marginaleffects (averages
# over the data), each with its own default covariance and differencing, checked more loosely.
suppressMessages({ library(MASS); library(nnet); library(numDeriv); library(jsonlite); library(emmeans); library(marginaleffects) })
set.seed(20261119)
nA <- 150; ax <- round(rnorm(nA), 3); ag <- sample(c("a", "b", "c"), nA, TRUE)
ay <- cut(0.8 * ax + c(a = 0, b = 0.6, c = -0.4)[ag] + c(a = 0, b = 0.5, c = -0.3)[ag] * ax + rlogis(nA), c(-Inf, -1, 0.2, 1.4, Inf), labels = FALSE)
nB <- 100; bx <- round(runif(nB, 0, 8), 2); bz <- round(rnorm(nB), 3)
by <- cut(0.9 * bx - 0.11 * bx^2 + 0.7 * bz + rlogis(nB), c(-Inf, 0.3, 1.6, Inf), labels = FALSE)
sets <- list(
  A = list(data = data.frame(y = ay, x = ax, g = ag), terms = c("x", "g", "x:g"), rform = y ~ x * g, num = "x", fac = "g",
           at = expand.grid(x = c(-1, 0.5, 2), g = c("a", "b", "c"), stringsAsFactors = FALSE)),
  B = list(data = data.frame(y = by, x = bx, z = bz), terms = c("x", "x:x", "z"), rform = y ~ x + I(x^2) + z, num = c("x", "z"), fac = character(0),
           at = data.frame(x = c(1, 4, 7), z = c(-0.5, 0, 0.8))))
mm <- function(form, d) model.matrix(delete.response(terms(form)), d)
dmm <- function(form, d, v) { h <- 0.5; up <- d; dn <- d; up[[v]] <- d[[v]] + h; dn[[v]] <- d[[v]] - h; (mm(form, up) - mm(form, dn)) / (2 * h) }
out <- list()
for (id in names(sets)) {
  s <- sets[[id]]; d <- s$data; at <- s$at
  if (length(s$fac)) { d[[s$fac]] <- factor(d[[s$fac]]); at[[s$fac]] <- factor(at[[s$fac]], levels = levels(d[[s$fac]])) }
  X <- mm(s$rform, d)[, -1, drop = FALSE]; y <- d$y; J <- max(y); p <- ncol(X)
  case <- list(id = id, terms = s$terms, data = s$data, at = s$at)
  for (link in c("logit", "probit")) {
    Fl <- if (link == "logit") plogis else pnorm
    dd <- d; dd$y <- factor(dd$y, ordered = TRUE)
    m <- polr(s$rform, dd, method = if (link == "logit") "logistic" else "probit", Hess = TRUE, control = list(reltol = 1e-15, maxit = 10000))
    par <- c(m$zeta, coef(m))
    probs <- function(par, Xn) { z <- outer(rep(1, nrow(Xn)), par[1:(J - 1)]) - drop(Xn %*% par[J - 1 + 1:p]); cbind(Fl(z), 1) - cbind(0, Fl(z)) }
    nll <- function(par) { P <- probs(par, X); -sum(log(P[cbind(seq_along(y), y)])) }
    V <- solve(hessian(nll, par))
    dens <- function(par, Xn) { z <- outer(rep(1, nrow(Xn)), par[1:(J - 1)]) - drop(Xn %*% par[J - 1 + 1:p]); f <- if (link == "logit") dlogis(z) else dnorm(z); cbind(f, 0) - cbind(0, f) }
    slope <- function(par, Xn, D) -dens(par, Xn) * drop(D %*% par[J - 1 + 1:p])
    q <- function(fun) { e <- fun(par); G <- jacobian(fun, par); list(estimate = e, se = sqrt(pmax(0, diag(G %*% V %*% t(G))))) }
    Xa <- mm(s$rform, at)[, -1, drop = FALSE]
    hand <- list(logLik = -nll(par), predictAt = q(function(b) as.vector(t(probs(b, Xa)))), predictAvg = q(function(b) colMeans(probs(b, X))))
    for (v in s$num) {
      Da <- dmm(s$rform, at, v)[, -1, drop = FALSE]; Dd <- dmm(s$rform, d, v)[, -1, drop = FALSE]
      hand[[paste0("slopeAt_", v)]] <- q(function(b) as.vector(t(slope(b, Xa, Da))))
      hand[[paste0("slopeAvg_", v)]] <- q(function(b) colMeans(slope(b, X, Dd)))
    }
    for (v in s$fac) for (l in levels(d[[v]])[-1]) {
      d1 <- d; d0 <- d; d1[[v]] <- factor(l, levels(d[[v]])); d0[[v]] <- factor(levels(d[[v]])[1], levels(d[[v]]))
      X1 <- mm(s$rform, d1)[, -1, drop = FALSE]; X0 <- mm(s$rform, d0)[, -1, drop = FALSE]
      a1 <- at; a0 <- at; a1[[v]] <- d1[[v]][1:nrow(at)]; a0[[v]] <- d0[[v]][1:nrow(at)]
      A1 <- mm(s$rform, a1)[, -1, drop = FALSE]; A0 <- mm(s$rform, a0)[, -1, drop = FALSE]
      hand[[paste0("contrastAvg_", v, "_", l)]] <- q(function(b) colMeans(probs(b, X1) - probs(b, X0)))
      hand[[paste0("contrastAt_", v, "_", l)]] <- q(function(b) as.vector(t(probs(b, A1) - probs(b, A0))))
    }
    em <- summary(emmeans(m, as.formula(paste("~", paste(names(at), collapse = "+"), "| y")), at = lapply(as.list(at), function(u) sort(unique(u))), mode = "prob"))
    em <- em[order(match(paste(em$y), 1:J)), ]
    key <- do.call(paste, at); ekey <- do.call(paste, as.data.frame(lapply(em[names(at)], function(u) if (is.factor(u)) as.character(u) else u)))
    pkg <- list(emmeansAt = lapply(1:J, function(k) { e <- em[em$y == k, ]; e <- e[match(key, ekey[em$y == k]), ]; list(estimate = e$prob, se = e$SE) }))
    ap <- avg_predictions(m, type = "probs"); ap <- ap[order(as.numeric(as.character(ap$group))), ]
    pkg$avgPredictions <- list(estimate = ap$estimate, se = ap$std.error)
    for (v in c(s$num, s$fac)) {
      sl <- avg_slopes(m, variables = v, type = "probs"); sl <- as.data.frame(sl)
      pkg[[paste0("avgSlopes_", v)]] <- lapply(split(sl, sl$contrast), function(e) { e <- e[order(as.numeric(as.character(e$group))), ]; list(contrast = e$contrast[1], estimate = e$estimate, se = e$std.error) })
    }
    case[[paste0("polr_", link)]] <- list(hand = hand, pkg = pkg)
  }
  # multinomial, reference = first category
  dm <- d; dm$y <- factor(dm$y)
  m <- multinom(s$rform, dm, Hess = TRUE, trace = FALSE, reltol = 1e-15, abstol = 1e-300, maxit = 10000)
  Xf <- cbind(1, X); qn <- ncol(Xf); par <- as.vector(t(coef(m)))
  probs <- function(par, Xn) { B <- cbind(0, matrix(par, qn)); E <- exp(Xn %*% B); E / rowSums(E) }
  nll <- function(par) { P <- probs(par, Xf); -sum(log(P[cbind(seq_along(y), y)])) }
  V <- solve(hessian(nll, par))
  slope <- function(par, Xn, D) { B <- cbind(0, matrix(par, qn)); P <- probs(par, Xn); A <- D %*% B; P * (A - rowSums(P * A)) }
  q <- function(fun) { e <- fun(par); G <- jacobian(fun, par); list(estimate = e, se = sqrt(pmax(0, diag(G %*% V %*% t(G))))) }
  Xa <- mm(s$rform, at)
  hand <- list(logLik = -nll(par), predictAt = q(function(b) as.vector(t(probs(b, Xa)))), predictAvg = q(function(b) colMeans(probs(b, Xf))))
  for (v in s$num) {
    Da <- dmm(s$rform, at, v); Dd <- dmm(s$rform, d, v)
    hand[[paste0("slopeAt_", v)]] <- q(function(b) as.vector(t(slope(b, Xa, Da))))
    hand[[paste0("slopeAvg_", v)]] <- q(function(b) colMeans(slope(b, Xf, Dd)))
  }
  for (v in s$fac) for (l in levels(d[[v]])[-1]) {
    d1 <- d; d0 <- d; d1[[v]] <- factor(l, levels(d[[v]])); d0[[v]] <- factor(levels(d[[v]])[1], levels(d[[v]]))
    a1 <- at; a0 <- at; a1[[v]] <- d1[[v]][1:nrow(at)]; a0[[v]] <- d0[[v]][1:nrow(at)]
    hand[[paste0("contrastAvg_", v, "_", l)]] <- q(function(b) colMeans(probs(b, mm(s$rform, d1)) - probs(b, mm(s$rform, d0))))
    hand[[paste0("contrastAt_", v, "_", l)]] <- q(function(b) as.vector(t(probs(b, mm(s$rform, a1)) - probs(b, mm(s$rform, a0)))))
  }
  ap <- avg_predictions(m, type = "probs"); ap <- ap[order(as.numeric(as.character(ap$group))), ]
  pkg <- list(avgPredictions = list(estimate = ap$estimate, se = ap$std.error))
  for (v in c(s$num, s$fac)) {
    sl <- as.data.frame(avg_slopes(m, variables = v, type = "probs"))
    pkg[[paste0("avgSlopes_", v)]] <- lapply(split(sl, sl$contrast), function(e) { e <- e[order(as.numeric(as.character(e$group))), ]; list(contrast = e$contrast[1], estimate = e$estimate, se = e$std.error) })
  }
  case$multinom <- list(hand = hand, pkg = pkg)
  out[[id]] <- case
}
src <- paste0(R.version.string, "; MASS ", packageVersion("MASS"), "; nnet ", packageVersion("nnet"), "; numDeriv ", packageVersion("numDeriv"),
  "; emmeans ", packageVersion("emmeans"), "; marginaleffects ", packageVersion("marginaleffects"))
cat(toJSON(list(source = src, cases = unname(out)), digits = NA, auto_unbox = TRUE), "\n")
