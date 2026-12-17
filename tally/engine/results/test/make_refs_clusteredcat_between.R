# References for clusteredcat with groups between holders (results/clusteredcat.mjs, no `period`), on the project's
# CR2 rule. Run from tally/engine/results/test: Rscript make_refs_clusteredcat_between.R
# It writes refs-clusteredcat-between.json. R 4.3.3, nnet 7.3-19, sandwich 3.1-0, clubSandwich 0.5.10, jsonlite.
# Synthetic data, fixed seeds; the cases "three-groups" and "two-groups-4cat" reuse the data in refs-clusteredcat.json.
# The method is make_refs_clusteredcat_turn.R with the model y ~ g:
# - coefficients: nnet::multinom(y ~ g), polished by Newton steps on the same likelihood.
# - seHc0, waldF: sandwich::vcovCL(type = "HC0", cadjust = TRUE) by holder; F on (q, G - 1).
# - seCr2, df, HTZ: clubSandwich on the whitened rows W_i^(1/2) (I x x_i'), response W_i^(-1/2) (y_i - p_i); lm without
#   intercept, vcovCR(type = "CR2") by holder, coef_test(test = "Satterthwaite"), Wald_test(test = "HTZ").
#   designDf: the same Satterthwaite df from lm(z ~ g) with any z (the df uses the columns only).
suppressMessages({ library(nnet); library(sandwich); library(clubSandwich); library(jsonlite) })
estfun.tallymn <- function(x, ...) x$ef
bread.tallymn <- function(x, ...) nrow(x$ef) * solve(x$A)
nobs.tallymn <- function(object, ...) nrow(object$ef)
gen <- function(seed, G, J, K, tau, sizes, alloc = NULL) {
  set.seed(seed); rows <- list(); if (is.null(alloc)) alloc <- (seq_len(G) - 1) %% K + 1
  for (h in seq_len(G)) {
    a <- alloc[h]; u <- c(0, rnorm(J - 1, 0, tau))
    eta <- u + c(0, seq_len(J - 1) * 0.3) + (a - 1) * c(0, rep(c(0.5, -0.3), length.out = J - 1))
    y <- sample(seq_len(J), sizes[(h - 1) %% length(sizes) + 1], replace = TRUE, prob = exp(eta) / sum(exp(eta)))
    rows[[length(rows) + 1]] <- data.frame(y = paste0("k", y), g = LETTERS[a], holder = paste0("h", h))
  }
  do.call(rbind, rows)
}
one <- function(id, d, glev = NULL) {
  d$y <- factor(d$y); d$g <- if (is.null(glev)) factor(d$g) else factor(d$g, levels = glev)
  J <- nlevels(d$y); K <- nlevels(d$g); n <- nrow(d); G <- length(unique(d$holder))
  fit <- multinom(y ~ g, data = d, trace = FALSE, reltol = 1e-14, maxit = 2000, Hess = TRUE)
  X <- model.matrix(~ g, d); m <- ncol(X); P <- (J - 1) * m
  Y <- sapply(levels(d$y)[-1], function(l) as.numeric(d$y == l))
  B <- matrix(coef(fit), nrow = J - 1)
  probs <- function(B) { e <- cbind(1, exp(X %*% t(B))); (e / rowSums(e))[, -1, drop = FALSE] }
  for (it in 1:25) {
    p <- probs(B); s <- as.vector(t(X) %*% (Y - p)); A <- matrix(0, P, P)
    for (k in 1:(J - 1)) for (l in 1:(J - 1)) { w <- (if (k == l) p[, k] else 0) - p[, k] * p[, l]; A[(k - 1) * m + 1:m, (l - 1) * m + 1:m] <- t(X) %*% (X * w) }
    step <- solve(A, s); B <- B + t(matrix(step, m)); if (max(abs(step)) < 1e-13) break
  }
  nnetGap <- max(abs(B - matrix(coef(fit), nrow = J - 1)))
  p <- probs(B)
  obj <- structure(list(ef = do.call(cbind, lapply(1:(J - 1), function(k) X * (Y[, k] - p[, k]))), A = A), class = "tallymn")
  V0 <- vcovCL(obj, cluster = d$holder, type = "HC0", cadjust = TRUE)
  idxC <- as.vector(sapply(1:(J - 1), function(k) (k - 1) * m + 2:K))
  bC <- as.vector(t(B))[idxC]; q <- length(idxC)
  Fw <- as.numeric(t(bC) %*% solve(V0[idxC, idxC], bC)) / q
  Xw <- matrix(0, n * (J - 1), P); rw <- numeric(n * (J - 1))
  for (i in 1:n) {
    W <- diag(p[i, ], J - 1) - tcrossprod(p[i, ]); e <- eigen(W, symmetric = TRUE)
    Wh <- e$vectors %*% diag(sqrt(e$values), J - 1) %*% t(e$vectors); Wi <- e$vectors %*% diag(1 / sqrt(e$values), J - 1) %*% t(e$vectors)
    r <- (i - 1) * (J - 1) + 1:(J - 1)
    Xw[r, ] <- Wh %*% kronecker(diag(J - 1), t(X[i, ])); rw[r] <- Wi %*% (Y[i, ] - p[i, ])
  }
  cl <- rep(d$holder, each = J - 1); lw <- lm(rw ~ Xw - 1)
  Vc <- vcovCR(lw, cluster = cl, type = "CR2"); ct <- coef_test(lw, vcov = Vc, test = "Satterthwaite")
  wt <- tryCatch(Wald_test(lw, constraints = constrain_zero(idxC), vcov = Vc, test = "HTZ"), error = function(e) NULL)
  Q <- as.numeric(t(bC) %*% solve(as.matrix(Vc)[idxC, idxC], bC))
  htz <- if (is.null(wt)) NULL else { eta <- wt$df_denom + q - 1; Fh <- (eta - q + 1) / (eta * q) * Q; list(eta = eta, F = Fh, df1 = q, df2 = wt$df_denom, p = pf(Fh, q, wt$df_denom, lower.tail = FALSE)) }
  set.seed(1); ld <- lm(rnorm(n) ~ g, data = d); dd <- coef_test(ld, vcov = vcovCR(ld, cluster = d$holder, type = "CR2"), test = "Satterthwaite")$df_Satt[2:K]
  tab <- function(v) matrix(v, nrow = J - 1, byrow = TRUE)[, 2:K, drop = FALSE]
  list(id = id, data = list(y = as.character(d$y), g = as.character(d$g), holder = d$holder),
    G = G, groups = levels(d$g), levels = levels(d$y), nnetGap = nnetGap, lmCoefMax = max(abs(coef(lw))),
    coef = B[, 2:K, drop = FALSE], seHc0 = tab(sqrt(diag(V0))), waldF = list(F = Fw, df1 = q, df2 = G - 1, p = pf(Fw, q, G - 1, lower.tail = FALSE)),
    seCr2 = tab(sqrt(diag(as.matrix(Vc)))), df = tab(ct$df_Satt), designDf = dd, htz = htz)
}
old <- fromJSON("refs-clusteredcat.json", simplifyVector = FALSE)$cases
take <- function(id) { c <- Filter(function(x) x$id == id, old)[[1]]; list(d = data.frame(y = unlist(c$data$y), g = unlist(c$data$g), holder = unlist(c$data$holder)), glev = unlist(c$groups)) }
t3 <- take("three-groups"); t4 <- take("two-groups-4cat")
cases <- list(
  one("three-groups", t3$d, t3$glev),
  one("two-groups-4cat", t4$d, t4$glev),
  one("two-groups-binary", gen(201, 8, 2, 2, 0.8, 8)),
  one("two-groups-3cat-unequal", gen(202, 11, 3, 2, 0.7, c(6, 9, 12, 7, 10, 8, 14, 6, 9, 11, 7), alloc = c(1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2))),
  one("three-groups-binary", gen(203, 9, 2, 3, 0.8, 8)),
  one("three-groups-3cat-unequal", gen(204, 13, 3, 3, 0.6, c(6, 9, 12, 7, 10, 8, 14, 6, 9, 11, 7, 13, 5), alloc = c(1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3))),
  one("six-holders-two-groups", gen(205, 6, 2, 2, 0.8, 9)),
  one("five-holders-two-groups", gen(206, 5, 2, 2, 0.8, 10)))
writeLines(toJSON(list(made = "make_refs_clusteredcat_between.R; R 4.3.3, nnet 7.3-19, sandwich 3.1-0, clubSandwich 0.5.10", cases = cases), digits = NA, auto_unbox = TRUE), "refs-clusteredcat-between.json")
