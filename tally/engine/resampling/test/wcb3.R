# Makes refs-wcb3-r.json: wild cluster bootstrap references by brute force in base R (numbers only):
# joint (several restrictions) Wald tests, case (regression) weights, and the restricted interval
# for Webb weights at G = 5. Written from the method (Cameron, Gelbach and Miller 2008; Webb 2014;
# Mammen 1993; Roodman et al. 2019 for the joint Wald form), not from any package.
#
# Weighted least squares on the original scale: b = (X'WX)^-1 X'W y, scores X_g'W_g u_g, CR1
# V = G/(G-1) (N-1)/(N-K) A (sum_g sc_g sc_g') A with A = (X'WX)^-1; N and G count rows with
# weight > 0 and the clusters holding one. Unweighted cases use weight 1 everywhere.
# Joint test of R b = r (q rows): W = d'(R V R')^-1 d / q, d = R b - r.
#   WCR: b~ = b - A R'(R A R')^-1 d; y* = X b~ + w_g (y - X b~); W* tests R b* = r.
#   WCU: y* = X b + w_g u; W* tests R b* = R b.
# Every weight vector is a fresh weighted refit (solve of the normal equations), nothing reused.
# P = probability mass of sqrt(W*) > sqrt(W) beyond a relative 1e-9 (ties not counted).
# Restricted interval (scalar c, Webb G = 5 and the weighted cases): for each weight vector the
# refit's c'b* - r and its cluster scores c'A sc*_g are linear in r (y* is linear in r), so they are
# taken from full refits at r = est - se and r = est + se, then checked against full refits at a
# third value (est + 0.37 se) to 1e-9. P(r) then costs no refit; the limit is found by an outward
# scan in steps of se/20 and 100 bisections. Each limit is confirmed by full refits: P at the
# limit -+ 1e-7 se must lie on either side of 1 - level.
# WCU interval: closed form est -+ se a_(k) (1 - 1e-9) as in wcb2.R.
# Run (in test/): Rscript wcb3.R  (R 4.3.3, jsonlite; about 1 minute). Synthetic seeded data only.
library(jsonlite)
TOL <- 1e-9
s5 <- sqrt(5)
POINTS <- list(rademacher = c(-1, 1), webb = c(-sqrt(1.5), -1, -sqrt(0.5), sqrt(0.5), 1, sqrt(1.5)),
               mammen = c((1 - s5) / 2, (1 + s5) / 2))
PROB <- list(rademacher = c(.5, .5), webb = rep(1 / 6, 6), mammen = c((s5 + 1) / (2 * s5), (s5 - 1) / (2 * s5)))

