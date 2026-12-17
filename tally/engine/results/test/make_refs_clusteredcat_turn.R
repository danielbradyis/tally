# References for clusteredcat with conditions given in turn (results/clusteredcat.mjs, `period` option).
# Run from tally/engine/results/test: Rscript make_refs_clusteredcat_turn.R
# It rewrites the "turn" key of refs-clusteredcat.json (the rest of that file comes from ordinal/test/r-cluster.R and is
# kept byte for byte). R 4.3.3, nnet 7.3-19, sandwich 3.1-0, clubSandwich 0.5.10, jsonlite. Synthetic data, fixed seeds.
# - coefficients: nnet::multinom(y ~ g + p), polished by Newton steps on the same likelihood (nnet stops near 1e-6).
# - seHc0, waldF: sandwich::vcovCL(type = "HC0", cadjust = TRUE) by holder; F on (q, G - 1). sandwich has no estfun or
#   bread method for multinom, so both are given from the textbook formulas (as ordinal/test/r-cluster.R).
# - seCr2, df, HTZ: clubSandwich on the whitened rows. For unit i with fitted probabilities p_i (non-reference
#   categories), W_i = diag(p_i) - p_i p_i'; rows W_i^(1/2) (I x x_i'), response W_i^(-1/2) (y_i - p_i); lm without
#   intercept, vcovCR(type = "CR2") by holder, coef_test(test = "Satterthwaite"), Wald_test(test = "HTZ").
#   designDf: the same Satterthwaite df from lm(z ~ g + p) with any z (the df uses the columns only).
suppressMessages({ library(nnet); library(sandwich); library(clubSandwich); library(jsonlite) })
estfun.tallymn <- function(x, ...) x$ef
bread.tallymn <- function(x, ...) nrow(x$ef) * solve(x$A)
nobs.tallymn <- function(object, ...) nrow(object$ef)
gen <- function(seed, G, m, J, K, tau, orders, sizes = NULL) {
  set.seed(seed); rows <- list()
  for (h in seq_len(G)) {
    ord <- orders[[(h - 1) %% length(orders) + 1]]; u <- c(0, rnorm(J - 1, 0, tau)); mh <- if (is.null(sizes)) m else sizes[h]
    for (t in seq_along(ord)) {
      eta <- u + c(0, seq_len(J - 1) * 0.3) + 0.4 * (t - 1) * c(0, rep(c(1, -0.5), length.out = J - 1)) + (ord[t] != "A") * c(0, rep(c(0.6, -0.3), length.out = J - 1))
      y <- sample(seq_len(J), mh, replace = TRUE, prob = exp(eta) / sum(exp(eta)))
      rows[[length(rows) + 1]] <- data.frame(y = paste0("k", y), g = ord[t], p = paste0("p", t), holder = paste0("h", h))
    }
  }
  do.call(rbind, rows)
}
one <- function(id, d) {
  d$y <- factor(d$y); d$g <- factor(d$g); d$p <- factor(d$p)
  J <- nlevels(d$y); K <- nlevels(d$g); n <- nrow(d); G <- length(unique(d$holder))
  fit <- multinom(y ~ g + p, data = d, trace = FALSE, reltol = 1e-14, maxit = 2000, Hess = TRUE)
  X <- model.matrix(~ g + p, d); m <- ncol(X); P <- (J - 1) * m
  Y <- sapply(levels(d$y)[-1], function(l) as.numeric(d$y == l))
  B <- matrix(coef(fit), nrow = J - 1)                       # rows: outcome, columns: X columns
  probs <- function(B) { e <- cbind(1, exp(X %*% t(B))); (e / rowSums(e))[, -1, drop = FALSE] }
  for (it in 1:25) {                                        # Newton polish; theta ordered outcome block, then column
    p <- probs(B); s <- as.vector(t(X) %*% (Y - p)); A <- matrix(0, P, P)
    for (k in 1:(J - 1)) for (l in 1:(J - 1)) { w <- (if (k == l) p[, k] else 0) - p[, k] * p[, l]; A[(k - 1) * m + 1:m, (l - 1) * m + 1:m] <- t(X) %*% (X * w) }
    step <- solve(A, s); B <- B + t(matrix(step, m)); if (max(abs(step)) < 1e-13) break
  }
  nnetGap <- max(abs(B - matrix(coef(fit), nrow = J - 1)))
  p <- probs(B)
  # HC0 by holder from the scores (the same numbers as sandwich::vcovCL on the nnet fit, compared below)
  obj <- structure(list(ef = do.call(cbind, lapply(1:(J - 1), function(k) X * (Y[, k] - p[, k]))), A = A), class = "tallymn")
  V0 <- vcovCL(obj, cluster = d$holder, type = "HC0", cadjust = TRUE)   # order: outcome block, then column
  idxC <- as.vector(sapply(1:(J - 1), function(k) (k - 1) * m + 2:K))
  bC <- as.vector(t(B))[idxC]; q <- length(idxC)
  Fw <- as.numeric(t(bC) %*% solve(V0[idxC, idxC], bC)) / q
  # whitened rows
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
  # the contrast value is the fitted coefficients, not the lm's zeros: HTZ F = (eta - q + 1) / (eta q) b' V^-1 b
  Q <- as.numeric(t(bC) %*% solve(as.matrix(Vc)[idxC, idxC], bC))
  htz <- if (is.null(wt)) NULL else { eta <- wt$df_denom + q - 1; Fh <- (eta - q + 1) / (eta * q) * Q; list(eta = eta, F = Fh, df1 = q, df2 = wt$df_denom, p = pf(Fh, q, wt$df_denom, lower.tail = FALSE)) }
  ld <- lm(rnorm(n) ~ g + p, data = d); dd <- coef_test(ld, vcov = vcovCR(ld, cluster = d$holder, type = "CR2"), test = "Satterthwaite")$df_Satt[2:K]
  tab <- function(v) matrix(v, nrow = J - 1, byrow = TRUE)[, 2:K, drop = FALSE]
  list(id = id, data = list(y = as.character(d$y), g = as.character(d$g), p = as.character(d$p), holder = d$holder),
    G = G, groups = levels(d$g), levels = levels(d$y), nnetGap = nnetGap, lmCoefMax = max(abs(coef(lw))),
    coef = B[, 2:K, drop = FALSE], seHc0 = tab(sqrt(diag(V0))), waldF = list(F = Fw, df1 = q, df2 = G - 1, p = pf(Fw, q, G - 1, lower.tail = FALSE)),
    seCr2 = tab(sqrt(diag(as.matrix(Vc)))), df = tab(ct$df_Satt), designDf = dd, htz = htz)
}
AB <- list(c("A", "B"), c("B", "A")); L3 <- list(c("A", "B", "C"), c("B", "C", "A"), c("C", "A", "B"))
cases <- list(
  one("two-conditions-binary", gen(101, 8, 8, 2, 2, 0.8, AB)),
  one("two-conditions-3cat", gen(102, 10, 10, 3, 2, 0.7, AB)),
  one("three-conditions-binary", gen(103, 9, 8, 2, 3, 0.8, L3)),
  one("three-conditions-3cat-unequal", gen(104, 12, 0, 3, 3, 0.6, L3, sizes = c(6, 9, 12, 7, 10, 8, 14, 6, 9, 11, 7, 13))),
  one("five-holders-two-conditions", gen(105, 5, 10, 2, 2, 0.8, AB)),
  one("six-holders-two-conditions", gen(107, 6, 9, 2, 2, 0.8, AB)))
out <- toJSON(list(made = "make_refs_clusteredcat_turn.R; R 4.3.3, nnet 7.3-19, sandwich 3.1-0, clubSandwich 0.5.10", cases = cases), digits = NA, auto_unbox = TRUE)
f <- "refs-clusteredcat.json"; txt <- paste(readLines(f, warn = FALSE), collapse = "\n")
txt <- sub(',\\s*"turn":.*$', "", txt); txt <- sub("\\}\\s*$", "", txt)
writeLines(paste0(txt, ',\n"turn":', out, "}"), f)
