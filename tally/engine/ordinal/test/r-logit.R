# R reference for the ordinal-8 predictions (ordinal.mjs predict: limits on the logit scale mapped back, at given rows,
# averaged over the data, at the means row), owed since ordinal-8 (that session had no R; make-logit-refs.py was the check).
# Run from tally/engine/ordinal:  Rscript test/r-logit.R   (writes test/r-logit.json)
# R 4.3.3; ordinal::clm (logit, probit; its analytic vcov), nnet::multinom (Hessian = TRUE; vcov), numDeriv, jsonlite.
# Data: cases A and B of r-margins.json; rows: its `at` rows plus three far rows per case (as make-logit-refs.py);
# means row: mean of each number, first level of each factor. Each probability p(b) is written here from the link;
# the logit-scale SE is the delta method with numDeriv's Richardson Jacobian of qlogis(p(b)) and the package vcov,
# then Wald on that scale mapped back with plogis. Package check: predict.clm(se.fit = TRUE) probability SEs at rows.
suppressMessages({ library(ordinal); library(nnet); library(numDeriv); library(jsonlite) })
R0 <- fromJSON("test/r-margins.json", simplifyVector = TRUE)
EDGE <- list(A = data.frame(x = c(3, -3, 4), g = c("b", "c", "a")), B = data.frame(x = c(7.5, 0, 8), z = c(2.5, -2.5, 3)))
form <- list(A = y ~ x * g, B = y ~ x + I(x^2) + z)
cases <- list()
for (k in seq_along(R0$cases$id)) {
  id <- R0$cases$id[k]; d <- as.data.frame(R0$cases$data[[k]]); at <- rbind(as.data.frame(R0$cases$at[[k]]), EDGE[[id]])
  num <- if (id == "A") "x" else c("x", "z")
  mn <- as.data.frame(lapply(setNames(num, num), function(v) mean(d[[v]])))
  if (id == "A") { lev <- sort(unique(d$g)); mn$g <- lev[1]; d$g <- factor(d$g, lev); at$g <- factor(at$g, lev); mn$g <- factor(mn$g, lev) }
  fo <- form[[id]]; mmx <- function(nd) model.matrix(delete.response(terms(fo)), nd)
  X <- mmx(d); Xa <- mmx(at); Xm <- mmx(mn); J <- max(d$y)
  lim <- function(fun, b, V, level) {
    zc <- qnorm(1 - (1 - level) / 2); e <- fun(b); G <- jacobian(fun, b); se <- sqrt(pmax(0, diag(G %*% V %*% t(G))))
    lg <- function(bb) qlogis(fun(bb)); L <- lg(b); GL <- jacobian(lg, b); seL <- sqrt(diag(GL %*% V %*% t(GL)))
    list(estimate = e, se = se, lower = plogis(L - zc * seL), upper = plogis(L + zc * seL))
  }
  run <- function(probs, b, V) {
    out <- list()
    for (level in c(0.95, 0.999)) out[[sprintf("L%d", round(level * 1000))]] <- list(
      at = lim(function(bb) as.vector(t(probs(bb, Xa))), b, V, level),
      avg = lim(function(bb) colMeans(probs(bb, X)), b, V, level),
      means = lim(function(bb) as.vector(probs(bb, Xm)), b, V, level))
    out
  }
  cs <- list(id = id)
  for (link in c("logit", "probit")) {
    Fl <- if (link == "logit") plogis else pnorm
    dd <- d; dd$y <- factor(dd$y, ordered = TRUE)
    m <- clm(fo, data = dd, link = link, control = clm.control(gradTol = 1e-12, relTol = 1e-14, maxIter = 1000))
    b <- coef(m); V <- vcov(m); p <- ncol(X) - 1
    probs <- function(bb, Xn) { z <- outer(rep(1, nrow(Xn)), bb[1:(J - 1)]) - drop(Xn[, -1, drop = FALSE] %*% bb[J - 1 + 1:p]); cbind(Fl(z), 1) - cbind(0, Fl(z)) }
    pr <- predict(m, newdata = at, type = "prob", se.fit = TRUE)
    cs[[paste0("clm_", link)]] <- c(list(logLik = as.numeric(logLik(m)), maxGradient = max(abs(m$gradient)),
      predictClmAt = list(estimate = as.vector(t(pr$fit)), se = as.vector(t(pr$se.fit)))), run(probs, b, V))
  }
  dm <- d; dm$y <- factor(dm$y)
  m <- multinom(fo, dm, Hess = TRUE, trace = FALSE, reltol = 1e-15, abstol = 1e-300, maxit = 10000)
  qn <- ncol(X); b <- as.vector(t(coef(m))); V <- vcov(m)        # vcov order: category-major, as b
  probs <- function(bb, Xn) { B <- cbind(0, matrix(bb, qn)); E <- exp(Xn %*% B); E / rowSums(E) }
  cs$multinom <- c(list(logLik = as.numeric(logLik(m))), run(probs, b, V))
  cs$means <- lapply(mn, function(v) if (is.factor(v)) as.character(v) else v)
  cases[[k]] <- cs
}
writeLines(toJSON(list(source = paste(R.version.string, "; ordinal", packageVersion("ordinal"), "; nnet", packageVersion("nnet"), "; numDeriv", packageVersion("numDeriv")),
  cases = cases), auto_unbox = TRUE, digits = NA, pretty = FALSE), "test/r-logit.json")
