# Reference numbers for test/po2.test.mjs: Brant (overall and per term) by an independent route and by
# two packages; the likelihood-ratio check against ordinal::clm nominal effects; profile limits of the
# partial proportional-odds fit's slopes. Run from tally/engine/ordinal:
#   R_LIBS=/tmp/Rlib Rscript test/r-po2.R > test/r-po2.json
# R 4.3.3 (Ubuntu archive) with brant, gofcat, car (needs Deriv 4.1.6 from the CRAN archive on R 4.3), ordinal, VGAM, numDeriv, jsonlite (CRAN). References only
# (several are GPL); no code from them is in ordinal.mjs. Data: synthetic, generated here from fixed seeds
# and stored in the JSON. Hand routes use the sign logit P(Y <= j) = a_j + x'b_j, so their slopes are
# minus Tally's.
suppressMessages({ library(jsonlite); library(MASS); library(brant); library(gofcat); library(car); library(ordinal); library(VGAM); library(numDeriv) })
num <- function(v) unname(as.numeric(v))
cut4 <- function(eta, cuts) as.integer(findInterval(eta + rlogis(length(eta)), cuts))

# ---- Synthetic cases ----
mk <- list()
set.seed(20261119)
n <- 200; x <- round(rnorm(n), 3); g <- sample(c("a", "b", "c"), n, TRUE, prob = c(.4, .35, .25))
y <- cut4(0.8 * x + c(a = 0, b = 0.7, c = -0.4)[g], c(-1, 0.3, 1.4))
mk$A <- list(data = list(y = y, x = x, g = g), terms = c("x", "g"), factors = list(g = c("a", "b", "c")))
set.seed(15) # every level on both sides of every cut (no separation); level s has 6 rows: 4, 1, 0, 1
n <- 60; g <- sample(c("p", "q", "r", "s"), n, TRUE, prob = c(.4, .3, .22, .08)); z <- round(runif(n, 0, 10), 2)
y <- cut4(0.25 * z + c(p = 0, q = 0.6, r = 1, s = -0.8)[g], c(0.2, 1.5, 3.2))
mk$B <- list(data = list(y = y, z = z, g = g), terms = c("z", "g"), factors = list(g = c("p", "q", "r", "s")))
set.seed(31)
n <- 150; x <- round(rnorm(n, 50, 4), 2); w <- round(rnorm(n), 3); s <- sample(c("f", "m"), n, TRUE)
eta <- 0.15 * (x - 50) + 0.5 * w + 0.6 * (s == "m") - 0.1 * (x - 50) * (s == "m")
y <- findInterval(eta + rlogis(n) * (1 + 0.3 * (s == "m")), c(-1.6, -0.4, 0.5, 1.6))
mk$C <- list(data = list(y = y, x = x, w = w, s = s), terms = c("x", "w", "s", "x:s"), factors = list(s = c("f", "m")))
set.seed(99)
n <- 120; x <- round(rexp(n), 3)
y <- cut4(-0.9 * x + 0.4 * x * (runif(n) < 0.5), c(-1.8, -0.9, 0))
mk$D <- list(data = list(y = y, x = x), terms = c("x"), factors = list())

frame <- function(cs) {
  d <- as.data.frame(lapply(cs$data, unlist), stringsAsFactors = FALSE)
  for (k in names(cs$factors)) d[[k]] <- factor(d[[k]], levels = cs$factors[[k]])
  d$y <- factor(d$y, ordered = TRUE); d
}

