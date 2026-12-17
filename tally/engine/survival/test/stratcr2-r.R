# Reference for cluster.small with strata: the risk-set centring term (QUESTIONS.md 19 November 2026,
# "stratified CR2: risk-set centring"). R 4.3.3, survival 3.5.8. Run: Rscript test/stratcr2-r.R
# Writes test/stratcr2-r.json. Data are simulated here from fixed seeds and stored.
# coxph gives the coefficients, the model and robust variance and the weighted score residuals by cluster.
# The rest is written out by another route than the engine's: the whole working covariance Phi of the
# cluster scores (G p x G p) is built by plain loops over strata, event times and Efron sub-steps as the
# multinomial covariance of which row of the risk set dies (block-diagonal shares minus the outer product of
# the clusters' centred shares); Sigma = (I - H) Phi (I - H)', H_gh = Omega_g cov; B_g = Omega_g^{1/2}
# (Omega_g^{+1/2} Sigma_gg Omega_g^{+1/2})^{-1/2} Omega_g^{+1/2}; df and eta by brute force over cluster pairs.
# Design df: the linear working model with a dummy column per stratum, its full hat matrix:
# Sigma_gh = X_g' (I - H_full)_gh X_h (columns centred within strata), no closed form used.
suppressMessages(library(survival))
num <- function(x) unname(as.numeric(x))
mat <- function(m) unname(lapply(seq_len(nrow(m)), function(i) num(m[i, ])))
toJSON <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) {
    if (!is.null(names(x))) return(paste0("{", paste0('"', names(x), '":', vapply(x, toJSON, ""), collapse = ","), "}"))
    return(paste0("[", paste(vapply(x, toJSON, ""), collapse = ","), "]"))
  }
  if (is.character(x)) return(if (length(x) == 1) paste0('"', x, '"') else paste0("[", paste0('"', x, '"', collapse = ","), "]"))
  v <- ifelse(is.na(x), "null", formatC(x, digits = 17, format = "g"))
  if (length(x) == 1) v else paste0("[", paste(v, collapse = ","), "]")
}
msqrt <- function(A, f, tol = 1e-12) { e <- eigen((A + t(A)) / 2, symmetric = TRUE); l <- e$values; g <- ifelse(l > tol * max(abs(l)), f(pmax(l, 1e-300)), 0); e$vectors %*% (g * t(e$vectors)) }
# everything after Omega (list), cov and Sigma (G p x G p): B_g, and a function for df / eta of contrast rows C
parts <- function(Om, cov, Ss) {
  G <- length(Om); p <- nrow(cov); ix <- function(g) ((g - 1) * p + 1):(g * p)
  Bs <- lapply(1:G, function(g) { h <- msqrt(Om[[g]], sqrt); hi <- msqrt(Om[[g]], function(l) 1 / sqrt(l)); h %*% msqrt(hi %*% Ss[ix(g), ix(g)] %*% hi, function(l) 1 / sqrt(l), 0) %*% hi })
  df <- function(C) {
    q <- nrow(C); Zb <- matrix(0, G * q, G * p); iq <- function(g) ((g - 1) * q + 1):(g * q)
    for (g in 1:G) Zb[iq(g), ix(g)] <- C %*% cov %*% Bs[[g]]
    Psi <- Zb %*% Ss %*% t(Zb); Li <- solve(t(chol(Reduce(`+`, lapply(1:G, function(g) Psi[iq(g), iq(g)])))))
    v <- 0; for (g in 1:G) for (h in 1:G) { S <- Li %*% Psi[iq(g), iq(h)] %*% t(Li); v <- v + sum(diag(S))^2 + sum(S * t(S)) }
    q * (q + 1) / v
  }
  list(Bs = Bs, df = df)
}
coxCase <- function(d, xs, ties, w = rep(1, nrow(d)), C = NULL) {
  X <- as.matrix(d[, xs, drop = FALSE]); p <- ncol(X)
  fit <- coxph(as.formula(paste("Surv(time, event) ~", paste(xs, collapse = " + "), "+ strata(strata)")), data = d, weights = w, cluster = cluster, ties = ties)
  b <- coef(fit); cov <- fit$naive.var; cl <- sort(unique(d$cluster)); G <- length(cl); gi <- match(d$cluster, cl)
  sg <- rowsum(residuals(fit, type = "score", weighted = TRUE), d$cluster, reorder = TRUE)
  r <- w * exp(drop(X %*% b)); ix <- function(g) ((g - 1) * p + 1):(g * p)
  Phi <- matrix(0, G * p, G * p); Om <- lapply(1:G, function(g) matrix(0, p, p))
  for (s in unique(d$strata)) for (t0 in sort(unique(d$time[d$event == 1 & d$strata == s]))) {
    R <- which(d$strata == s & d$time >= t0); D <- which(d$strata == s & d$time == t0 & d$event == 1); dd <- length(D); mw <- mean(w[D])
    for (k in 0:(dd - 1)) {
      f <- if (ties == "efron") k / dd else 0
      pr <- r[R] * (1 - f * (R %in% D)); pr <- pr / sum(pr); m <- colSums(pr * X[R, , drop = FALSE]); a <- numeric(G * p)
      for (j in seq_along(R)) { g <- gi[R[j]]; dx <- X[R[j], ] - m; Om[[g]] <- Om[[g]] + mw * pr[j] * outer(dx, dx); a[ix(g)] <- a[ix(g)] + pr[j] * dx }
      Phi <- Phi - mw * outer(a, a)
    }
  }
  H <- matrix(0, G * p, G * p)
  for (g in 1:G) { Phi[ix(g), ix(g)] <- Phi[ix(g), ix(g)] + Om[[g]]; for (h in 1:G) H[ix(g), ix(h)] <- Om[[g]] %*% cov }
  IH <- diag(G * p) - H; P <- parts(Om, cov, IH %*% Phi %*% t(IH))
  V <- Reduce(`+`, lapply(1:G, function(g) { dg <- cov %*% P$Bs[[g]] %*% sg[g, ]; dg %*% t(dg) }))
  I <- diag(p); df <- sapply(1:p, function(a) P$df(I[a, , drop = FALSE])); eta <- P$df(I)
  se <- sqrt(diag(V)); tq <- qt(0.975, df); Q <- drop(t(b) %*% solve(V) %*% b); d2 <- eta - p + 1; Fs <- d2 / (eta * p) * Q
  # design df: linear working model with stratum dummies, full hat matrix
  sw <- sqrt(w); Dm <- model.matrix(~ factor(d$strata) - 1) * sw; Xc <- X
  for (s in unique(d$strata)) { i <- d$strata == s; Xc[i, ] <- sweep(X[i, , drop = FALSE], 2, colSums(w[i] * X[i, , drop = FALSE]) / sum(w[i])) }
  Xc <- Xc * sw; Xf <- cbind(X * sw, Dm); Mf <- diag(nrow(d)) - Xf %*% solve(crossprod(Xf)) %*% t(Xf)
  dOm <- lapply(1:G, function(g) crossprod(Xc[gi == g, , drop = FALSE])); dcov <- solve(crossprod(Xc)); dS <- matrix(0, G * p, G * p)
  for (g in 1:G) for (h in 1:G) dS[ix(g), ix(h)] <- t(Xc[gi == g, , drop = FALSE]) %*% Mf[gi == g, gi == h, drop = FALSE] %*% Xc[gi == h, , drop = FALSE]
  DP <- parts(dOm, dcov, dS)
  out <- list(data = list(time = d$time, event = d$event, cluster = d$cluster, strata = d$strata, weights = num(w), x = setNames(lapply(xs, function(v) num(d[[v]])), xs)),
    ties = ties, coef = num(b), robustVar = mat(fit$var), cr2Var = mat(V), df = num(df), se = num(se), t = num(b / se), p = num(2 * pt(-abs(b / se), df)),
    lower = num(exp(b - tq * se)), upper = num(exp(b + tq * se)), eta = eta, Q = Q, F = Fs, df2 = d2, pJoint = pf(Fs, p, d2, lower.tail = FALSE),
    designDf = num(sapply(1:p, function(a) DP$df(I[a, , drop = FALSE]))), designEta = DP$df(I))
  if (!is.null(C)) { out$contrast <- mat(C); out$contrastSe <- num(sqrt(diag(C %*% V %*% t(C)))); out$contrastDf <- num(sapply(1:nrow(C), function(a) P$df(C[a, , drop = FALSE]))); out$contrastDesignDf <- num(sapply(1:nrow(C), function(a) DP$df(C[a, , drop = FALSE]))) }
  out
}
sim <- function(seed, perS, k, theta = 0.5, end = 40, haz = c(1, 1.8, 0.6)) {
  set.seed(seed); rows <- list(); g <- 0
  for (s in seq_along(perS)) for (v in 1:perS[s]) {
    g <- g + 1; fr <- if (theta > 0) rgamma(1, 1 / theta, scale = theta) else 1; m <- sample(6:12, 1); tt <- rexp(m, fr * haz[s] / 30)
    rows[[g]] <- data.frame(time = ceiling(pmin(tt, end)), event = as.integer(tt <= end), cluster = g, strata = s, lv = (v + s) %% k)
  }
  d <- do.call(rbind, rows); for (a in 1:(k - 1)) d[[paste0("x", a)]] <- as.integer(d$lv == a); d
}
a <- sim(20261201, c(7, 9), 3)                                   # 3 groups, vials nested in 2 experiments, Efron
b <- sim(20261202, c(4, 5, 6), 2, theta = 0, end = 15); b$x2 <- rbinom(nrow(b), 1, 0.5); wb <- sample(1:3, nrow(b), replace = TRUE) # fly-level column, 3 strata, Breslow, weights
cc <- sim(20261203, c(10, 0), 2); set.seed(5); cc$strata <- rbinom(nrow(cc), 1, 0.4) + 1; cc$x2 <- round(rnorm(nrow(cc)), 2) # every vial in both strata, Efron
out <- list(versions = list(R = R.version.string, survival = as.character(packageVersion("survival"))),
  coxA = coxCase(a, c("x1", "x2"), "efron", C = rbind(c(1, 0), c(0, 1), c(-1, 1))),
  coxB = coxCase(b, c("x1", "x2"), "breslow", wb),
  coxC = coxCase(cc, c("x1", "x2"), "efron"))
writeLines(toJSON(out), "test/stratcr2-r.json")
