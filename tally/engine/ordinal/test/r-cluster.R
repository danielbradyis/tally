# Reference numbers for ord.multinomial with `cluster` (cluster-robust sandwich, G/(G-1) only).
# Run from tally/engine/ordinal:  Rscript test/r-cluster.R > test/r-cluster.json
# Needs R with nnet, sandwich, jsonlite (CRAN; run here as reference tools only, no code copied).
# Synthetic data from fixed seeds: holders (clusters) nested in groups, a holder effect on the
# log odds, unequal holder sizes. nnet::multinom fits; sandwich::vcovCL(type = 'HC0', cadjust = TRUE)
# gives the clustered covariance. sandwich has no estfun or bread method for multinom, so the two
# are given here from the textbook formulas (score: (1[y = k] - p_k) x per row; bread: n times the
# inverse of the information, here the analytic Hessian at the multinom estimate).
suppressMessages({ library(nnet); library(sandwich); library(jsonlite) })

estfun.multinom <- function(x, ...) {
  X <- model.matrix(x); P <- fitted(x)
  yy <- model.response(model.frame(x)); Y <- outer(as.integer(yy), seq_len(ncol(P)), "==") * 1
  w <- rep(1, nrow(X))   # the cases carry no weights
  do.call(cbind, lapply(2:ncol(P), function(k) w * (Y[, k] - P[, k]) * X))
}
info <- function(x) {
  X <- model.matrix(x); P <- fitted(x); K <- ncol(P) - 1; q <- ncol(X)
  w <- rep(1, nrow(X))   # the cases carry no weights
  H <- matrix(0, K * q, K * q)
  for (a in 1:K) for (b in 1:K) {
    v <- w * P[, a + 1] * ((a == b) - P[, b + 1])
    H[(a - 1) * q + 1:q, (b - 1) * q + 1:q] <- crossprod(X, v * X)
  }
  H
}
bread.multinom <- function(x, ...) nrow(model.matrix(x)) * solve(info(x))

# Groups g (labels), holders nested, holder effect u ~ N(0, sd), category probabilities by group.
make <- function(seed, groups, holdersPer, sizes, beta, sd, x = FALSE) {
  set.seed(seed)
  rows <- list(); h <- 0
  for (gi in seq_along(groups)) for (j in seq_len(holdersPer[gi])) {
    h <- h + 1; m <- sample(sizes, 1); u <- rnorm(ncol(beta), 0, sd)
    for (r in seq_len(m)) {
      xv <- if (x) round(rnorm(1, 50, 10), 2) else 0
      eta <- c(0, beta[gi, ] + u + if (x) 0.03 * (xv - 50) else 0)
      p <- exp(eta) / sum(exp(eta))
      rows[[length(rows) + 1]] <- data.frame(y = sample(c("a", "b", "c", "d")[seq_along(p)], 1, prob = p), g = groups[gi], holder = paste0("h", h), x = xv)
    }
  }
  do.call(rbind, rows)
}