# ---- Brant (1990), written from the paper: stacked binary logits Y > j, joint covariance ----
# For the J - 1 binary fits, the estimating equations are U_j = X'(z_j - pi_j). Their joint covariance
# is A^-1 B A^-1 with A = blockdiag(X' diag(pi_j (1 - pi_j)) X) and B_jl = X' diag(pi_max(j,l) - pi_j pi_l) X
# (z_j z_l = z_max(j,l) for nested events), pi from each binary fit. Wald test of b_j = b_1 for all j.
brantHand <- function(d, f) {
  X1 <- model.matrix(f, d); asg <- attr(X1, "assign"); tl <- attr(terms(f), "term.labels")
  yy <- as.integer(d$y); J <- nlevels(d$y); q <- ncol(X1); p <- q - 1; K <- J - 1
  # binary logits by Newton to machine precision
  fits <- lapply(1:K, function(j) { zz <- as.numeric(yy > j); b <- rep(0, q)
    for (it in 1:100) { pr <- plogis(drop(X1 %*% b)); st <- solve(crossprod(X1, X1 * (pr * (1 - pr))), crossprod(X1, zz - pr)); b <- b + drop(st); if (max(abs(st)) < 1e-15) break }
    list(b = b, pi = plogis(drop(X1 %*% b))) })
  A <- B <- matrix(0, K * q, K * q); ix <- function(j) (j - 1) * q + 1:q
  for (j in 1:K) for (l in 1:K) { pj <- fits[[j]]$pi; pl <- fits[[l]]$pi
    B[ix(j), ix(l)] <- crossprod(X1, X1 * (fits[[max(j, l)]]$pi - pj * pl))
    if (j == l) A[ix(j), ix(j)] <- crossprod(X1, X1 * (pj * (1 - pj))) }
  Ai <- solve(A); V <- Ai %*% B %*% Ai; bb <- unlist(lapply(fits, `[[`, "b"))
  # The packages' matrix: block (l, j) set to block (j, l) untransposed (not a covariance: asymmetric)
  Vu <- V; for (j in 1:K) for (l in 1:K) if (l > j) Vu[ix(l), ix(j)] <- V[ix(j), ix(l)]
  test <- function(cols, V) { # cols: positions among the slopes (1..p)
    D <- do.call(rbind, lapply(2:K, function(j) do.call(rbind, lapply(cols, function(c) { r <- rep(0, K * q); r[c + 1] <- 1; r[(j - 1) * q + c + 1] <- -1; r }))))
    dd <- D %*% bb; list(statistic = as.numeric(t(dd) %*% solve(D %*% V %*% t(D), dd)), df = nrow(D)) }
  list(all = test(1:p, V), terms = lapply(seq_along(tl), function(t) c(term = tl[t], test(which(asg[-1] == t), V))),
       columns = lapply(1:p, function(c) test(c, V)), asymmetry = max(abs(Vu - t(Vu))),
       untransposed = list(all = test(1:p, Vu)$statistic, terms = I(sapply(seq_along(tl), function(t) test(which(asg[-1] == t), Vu)$statistic)),
                           columns = I(sapply(1:p, function(c) test(c, Vu)$statistic))), slopes = lapply(fits, function(ft) I(ft$b[-1]))) # logit P(Y > j) = a + x'b: same sign as Tally
}

# ---- Cumulative log-likelihood (relaxed columns get one slope per cut), analytic gradient ----
cumLik <- function(d, f, relaxCols, link) {
  X <- model.matrix(f, d)[, -1, drop = FALSE]; y <- as.integer(d$y); J <- nlevels(d$y); n <- nrow(d); p <- ncol(X); K <- J - 1
  Fc <- if (link == "logit") plogis else pnorm; fd <- if (link == "logit") dlogis else dnorm
  tied <- setdiff(seq_len(p), relaxCols); nr <- length(relaxCols)
  # parameters: a_1..a_K, then for each relaxed column its K slopes, then one slope per tied column
  expandB <- function(q) { r <- q[-(1:K)]; B <- matrix(0, p, K)
    if (nr) B[relaxCols, ] <- matrix(r[seq_len(nr * K)], nr, K, byrow = TRUE); if (length(tied)) B[tied, ] <- r[-seq_len(nr * K)]; B }
  eta <- function(q) sweep(X %*% expandB(q), 2, q[1:K], "+")
  ll <- function(q) { e <- eta(q); cum <- cbind(0, Fc(e), 1); pr <- cum[cbind(1:n, y + 1)] - cum[cbind(1:n, y)]
    if (any(!(pr > 0))) return(-Inf); sum(log(pr)) }
  gr <- function(q) { e <- eta(q); cum <- cbind(0, Fc(e), 1); den <- cbind(0, fd(e), 0); pr <- cum[cbind(1:n, y + 1)] - cum[cbind(1:n, y)]
    U <- matrix(0, n, K) # d logL_i / d eta_ij
    up <- y <= K; lo <- y >= 2
    U[cbind(which(up), y[up])] <- den[cbind(which(up), y[up] + 1)] / pr[up]
    U[cbind(which(lo), y[lo] - 1)] <- U[cbind(which(lo), y[lo] - 1)] - den[cbind(which(lo), y[lo])] / pr[lo]
    ga <- colSums(U); GB <- crossprod(X, U) # p x K
    c(ga, if (nr) as.vector(t(GB[relaxCols, , drop = FALSE])), if (length(tied)) rowSums(GB[tied, , drop = FALSE])) }
  start <- function(po) { a <- po[1:K]; b <- po[-(1:K)]; c(a, rep(b[relaxCols], each = K), b[tied]) }
  list(ll = ll, gr = gr, start = start, K = K, nr = nr, X = X, eta = eta,
       names = c(paste0("a", 1:K), if (nr) paste0(rep(colnames(X)[relaxCols], each = K), ":", 1:K), colnames(X)[tied]))
}
newtonMax <- function(lk, q, fixed = integer(0)) {
  # Newton with the exact (analytic) gradient; the Hessian by forward differences of it only steers
  # the steps, so the end point is where the free gradient vanishes (max |g| < 1e-9).
  free <- setdiff(seq_along(q), fixed); l0 <- lk$ll(q)
  if (!is.finite(l0)) return(structure(q, ok = FALSE))
  for (it in 1:300) { g <- lk$gr(q)[free]; if (max(abs(g)) < 1e-9) return(structure(q, ok = TRUE))
    H <- jacobian(function(v) { qq <- q; qq[free] <- v; lk$gr(qq)[free] }, q[free], method = "simple"); H <- (H + t(H)) / 2
    st <- tryCatch(solve(-H, g), error = function(e) g); h <- 1
    repeat { qn <- q; qn[free] <- q[free] + h * st; ln <- lk$ll(qn); if (is.finite(ln) && ln >= l0 - 1e-12) break; h <- h / 2; if (h < 1e-12) return(structure(q, ok = FALSE)) }
    q <- qn; l0 <- ln }
  structure(q, ok = FALSE)
}