gen <- function(G, seed) { # as wcb2.R
  set.seed(seed)
  size <- sample(3:8, G, replace = TRUE)
  cl <- rep(seq_len(G), size); n <- length(cl)
  tg <- sample(rep(0:1, length.out = G))
  x <- round(rnorm(n), 4)
  y <- 1 + 0.3 * tg[cl] + 0.5 * x + rnorm(G, 0, 0.7)[cl] + rnorm(n, 0, 1 + 0.5 * abs(x))
  list(y = round(y, 4), treat = tg[cl], x = x, cluster = cl)
}
genw <- function(G, seed, dropCluster) { # weights 0.2 to 3 (3 decimals), a few rows 0, one cluster all 0
  d <- gen(G, seed); n <- length(d$y)
  set.seed(seed + 1)
  wt <- round(runif(n, 0.2, 3), 3); wt[sample(n, 3)] <- 0; wt[d$cluster == dropCluster] <- 0
  d$wt <- wt; d
}
design <- function(d) cbind(1, d$treat, d$x)
wfit <- function(X, y, wt) {
  A <- solve(crossprod(X, wt * X)); b <- drop(A %*% crossprod(X, wt * y)); list(b = b, A = A)
}
cr1 <- function(X, y, wt, cl) { # b, A, V (CR1), G, N
  f <- wfit(X, y, wt); u <- y - drop(X %*% f$b); k <- wt > 0
  G <- length(unique(cl[k])); N <- sum(k); K <- ncol(X)
  sc <- rowsum((X * (wt * u))[k, , drop = FALSE], cl[k])
  V <- G / (G - 1) * (N - 1) / (N - K) * f$A %*% crossprod(sc) %*% f$A
  list(b = f$b, A = f$A, V = V, G = G, N = N)
}
wald <- function(o, R, r) { d <- drop(R %*% o$b) - r; drop(t(d) %*% solve(R %*% o$V %*% t(R), d)) / nrow(R) }
wt_of <- function(d) if (is.null(d$wt)) rep(1, length(d$y)) else d$wt
clusters <- function(d) { k <- wt_of(d) > 0; match(d$cluster, unique(d$cluster[k])) } # NA: cluster left out
base_y <- function(d, R, r, type) { # the fit the draws are built on, and the null of the draws
  X <- design(d); wt <- wt_of(d); o <- wfit(X, d$y, wt)
  if (type == "restricted") {
    RA <- R %*% o$A; bt <- o$b - drop(t(RA) %*% solve(RA %*% t(R), drop(R %*% o$b) - r)); r0 <- r
  } else { bt <- o$b; r0 <- drop(R %*% o$b) }
  fit0 <- drop(X %*% bt); list(fit0 = fit0, u = d$y - fit0, r0 = r0)
}
ystar <- function(d, B, w) { g <- clusters(d); ww <- w[g]; ww[is.na(ww)] <- 0; B$fit0 + ww * B$u }
# sqrt(W*) for each weight vector (rows of W)
roots <- function(d, R, r, type, W) {
  X <- design(d); wt <- wt_of(d); B <- base_y(d, R, r, type)
  apply(W, 1, function(w) sqrt(max(wald(cr1(X, ystar(d, B, w), wt, d$cluster), R, B$r0), 0)))
}
mass <- function(a, at, pr) {
  tol <- TOL * pmax(a, at)
  c(gt = sum(pr[a - at > tol]), geq = sum(pr[a - at >= -tol]), ngt = sum(a - at > tol), ngeq = sum(a - at >= -tol))
}
enumW <- function(G, scheme) {
  k <- length(POINTS[[scheme]])
  idx <- as.matrix(expand.grid(rep(list(seq_len(k)), G)))
  list(W = matrix(POINTS[[scheme]][idx], ncol = G), pr = apply(matrix(PROB[[scheme]][idx], ncol = G), 1, prod))
}
joint <- function(d, R, r, type, scheme, e) {
  o <- cr1(design(d), d$y, wt_of(d), d$cluster); W0 <- wald(o, R, r)
  m <- mass(roots(d, R, r, type, e$W), sqrt(W0), e$pr)
  list(R = R, r = r, type = type, weights = scheme, draws = nrow(e$W), G = o$G, N = o$N,
       est = drop(R %*% o$b), wald = W0 * nrow(R), F = W0,
       countGreater = m[["ngt"]], countGreaterOrEqual = m[["ngeq"]], p = m[["gt"]], pTiesCounted = m[["geq"]])
}
# Scalar test with its interval. ci: "none", "wcu" (closed form) or "fast" (restricted, see header).
scalar <- function(d, cc, r, type, scheme, e, level = 0.95) {
  X <- design(d); wt <- wt_of(d); o <- cr1(X, d$y, wt, d$cluster)
  est <- sum(cc * o$b); se <- sqrt(drop(t(cc) %*% o$V %*% cc)); R <- matrix(cc, 1)
  m <- mass(roots(d, R, r, type, e$W), abs(est - r) / se, e$pr)
  res <- list(c = cc, r = r, type = type, weights = scheme, draws = nrow(e$W), G = o$G, N = o$N,
              est = est, se = se, t = (est - r) / se,
              countGreater = m[["ngt"]], countGreaterOrEqual = m[["ngeq"]], p = m[["gt"]], pTiesCounted = m[["geq"]])
  alpha <- 1 - level
  if (type == "unrestricted") {
    a0 <- roots(d, R, est, type, e$W); ord <- order(a0, decreasing = TRUE)
    k <- which(cumsum(e$pr[ord]) > alpha)[1]; h <- se * a0[ord][k] * (1 - TOL)
    res$ci <- c(est - h, est + h); return(res)
  }
  # Restricted: numerator and cluster scores per vector, linear in r, from refits at two values.
  g <- clusters(d); k <- wt > 0; G <- o$G; N <- o$N; K <- ncol(X); f <- G / (G - 1) * (N - 1) / (N - K)
  parts <- function(rr) { # rows: weight vectors; columns: numerator, then G cluster scores
    B <- base_y(d, R, rr, "restricted")
    t(apply(e$W, 1, function(w) {
      ys <- ystar(d, B, w); fw <- wfit(X, ys, wt); u <- ys - drop(X %*% fw$b)
      sc <- rowsum((X * (wt * u))[k, , drop = FALSE], g[k], reorder = TRUE)
      c(sum(cc * fw$b) - rr, drop(sc %*% fw$A %*% cc))
    }))
  }
  ra <- est - se; rb <- est + se; Pa <- parts(ra); Pb <- parts(rb)
  lin <- function(rr) Pa + (rr - ra) / (rb - ra) * (Pb - Pa)
  rc <- est + 0.37 * se; chk <- max(abs(parts(rc) - lin(rc))) / max(abs(Pb))
  stopifnot(chk < 1e-9)
  Pfast <- function(rr) {
    L <- lin(rr); a <- abs(L[, 1]) / sqrt(f * rowSums(L[, -1, drop = FALSE]^2))
    mass(a, abs(est - rr) / se, e$pr)[["gt"]]
  }
  Pfull <- function(rr) mass(roots(d, R, rr, "restricted", e$W), abs(est - rr) / se, e$pr)[["gt"]]
  lim <- function(s) {
    inside <- est
    for (j in 1:2000) { rr <- est + s * j * se / 20; if (Pfast(rr) > alpha) inside <- rr else { outside <- rr; break } }
    for (j in 1:100) { mid <- (inside + outside) / 2; if (Pfast(mid) > alpha) inside <- mid else outside <- mid }
    x <- (inside + outside) / 2
    stopifnot(Pfull(x - s * 1e-7 * se) > alpha, Pfull(x + s * 1e-7 * se) <= alpha) # bracket by full refits
    x
  }
  res$ci <- c(lim(-1), lim(1)); res$linearityCheck <- chk
  res
}

