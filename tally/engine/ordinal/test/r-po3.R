# Reference numbers for test/po3.test.mjs (ordinal-6): profile limits of a partial fit's thresholds and
# slopes with the crossing rule, the likelihood-ratio test at zero of each partial slope, predicted
# probabilities of partial fits with delta-method SEs, and Brant cases whose joint covariance is
# singular. Run from tally/engine/ordinal:
#   R_LIBS=/tmp/Rlib Rscript test/r-po3.R > test/r-po3.json
# R 4.3.3 (Ubuntu archive) with ordinal, VGAM, numDeriv, jsonlite (CRAN). References only (ordinal and
# VGAM are GPL); no code from them is in ordinal.mjs. Cases A and C are read from test/r-po2.json (data
# stored there); E1 and E2 are synthetic, generated here from fixed seeds and stored. Hand routes use
# logit P(Y <= j) = a_j + x'b_j: thresholds equal Tally's, slopes are minus Tally's.
suppressMessages({ library(jsonlite); library(ordinal); library(VGAM); library(numDeriv) })
num <- function(v) unname(as.numeric(v))
cut4 <- function(eta, cuts) as.integer(findInterval(eta + rlogis(length(eta)), cuts))
frame <- function(cs) {
  d <- as.data.frame(lapply(cs$data, unlist), stringsAsFactors = FALSE)
  for (k in names(cs$factors)) d[[k]] <- factor(d[[k]], levels = cs$factors[[k]])
  d$y <- factor(d$y, ordered = TRUE); d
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
  list(ll = ll, gr = gr, start = start, K = K, expandB = expandB, nr = nr, X = X, eta = eta,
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

# ---- Profile with the crossing rule: a point whose refit makes cumulative probabilities cross at a
# row of the data is outside the model. Each side doubles outwards from the estimate; when a point
# crosses, the boundary is found by bisection and the side is open if the deviance there is below
# qchisq(.95, 1); otherwise the root lies before the boundary and uniroot finds it.
partialSetup <- function(cs, relaxTerms, link) {
  d <- frame(cs); f <- reformulate(unlist(cs$model$terms), "y")
  X <- model.matrix(f, d); asg <- attr(X, "assign")[-1]; tl <- attr(terms(f), "term.labels")
  rc <- which(asg %in% match(relaxTerms, tl)); lk <- cumLik(d, f, rc, link)
  po <- vglm(f, cumulative(link = paste0(link, "link"), parallel = TRUE), data = d, control = vglm.control(epsilon = 1e-13, maxit = 200))
  q0 <- as.numeric(newtonMax(lk, lk$start(num(coef(po))))); Hm <- jacobian(lk$gr, q0); V <- solve(-(Hm + t(Hm)) / 2)
  list(d = d, f = f, lk = lk, q0 = q0, l0 = lk$ll(q0), V = V, se = sqrt(diag(V)))
}
crossAt <- function(lk, q) any(apply(lk$eta(q), 1, diff) <= 0)
profCross <- function(S) {
  lk <- S$lk; q0 <- S$q0; crit <- qchisq(0.95, 1)
  prof <- function(k, c, from) { qq <- from; qq[k] <- c; r <- newtonMax(lk, qq, fixed = k)
    if (!isTRUE(attr(r, "ok"))) { r <- from; for (s in 1:16) { r[k] <- from[k] + (c - from[k]) * s / 16; r <- newtonMax(lk, r, fixed = k) }
      if (!isTRUE(attr(r, "ok"))) return(list(q = as.numeric(r), dev = NA, cross = TRUE, failed = TRUE)) }
    list(q = as.numeric(r), dev = 2 * (S$l0 - lk$ll(r)), cross = crossAt(lk, r)) }
  side <- function(k, sg) { from <- q0; c0 <- q0[k]; step <- 1
    repeat { c1 <- q0[k] + sg * step * 2 * S$se[k]; r1 <- prof(k, c1, from)
      if (r1$cross) { a <- c0; b <- c1; fa <- from
        for (i in 1:80) { m <- (a + b) / 2; rm <- prof(k, m, fa); if (rm$cross) b <- m else { a <- m; fa <- rm$q }; if (abs(b - a) < 1e-12 * (1 + abs(a))) break }
        dA <- prof(k, a, fa)$dev
        if (dA < crit) return(list(limit = sg * Inf, open = TRUE, boundary = a, devBoundary = dA))
        return(list(limit = uniroot(function(c) prof(k, c, from)$dev - crit, sort(c(c0, a)), tol = 1e-12)$root, open = FALSE)) }
      if (r1$dev > crit) break
      from <- r1$q; c0 <- c1; step <- step * 2; if (step > 64) return(list(limit = sg * Inf, open = TRUE)) }
    list(limit = uniroot(function(c) prof(k, c, from)$dev - crit, sort(c(c0, c1)), tol = 1e-12)$root, open = FALSE) }
  K <- lk$K
  rows <- lapply(seq_along(q0), function(k) {
    lo <- side(k, -1); hi <- side(k, 1); sl <- k > K # slopes change sign
    z <- if (sl) prof(k, 0, q0) else NULL
    list(name = lk$names[k], slope = sl, estimate = if (sl) -q0[k] else q0[k],
         lower = if (sl) -hi$limit else lo$limit, upper = if (sl) -lo$limit else hi$limit,
         lowerOpen = if (sl) hi$open else lo$open, upperOpen = if (sl) lo$open else hi$open,
         boundary = if (sl) I(c(if (isTRUE(hi$open)) -hi$boundary else NA, if (isTRUE(lo$open)) -lo$boundary else NA)) else I(c(if (isTRUE(lo$open)) lo$boundary else NA, if (isTRUE(hi$open)) hi$boundary else NA)),
         lrZero = if (sl && !z$cross) z$dev else NA, zeroCrosses = if (sl) z$cross else NA) })
  rows
}

# ---- Predicted probabilities of a partial fit: delta method on the covariance -H^-1 (H by numDeriv
# jacobian of the analytic gradient), gradients by numDeriv jacobian; given rows and the average. ----
predHand <- function(S, newd) {
  lk <- S$lk; K <- lk$K; Xn <- model.matrix(delete.response(terms(S$f)), newd)[, -1, drop = FALSE]
  probs <- function(q) { e <- sweep(Xn %*% lk$expandB(q), 2, q[1:K], "+"); cum <- cbind(0, plogisOr(e), 1); t(apply(cum, 1, diff)) }
  plogisOr <- if (S$link == "logit") plogis else pnorm
  one <- function(fun) { est <- fun(S$q0); G <- jacobian(fun, S$q0); list(estimate = I(num(est)), se = I(num(sqrt(diag(G %*% S$V %*% t(G)))))) }
  list(rows = lapply(seq_len(nrow(newd)), function(i) one(function(q) probs(q)[i, ])),
       average = one(function(q) colMeans(probs(q))))
}

R2 <- fromJSON("test/r-po2.json", simplifyVector = FALSE)
caseOf <- function(id) { cs <- Filter(function(x) x$id == id, R2$cases)[[1]]; cs$factors <- lapply(cs$model$factors, unlist); cs }
specs <- list(list(id = "A", relax = "g", link = "logit", nominal = ~ g, loc = y ~ x),
              list(id = "A", relax = "x", link = "probit", nominal = ~ x, loc = y ~ g),
              list(id = "C", relax = "w", link = "logit", nominal = ~ w, loc = y ~ x + s + x:s))
profile <- list(); predict <- list()
for (sp in specs) {
  S <- partialSetup(caseOf(sp$id), sp$relax, sp$link); S$link <- sp$link
  profile[[length(profile) + 1]] <- list(id = sp$id, relax = sp$relax, link = sp$link, logLik = S$l0, rows = profCross(S))
  at <- S$d[c(1, 2, 3, 7), , drop = FALSE]
  ph <- predHand(S, S$d); pa <- predHand(S, at)
  # Packages: ordinal::clm with nominal effects (SEs from predict(se.fit = TRUE)) and VGAM vglm with
  # parallel = FALSE for the relaxed term (estimates).
  cl <- tryCatch({ m <- clm(sp$loc, nominal = sp$nominal, data = S$d, link = sp$link, control = clm.control(gradTol = 1e-12, maxIter = 500))
    pr <- predict(m, newdata = at[, setdiff(names(at), "y"), drop = FALSE], type = "prob", se.fit = TRUE)
    list(logLik = as.numeric(logLik(m)), estimate = unname(pr$fit), se = unname(pr$se.fit)) }, error = function(e) list(error = conditionMessage(e)))
  vg <- tryCatch({ fpar <- as.formula(paste("FALSE ~", sp$relax))
    m <- vglm(S$f, cumulative(link = paste0(sp$link, "link"), parallel = fpar), data = S$d, control = vglm.control(epsilon = 1e-13, maxit = 200))
    list(logLik = as.numeric(logLik(m)), estimate = unname(predict(m, newdata = at, type = "response"))) }, error = function(e) list(error = conditionMessage(e)))
  predict[[length(predict) + 1]] <- list(id = sp$id, relax = sp$relax, link = sp$link, atRows = I(c(1, 2, 3, 7)), average = ph$average, rows = pa$rows, clm = cl, vglm = vg)
}

# ---- Brant with a singular joint covariance: x and z nearly equal (z = x + 1e-4 u). E2 (n 30) was
# chosen by a search over seeds 1 to 40 for rows that are not nested and a condition number above 1e11. ----
brantSing <- function(d, f) {
  X1 <- model.matrix(f, d); asg <- attr(X1, "assign"); tl <- attr(terms(f), "term.labels")
  yy <- as.integer(d$y); J <- nlevels(d$y); q <- ncol(X1); p <- q - 1; K <- J - 1
  fits <- lapply(1:K, function(j) { zz <- as.numeric(yy > j); b <- rep(0, q)
    for (it in 1:100) { pr <- plogis(drop(X1 %*% b)); st <- solve(crossprod(X1, X1 * (pr * (1 - pr))), crossprod(X1, zz - pr), tol = 1e-30); b <- b + drop(st); if (max(abs(st)) < 1e-13 * (1 + max(abs(b)))) break }
    list(b = b, pi = plogis(drop(X1 %*% b))) })
  A <- B <- matrix(0, K * q, K * q); ix <- function(j) (j - 1) * q + 1:q
  for (j in 1:K) for (l in 1:K) { pj <- fits[[j]]$pi; pl <- fits[[l]]$pi
    B[ix(j), ix(l)] <- crossprod(X1, X1 * (fits[[max(j, l)]]$pi - pj * pl))
    if (j == l) A[ix(j), ix(j)] <- crossprod(X1, X1 * (pj * (1 - pj))) }
  Ai <- solve(A, tol = 1e-30); V <- Ai %*% B %*% Ai; bb <- unlist(lapply(fits, `[[`, "b"))
  Dm <- function(cols) do.call(rbind, lapply(2:K, function(j) do.call(rbind, lapply(cols, function(c) { r <- rep(0, K * q); r[c + 1] <- 1; r[(j - 1) * q + c + 1] <- -1; r }))))
  test <- function(cols) { D <- Dm(cols); S <- D %*% V %*% t(D); C <- cov2cor((S + t(S)) / 2); ev <- eigen(C, symmetric = TRUE, only.values = TRUE)$values
    dd <- D %*% bb; list(statistic = as.numeric(t(dd) %*% solve(S, dd, tol = 1e-30)), df = nrow(D), condition = max(ev) / min(ev), minEigen = min(ev)) }
  nonNested <- sum(sapply(seq_along(yy), function(i) any(diff(sapply(fits, function(ft) ft$pi[i])) > 0)))
  list(all = test(1:p), terms = lapply(seq_along(tl), function(t) c(term = tl[t], test(which(asg[-1] == t)))), nonNested = nonNested)
}
mkE <- function(seed, n) { set.seed(seed); a <- runif(n, -2, 2); x <- round(a, 6); z <- round(a + 1e-4 * (runif(n) - 0.5), 9)
  y <- cut4(a, c(-1, 0.3, 1.4)); list(data = list(y = y, x = x, z = z), terms = c("x", "z"), factors = list()) }
cases <- list()
for (e in list(list(id = "E1", seed = 61, n = 300), list(id = "E2", seed = 23, n = 30))) {
  cs <- mkE(e$seed, e$n); cs$model <- list(terms = cs$terms); d <- frame(cs)
  cases[[length(cases) + 1]] <- list(id = e$id, model = list(response = "y", terms = I(cs$terms), factors = cs$factors), data = cs$data, brant = brantSing(d, reformulate(cs$terms, "y")))
}
cat(toJSON(list(source = paste("R", getRversion(), "ordinal", packageVersion("ordinal"), "VGAM", packageVersion("VGAM"), "numDeriv", packageVersion("numDeriv")),
  profile = profile, predict = predict, cases = cases), digits = I(17), auto_unbox = TRUE, null = "null", na = "null"))