out <- list()
for (id in names(mk)) {
  cs <- mk[[id]]; d <- frame(cs); f <- reformulate(cs$terms, "y"); tl <- attr(terms(f), "term.labels")
  X <- model.matrix(f, d)[, -1, drop = FALSE]; asg <- attr(model.matrix(f, d), "assign")[-1]; p <- ncol(X)
  res <- list(id = id, model = list(response = "y", terms = I(cs$terms), factors = cs$factors), data = cs$data,
              counts = num(table(d$y)), columns = I(colnames(X)))
  # Brant
  bh <- brantHand(d, f)
  pm <- polr(f, d, Hess = TRUE)
  pk <- tryCatch({ capture.output(b <- suppressWarnings(brant(pm, by.var = FALSE))); list(rows = rownames(b), statistic = num(b[, 1]), df = num(b[, 2])) }, error = function(e) list(error = conditionMessage(e)))
  pkv <- tryCatch({ capture.output(b <- suppressWarnings(brant(pm, by.var = TRUE))); list(rows = rownames(b), statistic = num(b[, 1]), df = num(b[, 2])) }, error = function(e) list(error = conditionMessage(e)))
  gc <- tryCatch({ capture.output(b <- suppressWarnings(brant.test(pm, global = TRUE))); list(rows = I(c("Omnibus", attr(terms(f), "term.labels"))), statistic = I(num(b$chisq)), df = I(num(b$df))) }, error = function(e) list(error = conditionMessage(e)))
  cr <- tryCatch({ r <- poTest(pm); list(all = r$chisq, columns = I(num(r$chisq.p)), asymmetry = max(abs(r$vcov - t(r$vcov)))) }, error = function(e) list(error = conditionMessage(e)))
  res$brant <- list(hand = bh, brantPackage = pk, brantPackageByVar = pkv, gofcat = gc, car = cr)
  # Likelihood-ratio check: clm nominal effects (each term alone, and all terms), logit
  po <- clm(f, data = d, link = "logit")
  nt <- tryCatch({ r <- suppressWarnings(nominal_test(po)); list(rows = rownames(r), lrt = num(r[, "LRT"]), df = num(r[, "Df"])) }, error = function(e) list(error = conditionMessage(e)))
  lk0 <- cumLik(d, f, seq_len(p), "logit")
  allNom <- tryCatch({ fn <- clm(update(f, . ~ 1), nominal = reformulate(cs$terms), data = d, link = "logit")
    list(logLik = as.numeric(logLik(fn)), lr = 2 * (as.numeric(logLik(fn)) - as.numeric(logLik(po))), df = length(coef(fn)) - length(coef(po)),
         minGap = { q <- newtonMax(lk0, lk0$start(c(po$alpha, -po$beta))); if (isTRUE(attr(q, "ok"))) min(apply(lk0$eta(q), 1, diff)) else NA }) },
    error = function(e) list(error = conditionMessage(e)))
  # per-term crossing check by hand: relaxed fit by Newton from the PO estimate; smallest gap between cuts
  gaps <- sapply(seq_along(tl), function(t) { lk <- cumLik(d, f, which(asg == t), "logit"); q <- tryCatch(newtonMax(lk, lk$start(c(po$alpha, -po$beta))), error = function(e) NULL)
    if (is.null(q) || !isTRUE(attr(q, "ok"))) NA else min(apply(lk$eta(q), 1, diff)) })
  lrHand <- sapply(seq_along(tl), function(t) { lk <- cumLik(d, f, which(asg == t), "logit"); q <- tryCatch(newtonMax(lk, lk$start(c(po$alpha, -po$beta))), error = function(e) NULL)
    if (is.null(q) || !isTRUE(attr(q, "ok"))) NA else 2 * (lk$ll(q) - as.numeric(logLik(po))) })
  res$nominal <- list(poLogLik = as.numeric(logLik(po)), test = nt, all = allNom, termGaps = I(num(gaps)), lrHand = I(num(lrHand)))
  out[[id]] <- res
}

