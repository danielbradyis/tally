# Reference numbers for test/po.test.mjs: score test of proportional odds, Brant, partial
# proportional odds. Run from tally/engine/ordinal:  Rscript test/r-po.R > test/r-po.json
# R 4.3.3 from Ubuntu's archive with VGAM 1.1-9, MASS, brant 0.3-0, numDeriv, jsonlite (CRAN).
# Run as references only (GPL); no code from them is in ordinal.mjs.
# Data: the three cumulative cases of test/refs.json. Sign of VGAM: logit P(Y <= j) = a_j + x'b_j,
# so its slopes are minus Tally's.
suppressMessages({ library(jsonlite); library(VGAM); library(MASS); library(brant); library(numDeriv) })
refs <- fromJSON("test/refs.json", simplifyVector = FALSE)
num <- function(v) unname(as.numeric(v))
out <- list()
for (cs in refs$cases) {
  if (cs$kind != "cumulative") next
  d <- as.data.frame(lapply(cs$data, unlist), stringsAsFactors = FALSE)
  for (k in names(cs$model$factors)) d[[k]] <- factor(d[[k]], levels = unlist(cs$model$factors[[k]]))
  d$y <- factor(d$y, ordered = TRUE)
  terms <- unlist(cs$model$terms); f <- reformulate(terms, "y")
  fam <- if (cs$model$link == "logit") "logitlink" else "probitlink"
  X <- model.matrix(f, d)[, -1, drop = FALSE]; tl <- attr(terms(f), "term.labels"); asg <- attr(model.matrix(f, d), "assign")[-1]
  y <- as.integer(d$y); J <- nlevels(d$y); n <- nrow(d); Fc <- if (fam == "logitlink") plogis else pnorm
  # Log-likelihood of the model with one slope per cut for every column (VGAM sign), by hand.
  ll <- function(par) { a <- par[1:(J - 1)]; B <- matrix(par[-(1:(J - 1))], ncol(X), J - 1)
    eta <- sweep(X %*% B, 2, a, "+"); cum <- cbind(0, Fc(eta), 1); sum(log(cum[cbind(1:n, y + 1)] - cum[cbind(1:n, y)])) }
  po <- vglm(f, do.call(cumulative, list(link = fam, parallel = TRUE)), data = d, control = vglm.control(epsilon = 1e-13, maxit = 200))
  a0 <- coef(po)[1:(J - 1)]; b0 <- coef(po)[-(1:(J - 1))]
  full0 <- c(a0, rep(b0, J - 1))
  # Score statistic for relaxing the columns `cols`: gradient and observed information of the
  # relaxed log-likelihood at the proportional-odds estimate (numDeriv, Richardson).
  scoreStat <- function(cols) {
    tied <- setdiff(seq_len(ncol(X)), cols)
    expand <- function(q) { a <- q[1:(J - 1)]; r <- q[-(1:(J - 1))]; B <- matrix(0, ncol(X), J - 1)
      B[cols, ] <- r[seq_len(length(cols) * (J - 1))]; if (length(tied)) B[tied, ] <- r[-seq_len(length(cols) * (J - 1))]; c(a, B) }
    q0 <- c(a0, rep(b0[cols], J - 1), b0[tied])
    g <- grad(function(q) ll(expand(q)), q0); H <- hessian(function(q) ll(expand(q)), q0)
    list(statistic = as.numeric(t(g) %*% solve(-H, g)), df = length(cols) * (J - 2))
  }
  sc <- list(all = scoreStat(seq_len(ncol(X))), terms = lapply(seq_along(tl), function(t) c(term = tl[t], scoreStat(which(asg == t)))))
  # Brant: (a) by hand from Brant (1990), binary fits by glm.fit at 1e-14; the covariance block
  # between cuts j < l is C = (X'W_jj X)^-1 X'W_jl X (X'W_ll X)^-1 and the block (l, j) is t(C).
  # (b) the same with the block (l, j) set to C untransposed, which reproduces the brant package;
  # (c) the brant package itself (on MASS::polr).
  br <- NULL
  if (fam == "logitlink") {
    XX <- cbind(1, X); lv <- sort(unique(y)); p <- ncol(X); N <- (J - 1) * p
    bf <- lapply(1:(J - 1), function(j) glm.fit(XX, as.numeric(y > lv[j]), family = binomial(), control = list(epsilon = 1e-14, maxit = 100)))
    V <- Vu <- matrix(0, N, N)
    for (j in 1:(J - 1)) for (l in j:(J - 1)) { pj <- bf[[j]]$fitted.values; pl <- bf[[l]]$fitted.values
      C <- (solve(crossprod(XX, XX * (pj * (1 - pj)))) %*% crossprod(XX, XX * (pl - pj * pl)) %*% solve(crossprod(XX, XX * (pl * (1 - pl)))))[-1, -1, drop = FALSE]
      V[(j - 1) * p + 1:p, (l - 1) * p + 1:p] <- C; V[(l - 1) * p + 1:p, (j - 1) * p + 1:p] <- t(C)
      Vu[(j - 1) * p + 1:p, (l - 1) * p + 1:p] <- C; Vu[(l - 1) * p + 1:p, (j - 1) * p + 1:p] <- C }
    beta <- unlist(lapply(bf, function(ft) coef(ft)[-1]))
    # (b') the emulation again with glm.fit's default tolerance (1e-8), as the package fits: to 1e-6
    # diagonal blocks from vcov() (the last IRLS weights, as glm() reports them); off-diagonal from the fitted values
    bf8 <- lapply(1:(J - 1), function(j) { zz <- as.numeric(y > lv[j]); glm(zz ~ XX - 1, family = binomial()) })
    V8 <- matrix(0, N, N)
    for (j in 1:(J - 1)) for (l in j:(J - 1)) { pj <- bf8[[j]]$fitted.values; pl <- bf8[[l]]$fitted.values
      C <- (solve(crossprod(XX, XX * (pj * (1 - pj)))) %*% crossprod(XX, XX * (pl - pj * pl)) %*% solve(crossprod(XX, XX * (pl * (1 - pl)))))[-1, -1, drop = FALSE]
      if (j == l) C <- vcov(bf8[[j]])[-1, -1, drop = FALSE]
      V8[(j - 1) * p + 1:p, (l - 1) * p + 1:p] <- C; V8[(l - 1) * p + 1:p, (j - 1) * p + 1:p] <- C }
    beta8 <- unlist(lapply(bf8, function(ft) coef(ft)[-1]))
    wald <- function(cols, VV, bb = beta) { D <- NULL; for (j in 2:(J - 1)) for (c in cols) { r <- rep(0, N); r[c] <- 1; r[(j - 1) * p + c] <- -1; D <- rbind(D, r) }
      as.numeric(t(D %*% bb) %*% solve(D %*% VV %*% t(D), D %*% bb)) }
    pm <- polr(f, d, Hess = TRUE)
    pk <- tryCatch({ capture.output(b <- suppressWarnings(brant(pm, by.var = FALSE))); num(b[, 1]) }, error = function(e) NULL)
    br <- list(byHand = wald(seq_len(p), V), byHandTerms = sapply(seq_along(tl), function(t) wald(which(asg == t), V)),
      untransposed = wald(seq_len(p), Vu), untransposedColumns = sapply(seq_len(p), function(c) wald(c, Vu)),
      untransposedGlm8 = c(wald(seq_len(p), V8, beta8), sapply(seq_len(p), function(c) wald(c, V8, beta8))),
      package = pk, packageRows = c("Omnibus", colnames(X)))
  }
  # Partial proportional odds: each term relaxed alone (VGAM, Fisher scoring)
  part <- list()
  for (t in seq_along(tl)) {
    if (grepl(":", tl[t])) next
    pf <- as.formula(paste("FALSE ~", tl[t]))
    fit <- tryCatch(withCallingHandlers(vglm(f, do.call(cumulative, list(link = fam, parallel = pf)), data = d, control = vglm.control(epsilon = 1e-13, maxit = 200)),
                    warning = function(w) invokeRestart("muffleWarning")), error = function(e) NULL)
    if (is.null(fit)) { part[[length(part) + 1]] <- list(term = tl[t], fitted = FALSE); next }
    eta0 <- predict(fit); minGap <- if (J > 2) min(apply(eta0, 1, diff)) else NA # gap <= 1e-8: crossing or stuck on the boundary (a fitted probability 0)
    if (minGap <= 1e-8) { part[[length(part) + 1]] <- list(term = tl[t], fitted = TRUE, crossing = TRUE, minGap = minGap); next }
    cols <- which(asg == t); tied <- setdiff(seq_len(ncol(X)), cols)
    cf <- coef(fit); a <- cf[1:(J - 1)]
    # map VGAM coefficients to the full per-cut layout to get observed-information SEs by hand
    B <- matrix(NA, ncol(X), J - 1, dimnames = list(colnames(X), NULL))
    for (j in seq_len(ncol(X))) { nm <- colnames(X)[j]; B[j, ] <- if (j %in% cols) cf[paste0(nm, ":", 1:(J - 1))] else cf[nm] }
    q <- c(a, as.vector(t(B[cols, , drop = FALSE])), B[tied, 1])
    expand <- function(q) { aa <- q[1:(J - 1)]; r <- q[-(1:(J - 1))]; BB <- matrix(0, ncol(X), J - 1)
      BB[cols, ] <- matrix(r[seq_len(length(cols) * (J - 1))], length(cols), J - 1, byrow = TRUE); if (length(tied)) BB[tied, ] <- r[-seq_len(length(cols) * (J - 1))]; c(aa, BB) }
    # VGAM's Fisher scoring can stop short near the boundary (probit, x relaxed: 1e-6 in logLik),
    # so its estimate is polished by Newton steps on the hand likelihood (numDeriv); vglmLogLik keeps VGAM's own.
    lq <- function(q) ll(expand(q)); vq <- q
    for (it in 1:30) { g <- grad(lq, q); Hq <- hessian(lq, q); st <- solve(-Hq, g); h <- 1
      while (!is.finite(lq(q + h * st)) || lq(q + h * st) < lq(q) - 1e-12) h <- h / 2
      q <- q + h * st; if (max(abs(h * st)) < 1e-12) break }
    a <- q[1:(J - 1)]; BB <- matrix(expand(q)[-(1:(J - 1))], ncol(X), J - 1); for (j in seq_len(ncol(X))) B[j, ] <- BB[j, ]
    Hq <- hessian(lq, q); seObs <- sqrt(diag(solve(-Hq)))
    seV <- sqrt(diag(vcov(fit)))
    part[[length(part) + 1]] <- list(term = tl[t], fitted = TRUE, crossing = FALSE, minGap = minGap, minGapPolished = min(apply(sweep(X %*% B, 2, a, "+"), 1, diff)),
      thresholds = num(a), slopes = lapply(seq_len(ncol(X)), function(j) -num(B[j, ])), columns = colnames(X),
      seThresholdsObserved = num(seObs[1:(J - 1)]), seRelaxedObserved = num(seObs[J - 1 + seq_len(length(cols) * (J - 1))]),
      seTiedObserved = num(seObs[-seq_len((J - 1) * (1 + length(cols)))]), covObserved = unname(solve(-Hq)), seVGAM = num(seV), seVGAMnames = names(seV),
      vglmLogLik = as.numeric(logLik(fit)), vglmMove = max(abs(q - vq)), logLik = lq(q), lr = 2 * (lq(q) - as.numeric(logLik(po))))
  }
  out[[length(out) + 1]] <- list(id = cs$id, poLogLik = as.numeric(logLik(po)), score = sc, brant = br, partial = part)
}
cat(toJSON(list(source = paste("R", getRversion(), "VGAM", packageVersion("VGAM"), "brant", packageVersion("brant"), "numDeriv", packageVersion("numDeriv")), cases = out), digits = I(17), auto_unbox = TRUE, null = "null"))