H <- list(list(c = c(0, 1, 0), r = 0), list(c = c(0, 1, 1), r = 0.5))
J <- list(list(R = rbind(c(0, 1, 0), c(0, 0, 1)), r = c(0, 0.5)),
          list(R = rbind(c(0, 1, 0), c(0, 1, 1)), r = c(0.1, 0.5)),
          list(R = diag(3), r = c(1, 0.3, 0.5)))
out <- list(note = "wcb3.R, R 4.3.3, base R weighted refits per weight vector", cases = list())
add <- function(id, d, tests) out$cases[[length(out$cases) + 1]] <<- list(id = id, data = d, tests = tests)
both <- function(f, ...) c(lapply(c("restricted", "unrestricted"), function(ty) f(ty, ...)))

# (a) Joint tests, full enumeration (data as wcb2.R's enumerated cases).
for (cs in list(list(G = 10, seed = 101, w = "rademacher", j = 1:3), list(G = 8, seed = 202, w = "mammen", j = 1:2),
                list(G = 5, seed = 303, w = "webb", j = 1:2))) {
  d <- gen(cs$G, cs$seed); e <- enumW(cs$G, cs$w)
  tests <- list()
  for (jj in cs$j) for (ty in c("restricted", "unrestricted")) tests[[length(tests) + 1]] <- joint(d, J[[jj]]$R, J[[jj]]$r, ty, cs$w, e)
  add(paste0("joint.G", cs$G, ".", cs$w), d, tests)
}
# (c) Restricted interval, Webb, G = 5 (the data of wcb2.R's enum.G5.webb).
d <- gen(5, 303); e <- enumW(5, "webb")
add("ci.G5.webb", d, lapply(H, function(h) scalar(d, h$c, h$r, "restricted", "webb", e)))
# (b) Case weights: scalar (WCR and WCU, with intervals) and joint; zero weights and a cluster left out.
d <- genw(11, 505, 3); e <- enumW(10, "rademacher")
tests <- list()
for (h in H) for (ty in c("restricted", "unrestricted")) tests[[length(tests) + 1]] <- scalar(d, h$c, h$r, ty, "rademacher", e)
for (ty in c("restricted", "unrestricted")) tests[[length(tests) + 1]] <- joint(d, J[[1]]$R, J[[1]]$r, ty, "rademacher", e)
add("wt.G10.rademacher", d, tests)
d <- genw(7, 606, 5); e <- enumW(6, "webb")
add("wt.G6.webb", d, list(scalar(d, H[[1]]$c, H[[1]]$r, "restricted", "webb", e), joint(d, J[[1]]$R, J[[1]]$r, "restricted", "webb", e)))
d <- genw(9, 707, 9); e <- enumW(8, "mammen")
add("wt.G8.mammen", d, list(scalar(d, H[[2]]$c, H[[2]]$r, "unrestricted", "mammen", e), joint(d, J[[2]]$R, J[[2]]$r, "restricted", "mammen", e)))
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, matrix = "rowmajor"), "refs-wcb3-r.json")