# ---- Profile limits of the partial fit's slopes (95%) ----
# Separately written profile: for each slope, the other parameters maximised by Newton (analytic
# gradient, Hessian by numDeriv jacobian), root of 2 (l_max - l(c)) = qchisq(.95, 1) by uniroot.
profileHand <- function(d, f, relaxTerms, link) {
  X <- model.matrix(f, d); asg <- attr(X, "assign")[-1]; tl <- attr(terms(f), "term.labels")
  rc <- which(asg %in% match(relaxTerms, tl)); lk <- cumLik(d, f, rc, link)
  po <- vglm(f, cumulative(link = paste0(link, "link"), parallel = TRUE), data = d, control = vglm.control(epsilon = 1e-13, maxit = 200))
  q0 <- as.numeric(newtonMax(lk, lk$start(num(coef(po))))); l0 <- lk$ll(q0)
  Hm <- jacobian(lk$gr, q0); se <- sqrt(diag(solve(-(Hm + t(Hm)) / 2))); crit <- qchisq(0.95, 1)
  # held at c: Newton from the nearest solved point; if that fails, walk there in 16 steps
  prof <- function(k, c, from) { qq <- from; qq[k] <- c; r <- newtonMax(lk, qq, fixed = k)
    if (!isTRUE(attr(r, "ok"))) { r <- from; for (s in 1:16) { r[k] <- from[k] + (c - from[k]) * s / 16; r <- newtonMax(lk, r, fixed = k) }
      if (!isTRUE(attr(r, "ok"))) stop("profile refit failed") }
    list(q = as.numeric(r), dev = 2 * (l0 - lk$ll(r))) }
  lims <- lapply((lk$K + 1):length(q0), function(k) {
    side <- function(sg) { from <- q0; c0 <- q0[k]; step <- 1
      repeat { c1 <- q0[k] + sg * step * 2 * se[k]; r1 <- prof(k, c1, from); if (r1$dev > crit) break
        from <- r1$q; c0 <- c1; step <- step * 2; if (step > 64) return(sg * Inf) }
      uniroot(function(c) prof(k, c, from)$dev - crit, sort(c(c0, c1)), tol = 1e-12)$root }
    c(side(-1), side(1)) })
  list(relax = relaxTerms, link = link, names = lk$names[-(1:lk$K)], estimate = -num(q0[-(1:lk$K)]),
       lower = -num(sapply(lims, `[`, 2)), upper = -num(sapply(lims, `[`, 1)), se = num(se[-(1:lk$K)]), logLik = l0,
       minGap = min(apply(lk$eta(q0), 1, diff)))
}
prof <- list(
  c(list(id = "A"), profileHand(frame(mk$A), reformulate(mk$A$terms, "y"), "g", "logit")),
  c(list(id = "A"), profileHand(frame(mk$A), reformulate(mk$A$terms, "y"), "x", "probit")),
  c(list(id = "C"), profileHand(frame(mk$C), reformulate(mk$C$terms, "y"), "w", "logit")))
cat(toJSON(list(source = paste("R", getRversion(), "brant", packageVersion("brant"), "gofcat", packageVersion("gofcat"), "car", packageVersion("car"), "ordinal", packageVersion("ordinal"),
  "VGAM", packageVersion("VGAM"), "numDeriv", packageVersion("numDeriv")), cases = unname(out), profile = prof), digits = I(17), auto_unbox = TRUE, null = "null"))
