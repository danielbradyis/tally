# Reference for the few-cluster rule of sv.cox (QUESTIONS.md 19 November 2026, "Cox few clusters:
# score-space CR2"). R 4.3.3, survival 3.5.8, clubSandwich 0.5.10. Run: Rscript test/fewcluster-r.R
# Writes test/fewcluster-r.json. Data are simulated here from fixed seeds and stored.
# Cox: coxph's own coefficients, model and robust variance, and weighted score residuals collapsed by
# cluster; the per-cluster information shares, CR2 adjustment, Bell-McCaffrey df and HTZ eta are
# written out below as plain loops over event times, Efron sub-steps and cluster pairs (G x G),
# a different route from the engine's running sums and linear-in-G sums.
# Linear: clubSandwich's CR2, Satterthwaite df and HTZ test (the rule's special case).
suppressMessages({ library(survival); library(clubSandwich) })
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
cr2B <- function(O, cov) { h <- msqrt(O, sqrt); hi <- msqrt(O, function(l) 1 / sqrt(l)); M <- diag(nrow(O)) - h %*% cov %*% h; h %*% msqrt(M, function(l) 1 / sqrt(l), 0) %*% hi }
# HTZ eta by brute force over all cluster pairs: Sigma_s = (I - H) Omega (I - H)', H_gh = Omega_g cov
htz <- function(Om, Bs, cov, C) {
  G <- length(Om); p <- nrow(cov); q <- nrow(C)
  H <- matrix(0, G * p, G * p); Ob <- matrix(0, G * p, G * p); Bb <- matrix(0, G * p, G * p)
  ix <- function(g) ((g - 1) * p + 1):(g * p)
  for (g in 1:G) { Ob[ix(g), ix(g)] <- Om[[g]]; Bb[ix(g), ix(g)] <- Bs[[g]]; for (h in 1:G) H[ix(g), ix(h)] <- Om[[g]] %*% cov }
  IH <- diag(G * p) - H; Ss <- if (is.null(attr(Om, "Ss"))) IH %*% Ob %*% t(IH) else attr(Om, "Ss") # Cox and design: withSs / designOm (the risk-set centring term)
  Z <- do.call(cbind, lapply(1:G, function(g) C %*% cov %*% Bs[[g]]))      # q x Gp: z_g = Z_g s_g
  Zb <- matrix(0, G * q, G * p); for (g in 1:G) Zb[((g - 1) * q + 1):(g * q), ix(g)] <- C %*% cov %*% Bs[[g]]
  Psi <- Zb %*% Ss %*% t(Zb)
  iq <- function(g) ((g - 1) * q + 1):(g * q)
  Wb <- Reduce(`+`, lapply(1:G, function(g) Psi[iq(g), iq(g)]))
  Li <- solve(t(chol(Wb)))
  v <- 0
  for (g in 1:G) for (h in 1:G) { S <- Li %*% Psi[iq(g), iq(h)] %*% t(Li); v <- v + sum(diag(S))^2 + sum(S * t(S)) }
  q * (q + 1) / v
}
# Information shares per cluster, Efron or Breslow, case weights, strata: plain loops. Attribute "Phi": the working
# covariance of all cluster scores (G p x G p): the shares on the diagonal blocks minus, per event sub-step, the outer
# product of the clusters' centred shares of the risk set (the multinomial covariance of which row dies; QUESTIONS.md
# 19 November 2026, "CR2: risk-set centring").
shares <- function(d, X, beta, ties, w) {
  p <- ncol(X); eta <- drop(X %*% beta) + (if (is.null(d$off)) 0 else d$off); r <- w * exp(eta); G <- sort(unique(d$cluster))
  st0 <- if (is.null(d$start)) rep(-Inf, nrow(d)) else d$start
  Om <- setNames(lapply(G, function(g) matrix(0, p, p)), G); Phi <- matrix(0, length(G) * p, length(G) * p); gi <- match(d$cluster, G)
  st <- if (is.null(d$strata)) rep(1, nrow(d)) else d$strata
  for (s in unique(st)) for (t0 in sort(unique(d$time[d$event == 1 & st == s]))) {
    R <- which(st == s & d$time >= t0 & st0 < t0); D <- which(st == s & d$time == t0 & d$event == 1); dd <- length(D); mw <- mean(w[D])
    for (k in 0:(dd - 1)) {
      f <- if (ties == "efron") k / dd else 0
      wt <- r[R] * (1 - f * (R %in% D)); phi <- sum(wt); m <- colSums(wt * X[R, , drop = FALSE]) / phi
      a <- numeric(length(G) * p)
      for (j in seq_along(R)) { i <- R[j]; dx <- X[i, ] - m; key <- as.character(d$cluster[i]); Om[[key]] <- Om[[key]] + mw * wt[j] * outer(dx, dx) / phi
        ia <- ((gi[i] - 1) * p + 1):(gi[i] * p); a[ia] <- a[ia] + wt[j] * dx / phi }
      Phi <- Phi - mw * outer(a, a)
    }
  }
  for (g in seq_along(G)) { ia <- ((g - 1) * p + 1):(g * p); Phi[ia, ia] <- Phi[ia, ia] + Om[[g]] }
  attr(Om, "Phi") <- Phi; Om
}
# Sigma = (I - H) Phi (I - H)', H_gh = Omega_g cov, kept as attribute "Ss"; then B_g = Omega_g^{1/2} (Omega_g^{+1/2} Sigma_gg Omega_g^{+1/2})^{-1/2} Omega_g^{+1/2}
withSs <- function(Om, cov) {
  G <- length(Om); p <- nrow(cov); H <- matrix(0, G * p, G * p); ix <- function(g) ((g - 1) * p + 1):(g * p)
  for (g in 1:G) for (h in 1:G) H[ix(g), ix(h)] <- Om[[g]] %*% cov
  IH <- diag(G * p) - H; attr(Om, "Ss") <- IH %*% attr(Om, "Phi") %*% t(IH); Om
}
cr2Bs <- function(Om) { p <- nrow(Om[[1]]); Ss <- attr(Om, "Ss")
  lapply(seq_along(Om), function(g) { ia <- ((g - 1) * p + 1):(g * p); h <- msqrt(Om[[g]], sqrt); hi <- msqrt(Om[[g]], function(l) 1 / sqrt(l)); h %*% msqrt(hi %*% Ss[ia, ia] %*% hi, function(l) 1 / sqrt(l), 0) %*% hi }) }
