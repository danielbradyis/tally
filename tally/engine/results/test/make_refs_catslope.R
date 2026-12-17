# References for catslope (results/clusteredcat.mjs): how fast a category changes over time, between groups, repeated
# readings per subject, on the project's CR2 rule. Run from tally/engine/results/test: Rscript make_refs_catslope.R
# It writes refs-catslope.json. R 4.3.3, nnet 7.3-19, sandwich 3.1-0, clubSandwich 0.7.0, jsonlite. Synthetic data, fixed seeds.
# The method is make_refs_clusteredcat_between.R with the model y ~ g * t (t centred here: the group x time
# coefficients, their SEs and df do not depend on the centre), the tested columns being g:t:
# - coefficients: nnet::multinom(y ~ g * t), polished by Newton steps on the same likelihood.
# - seHc0, waldF: sandwich::vcovCL(type = "HC0", cadjust = TRUE) by subject; F on (q, G - 1).
# - seCr2, df, HTZ: clubSandwich on the whitened rows W_i^(1/2) (I x x_i'), response W_i^(-1/2) (y_i - p_i); lm without
#   intercept, vcovCR(type = "CR2") by subject, coef_test(test = "Satterthwaite"), Wald_test(test = "HTZ").
#   designDf: the same Satterthwaite df from lm(z ~ g * t) with any z (the df uses the columns only).
# - seModel: the model-based SE (inverse information); pR: the t P of each ratio by R's pt on the Satterthwaite df.
# - slope: the log relative risk ratio per unit of time within each group (time coefficient plus the group's g:t).
suppressMessages({ library(nnet); library(sandwich); library(clubSandwich); library(jsonlite) })
estfun.tallymn <- function(x, ...) x$ef
bread.tallymn <- function(x, ...) nrow(x$ef) * solve(x$A)
nobs.tallymn <- function(object, ...) nrow(object$ef)
gen <- function(seed, n, J, K, times, tau, drop = FALSE, inter = 0.6) {
  set.seed(seed); rows <- list(); s <- 0; span <- max(times) - min(times)
  for (a in seq_len(K)) for (i in seq_len(n[(a - 1) %% length(n) + 1])) {
    s <- s + 1; u <- c(0, rnorm(J - 1, 0, tau)); keep <- if (drop) sample(ceiling(length(times) / 2):length(times), 1) else length(times)
    for (t in times[seq_len(keep)]) {
      x <- (t - min(times)) / span
      eta <- u + c(0, seq_len(J - 1) * 0.2) + (a - 1) * c(0, rep(c(0.3, -0.2), length.out = J - 1)) + x * c(0, rep(c(0.5, -0.4), length.out = J - 1)) * (1 + inter * (a - 1))
      rows[[length(rows) + 1]] <- data.frame(y = paste0("k", sample(seq_len(J), 1, prob = exp(eta) / sum(exp(eta)))), g = LETTERS[a], t = t, id = paste0("s", s))
    }
  }
  do.call(rbind, rows)
}
one <- function(id, d) {
  d$y <- factor(d$y); d$g <- factor(d$g); d$tc <- d$t - mean(d$t)
  J <- nlevels(d$y); K <- nlevels(d$g); n <- nrow(d); G <- length(unique(d$id))
  fit <- multinom(y ~ g * tc, data = d, trace = FALSE, reltol = 1e-14, maxit = 5000, Hess = TRUE)
  X <- model.matrix(~ g * tc, d); m <- ncol(X); P <- (J - 1) * m; stopifnot(m == 2 * K)
  Y <- sapply(levels(d$y)[-1], function(l) as.numeric(d$y == l))
  B <- matrix(coef(fit), nrow = J - 1)
  probs <- function(B) { e <- cbind(1, exp(X %*% t(B))); (e / rowSums(e))[, -1, drop = FALSE] }
  for (it in 1:50) {
    p <- probs(B); s <- as.vector(t(X) %*% (Y - p)); A <- matrix(0, P, P)
    for (k in 1:(J - 1)) for (l in 1:(J - 1)) { w <- (if (k == l) p[, k] else 0) - p[, k] * p[, l]; A[(k - 1) * m + 1:m, (l - 1) * m + 1:m] <- t(X) %*% (X * w) }
    step <- solve(A, s); B <- B + t(matrix(step, m)); if (max(abs(step)) < 1e-13) break
  }
  nnetGap <- max(abs(B - matrix(coef(fit), nrow = J - 1)))
  p <- probs(B)
  obj <- structure(list(ef = do.call(cbind, lapply(1:(J - 1), function(k) X * (Y[, k] - p[, k]))), A = A), class = "tallymn")
  V0 <- vcovCL(obj, cluster = d$id, type = "HC0", cadjust = TRUE)
  ic <- (K + 2):(2 * K)
  idxC <- as.vector(sapply(1:(J - 1), function(k) (k - 1) * m + ic))
  bC <- as.vector(t(B))[idxC]; q <- length(idxC)
  Fw <- as.numeric(t(bC) %*% solve(V0[idxC, idxC], bC)) / q
  Xw <- matrix(0, n * (J - 1), P); rw <- numeric(n * (J - 1))
  for (i in 1:n) {
    W <- diag(p[i, ], J - 1) - tcrossprod(p[i, ]); e <- eigen(W, symmetric = TRUE)
    Wh <- e$vectors %*% diag(sqrt(e$values), J - 1) %*% t(e$vectors); Wi <- e$vectors %*% diag(1 / sqrt(e$values), J - 1) %*% t(e$vectors)
    r <- (i - 1) * (J - 1) + 1:(J - 1)
    Xw[r, ] <- Wh %*% kronecker(diag(J - 1), t(X[i, ])); rw[r] <- Wi %*% (Y[i, ] - p[i, ])
  }
  cl <- rep(d$id, each = J - 1); lw <- lm(rw ~ Xw - 1)
  Vc <- vcovCR(lw, cluster = cl, type = "CR2"); ct <- coef_test(lw, vcov = Vc, test = "Satterthwaite")
  wt <- tryCatch(Wald_test(lw, constraints = constrain_zero(idxC), vcov = Vc, test = "HTZ"), error = function(e) NULL)
  Q <- as.numeric(t(bC) %*% solve(as.matrix(Vc)[idxC, idxC], bC))
  htz <- if (is.null(wt)) NULL else { eta <- wt$df_denom + q - 1; Fh <- (eta - q + 1) / (eta * q) * Q; list(eta = eta, F = Fh, df1 = q, df2 = wt$df_denom, p = pf(Fh, q, wt$df_denom, lower.tail = FALSE)) }
  set.seed(1); ld <- lm(rnorm(n) ~ g * tc, data = d); dd <- coef_test(ld, vcov = vcovCR(ld, cluster = d$id, type = "CR2"), test = "Satterthwaite")$df_Satt[ic]
  tab <- function(v) matrix(v, nrow = J - 1, byrow = TRUE)[, ic, drop = FALSE]
  slope <- cbind(B[, K + 1], B[, K + 1] + B[, ic, drop = FALSE])
  list(id = id, data = list(y = as.character(d$y), g = as.character(d$g), t = d$t, id = d$id),
    G = G, groups = levels(d$g), levels = levels(d$y), nnetGap = nnetGap, lmCoefMax = max(abs(coef(lw))),
    coef = B[, ic, drop = FALSE], slope = slope, seHc0 = tab(sqrt(diag(V0))), waldF = list(F = Fw, df1 = q, df2 = G - 1, p = pf(Fw, q, G - 1, lower.tail = FALSE)),
    seModel = tab(sqrt(diag(solve(A)))), pR = tab(2 * pt(-abs(as.vector(t(B)) / sqrt(diag(as.matrix(Vc)))), ct$df_Satt)), seCr2 = tab(sqrt(diag(as.matrix(Vc)))), df = tab(ct$df_Satt), designDf = dd, htz = htz)
}
cases <- list(
  one("two-groups-3cat", gen(301, 9, 3, 2, 0:3, 0.8)),
  one("three-groups-3cat", gen(302, 8, 3, 3, c(0, 1, 2, 4, 6), 0.7)),
  one("two-groups-4cat-dropout", gen(303, c(12, 10), 4, 2, c(0, 0.5, 1.5, 3, 4.5, 6), 0.6, drop = TRUE)),
  one("three-groups-binary", gen(304, c(7, 6, 8), 2, 3, 1:4, 0.8)),
  one("two-groups-5-each", gen(305, 5, 3, 2, 0:5, 0.5)),
  one("two-groups-calendar-years", gen(316, 10, 3, 2, 2019:2023, 0.7)),
  one("three-groups-4cat-unequal", gen(307, c(18, 11, 9), 4, 3, c(0, 7, 14, 28), 0.5, drop = TRUE)))
writeLines(toJSON(list(made = "make_refs_catslope.R; R 4.3.3, nnet 7.3-19, sandwich 3.1-0, clubSandwich 0.7.0", cases = cases), digits = NA, auto_unbox = TRUE), "refs-catslope.json")
for (c in cases) cat(c$id, "nnetGap", c$nnetGap, "lmCoefMax", c$lmCoefMax, "minDf", min(c$df), "\n")