fitCase <- function(id, d, formula, testTerms, note) {
  d$y <- factor(d$y); d$g <- factor(d$g)
  assign(".cd", d, envir = globalenv())   # model.matrix(f) re-reads the data from the call
  f <- eval(bquote(multinom(.(formula), data = .cd, trace = FALSE, maxit = 5000, reltol = 1e-16, abstol = 1e-300)))
  # multinom stops at its reltol; polish by Newton on the analytic information, writing the
  # coefficients back into the fit (wts is J rows of (0, coefficients), the reference row zero).
  X <- model.matrix(f)
  for (it in 1:30) {
    step <- solve(info(f), colSums(estfun.multinom(f)))
    cf <- coef(f) + matrix(step, nrow = nrow(coef(f)), byrow = TRUE)
    f$wts <- as.vector(t(rbind(0, cbind(0, cf))))
    E <- exp(cbind(0, X %*% t(cf))); f$fitted.values[] <- E / rowSums(E)
    if (max(abs(step)) < 1e-13 * (1 + max(abs(cf)))) break
  }
  stopifnot(max(abs(coef(f) - cf)) == 0)
  grad <- max(abs(colSums(estfun.multinom(f))))
  ll <- sum(log(f$fitted.values[cbind(seq_len(nrow(X)), as.integer(d$y))]))
  V <- vcovCL(f, cluster = d$holder, type = "HC0", cadjust = TRUE)
  G <- length(unique(d$holder)); cf <- coef(f); K <- nrow(cf); q <- ncol(cf)
  b <- as.vector(t(cf))               # vcovCL order: outcome blocks, columns within
  se <- sqrt(diag(V))
  tests <- lapply(testTerms, function(tt) {
    idx <- unlist(lapply(1:K, function(k) (k - 1) * q + which(grepl(tt, colnames(cf), fixed = TRUE))))
    Vs <- V[idx, idx, drop = FALSE]; ev <- eigen(Vs, symmetric = TRUE, only.values = TRUE)$values
    rk <- sum(ev > 1e-9 * max(ev))
    if (length(idx) > G - 1 || rk < length(idx)) return(list(term = tt, ok = FALSE, rank = rk, q = length(idx)))
    F <- drop(t(b[idx]) %*% solve(Vs, b[idx])) / length(idx)
    list(term = tt, ok = TRUE, F = F, df1 = length(idx), df2 = G - 1, p = pf(F, length(idx), G - 1, lower.tail = FALSE))
  })
  list(id = id, note = note, data = list(y = as.character(d$y), g = as.character(d$g), holder = d$holder, x = d$x),
    levels = levels(d$y), groups = levels(d$g), names = colnames(cf), outcomes = rownames(cf),
    coef = unname(cf), seModel = unname(matrix(sqrt(diag(solve(info(f)))), K, q, byrow = TRUE)),
    seCluster = unname(matrix(se, K, q, byrow = TRUE)), vcovCL = unname(V), G = G, logLik = ll, newtonSteps = it,
    gradMax = grad, tests = tests)
}

beta3 <- rbind(c(0.2, -0.3), c(0.9, 0.1), c(-0.4, 0.6))
A <- make(101, c("ctrl", "low", "high"), c(8, 8, 8), 3:9, beta3, 0.6)
beta2 <- rbind(c(0, 0.3, -0.2), c(0.7, 0.9, 0.4))
B <- make(202, c("ctrl", "trt"), c(7, 6), 2:12, beta2, 0.8)
C <- make(303, c("ctrl", "trt"), c(6, 7), 4:8, rbind(c(0.1, 0.2), c(0.6, -0.5)), 0.5, x = TRUE)
# A group with fewer holders (2) than categories (3): the group's own share of the clustered covariance
# is singular, but the contrast with a well-held control is not, so R (and the engine) give an F;
# the wrapper refuses it by rule (CHOOSER-GAPS pattern 5).
D <- make(404, c("ctrl", "trt"), c(5, 2), 6:10, rbind(c(0.1, 0.2), c(0.5, 0.4)), 0.4)
# Five holders over three groups (2, 2, 1) and three categories: the 4 group coefficients have a
# clustered block of rank 2, so both R and the engine refuse the test.
E <- make(505, c("ctrl", "high", "low"), c(2, 2, 1), 10:14, beta3, 0.3)
out <- list(
  r = paste(R.version$major, R.version$minor, sep = "."), nnet = as.character(packageVersion("nnet")), sandwich = as.character(packageVersion("sandwich")),
  cases = list(
    fitCase("three-groups", A, y ~ g, list("g"), "3 groups x 8 holders, 3 categories"),
    fitCase("two-groups-4cat", B, y ~ g, list("g"), "2 groups, 7 and 6 holders, 4 categories, sizes 2 to 12"),
    fitCase("group-and-x", C, y ~ g + x, list("g", "x"), "group and a number near 50, 13 holders"),
    fitCase("rank-short", D, y ~ g, list("g"), "trt has 2 holders and 3 categories: an F here, refused by the wrapper"),
    fitCase("singular-five", E, y ~ g, list("g"), "5 holders (2, 2, 1), 3 categories: clustered block singular")))
cat(toJSON(out, digits = NA, auto_unbox = TRUE, null = "null"))