# Design: the linear working model with an intercept per stratum, from its full hat matrix: Sigma_gh = Xc_g' (I - H_full)_gh Xc_h
designOm <- function(d, X, w) {
  st <- if (is.null(d$strata)) rep(1, nrow(d)) else d$strata; p <- ncol(X)
  Xc <- X; for (s in unique(st)) { i <- st == s; Xc[i, ] <- sweep(X[i, , drop = FALSE], 2, colSums(w[i] * X[i, , drop = FALSE]) / sum(w[i])) }
  sw <- sqrt(w); Xc <- Xc * sw; Xf <- cbind(X * sw, sapply(unique(st), function(v) as.numeric(st == v)) * sw); Mf <- diag(nrow(d)) - Xf %*% solve(crossprod(Xf)) %*% t(Xf)
  G <- sort(unique(d$cluster)); gi <- match(d$cluster, G); Om <- lapply(seq_along(G), function(g) crossprod(Xc[gi == g, , drop = FALSE])); Ss <- matrix(0, length(G) * p, length(G) * p)
  for (g in seq_along(G)) for (h in seq_along(G)) Ss[((g - 1) * p + 1):(g * p), ((h - 1) * p + 1):(h * p)] <- t(Xc[gi == g, , drop = FALSE]) %*% Mf[gi == g, gi == h, drop = FALSE] %*% Xc[gi == h, , drop = FALSE]
  attr(Om, "Ss") <- Ss; Om
}
designDf <- function(d, X, w) {
  Om <- designOm(d, X, w); cov <- solve(Reduce(`+`, Om)); Bs <- cr2Bs(Om); I <- diag(ncol(X))
  list(df = sapply(1:ncol(X), function(a) htz(Om, Bs, cov, I[a, , drop = FALSE])), eta = htz(Om, Bs, cov, I))
}
coxCase <- function(d, xs, ties, w = rep(1, nrow(d))) {
  X <- as.matrix(d[, xs, drop = FALSE])
  fml <- as.formula(paste(if (is.null(d$start)) "Surv(time, event) ~" else "Surv(start, time, event) ~", paste(xs, collapse = " + "),
    if (!is.null(d$strata)) "+ strata(strata)" else "", if (!is.null(d$off)) "+ offset(off)" else ""))
  fit <- coxph(fml, data = d, weights = w, cluster = cluster, ties = ties)
  b <- coef(fit); cov <- fit$naive.var
  sg <- rowsum(residuals(fit, type = "score", weighted = TRUE), d$cluster, reorder = TRUE)
  Om <- withSs(shares(d, X, b, ties, w), cov); G <- length(Om)
  Bs <- cr2Bs(Om)
  V <- Reduce(`+`, lapply(1:G, function(g) { dg <- cov %*% Bs[[g]] %*% sg[g, ]; dg %*% t(dg) }))
  p <- length(b); I <- diag(p)
  df <- sapply(1:p, function(a) htz(Om, Bs, cov, I[a, , drop = FALSE])); eta <- htz(Om, Bs, cov, I)
  se <- sqrt(diag(V)); tq <- qt(0.975, df); Q <- drop(t(b) %*% solve(V) %*% b); d2 <- eta - p + 1; Fs <- d2 / (eta * p) * Q
  dd <- designDf(d, X, w)
  list(data = list(time = d$time, event = d$event, cluster = d$cluster, strata = if (is.null(d$strata)) NULL else d$strata, start = if (is.null(d$start)) NULL else num(d$start),
         offset = if (is.null(d$off)) NULL else num(d$off), weights = num(w), x = setNames(lapply(xs, function(v) num(d[[v]])), xs)), designDf = num(dd$df), designEta = dd$eta,
       ties = ties, coef = num(b), robustVar = mat(fit$var), cr2Var = mat(V), shares = lapply(unname(Om), mat), df = num(df), se = num(se),
       t = num(b / se), p = num(2 * pt(-abs(b / se), df)), lower = num(exp(b - tq * se)), upper = num(exp(b + tq * se)),
       eta = eta, Q = Q, F = Fs, df2 = d2, pJoint = pf(Fs, p, d2, lower.tail = FALSE))
}
simCox <- function(seed, G, design, theta = 0.5, sizes = c(10, 10), end = 40) {
  set.seed(seed); rows <- list()
  for (g in 1:G) {
    fr <- if (theta > 0) rgamma(1, 1 / theta, scale = theta) else 1; m <- if (sizes[1] == sizes[2]) sizes[1] else sample(sizes[1]:sizes[2], 1)
    tt <- rexp(m, fr / 30)
    rows[[g]] <- data.frame(time = ceiling(pmin(tt, end)), event = as.integer(tt <= end), cluster = g, lv = (g - 1) %% 4)
  }
  d <- do.call(rbind, rows)
  if (design == "vial") { d$x1 <- as.integer(d$lv == 1); d$x2 <- as.integer(d$lv == 2); d$x3 <- as.integer(d$lv == 3) }
  else { d$x1 <- as.integer(d$lv %% 2 == 1); d$x2 <- rbinom(nrow(d), 1, 0.5); d$strata <- as.integer(((d$cluster - 1) %/% 4) %% 2) }
  d
}
a <- simCox(20261121, 12, "vial")
b <- simCox(20261122, 8, "mixed", theta = 0, sizes = c(6, 14), end = 25)
wb <- sample(1:3, nrow(b), replace = TRUE)
# start/stop rows (each fly split at day 10 when it lives past it), Efron, non-integer weights, offset
cc <- simCox(20261124, 10, "mixed", theta = 0.5, sizes = c(8, 12), end = 30); cc$strata <- NULL
late <- cc[cc$time > 10, ]; early <- cc; early$time <- pmin(cc$time, 10); early$event <- ifelse(cc$time > 10, 0L, cc$event); early$start <- 0; late$start <- 10
cc <- rbind(early, late); cc <- cc[order(cc$cluster), ]; cc$off <- round(runif(nrow(cc), -0.3, 0.3), 3); wc <- round(runif(nrow(cc), 0.5, 2), 2)
# Linear special case: clubSandwich CR2, Satterthwaite df, HTZ (constraints on all coefficients and on 2:3)
set.seed(20261123); G <- 8; m <- c(3, 5, 4, 6, 2, 7, 4, 5); cl <- rep(1:G, m)
lin <- data.frame(cl = cl, x1 = rep(rnorm(G), m), x2 = rnorm(sum(m))); lin$y <- 1 + 0.5 * lin$x1 + rep(rnorm(G, sd = 0.7), m) + rnorm(nrow(lin))
lf <- lm(y ~ x1 + x2, data = lin); Vc <- vcovCR(lf, cluster = lin$cl, type = "CR2")
ct <- coef_test(lf, vcov = Vc, test = "Satterthwaite")
w3 <- Wald_test(lf, constraints = constrain_zero(1:3), vcov = Vc, test = "HTZ")
w23 <- Wald_test(lf, constraints = constrain_zero(2:3), vcov = Vc, test = "HTZ")
out <- list(
  versions = list(R = R.version.string, survival = as.character(packageVersion("survival")), clubSandwich = as.character(packageVersion("clubSandwich"))),
  coxA = coxCase(a, c("x1", "x2", "x3"), "efron"),
  coxB = coxCase(b, c("x1", "x2"), "breslow", wb),
  coxC = coxCase(cc, c("x1", "x2"), "efron", wc),
  linear = list(cluster = lin$cl, x1 = num(lin$x1), x2 = num(lin$x2), y = num(lin$y), coef = num(coef(lf)), cr2Var = mat(as.matrix(Vc)),
    dfSatt = num(ct$df_Satt), all = list(F = num(w3$Fstat), df2 = num(w3$df_denom), p = num(w3$p_val)), last2 = list(F = num(w23$Fstat), df2 = num(w23$df_denom), p = num(w23$p_val))))
writeLines(toJSON(out), "test/fewcluster-r.json")
