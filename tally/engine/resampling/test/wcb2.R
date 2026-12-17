# Makes refs-wcb2-r.json: wild cluster bootstrap references by brute force in base R (numbers only).
# Written from the method (Cameron, Gelbach and Miller 2008; Webb 2014; Mammen 1993), not from any
# package. Every weight vector builds y* and lm.fit refits it; CR1 as G/(G-1) (N-1)/(N-K).
# WCR: y* = X b~ + w u~ with b~ the fit under c'b = r; t* tests c'b* = r.
# WCU: y* = X b^ + w u^; t* tests c'b* = c'b^.
# P = probability mass of |t*| > |t| with ties (relative 1e-9) not counted, the engine's stated rule.
# WCR interval: outward scan from the estimate in steps of se/20, then 100 bisections, each P(r)
# by full refits. WCU interval: closed form est -+ se a_(k) (1 - 1e-9), a_(k) the |t*| at which
# the mass above first exceeds 1 - level.
# Shared weights: test/wcb2-weights.json (the engine's seeded draws, wcb2-weights-dump.mjs).
# Run: Rscript wcb2.R  (R 4.3.3, jsonlite). Synthetic data from fixed seeds only.
library(jsonlite)
TOL <- 1e-9
s5 <- sqrt(5)
POINTS <- list(rademacher = c(-1, 1), webb = c(-sqrt(1.5), -1, -sqrt(0.5), sqrt(0.5), 1, sqrt(1.5)),
               mammen = c((1 - s5) / 2, (1 + s5) / 2))
PROB <- list(rademacher = c(.5, .5), webb = rep(1 / 6, 6), mammen = c((s5 + 1) / (2 * s5), (s5 - 1) / (2 * s5)))

gen <- function(G, seed) {
  set.seed(seed)
  size <- sample(3:8, G, replace = TRUE)
  cl <- rep(seq_len(G), size); n <- length(cl)
  tg <- sample(rep(0:1, length.out = G))
  x <- round(rnorm(n), 4)
  y <- 1 + 0.3 * tg[cl] + 0.5 * x + rnorm(G, 0, 0.7)[cl] + rnorm(n, 0, 1 + 0.5 * abs(x))
  list(y = round(y, 4), treat = tg[cl], x = x, cluster = cl)
}
cr1t <- function(y, X, cl, cc, r) {
  f <- lm.fit(X, y); b <- f$coefficients; u <- f$residuals
  A <- solve(crossprod(X)); G <- length(unique(cl)); N <- nrow(X); K <- ncol(X)
  q <- rowsum(X * u, cl) %*% (A %*% cc)
  se <- sqrt(G / (G - 1) * (N - 1) / (N - K) * sum(q^2))
  c(t = (sum(cc * b) - r) / se, est = sum(cc * b), se = se)
}
# |t*| for each weight vector (rows of W, one column per cluster)
tstars <- function(d, cc, r, type, W) {
  X <- cbind(1, d$treat, d$x); y <- d$y; cl <- d$cluster
  b <- lm.fit(X, y)$coefficients; A <- solve(crossprod(X)); est <- sum(cc * b)
  if (type == "restricted") {
    Ac <- A %*% cc; bt <- b - Ac * (est - r) / sum(cc * Ac); r0 <- r
  } else { bt <- b; r0 <- est }
  fit0 <- drop(X %*% bt); ut <- y - fit0
  apply(W, 1, function(w) abs(cr1t(fit0 + w[cl] * ut, X, cl, cc, r0)[["t"]]))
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
one <- function(d, cc, r, type, scheme, W, pr, level = 0.95, ci = TRUE) {
  X <- cbind(1, d$treat, d$x); o <- cr1t(d$y, X, d$cluster, cc, r)
  at <- abs(o[["t"]]); a <- tstars(d, cc, r, type, W); m <- mass(a, at, pr)
  res <- list(c = cc, r = r, type = type, weights = scheme, draws = nrow(W), t = o[["t"]], se = o[["se"]], est = o[["est"]],
              countGreater = m[["ngt"]], countGreaterOrEqual = m[["ngeq"]], p = m[["gt"]], pTiesCounted = m[["geq"]])
  if (!ci) return(res)
  alpha <- 1 - level; est <- o[["est"]]; se <- o[["se"]]
  if (type == "unrestricted") {
    a0 <- tstars(d, cc, est, type, W); ord <- order(a0, decreasing = TRUE)
    k <- which(cumsum(pr[ord]) > alpha)[1]; h <- se * a0[ord][k] * (1 - TOL)
    res$ci <- c(est - h, est + h)
  } else {
    P <- function(rr) { at <- abs((est - rr) / se); mass(tstars(d, cc, rr, type, W), at, pr)[["gt"]] }
    lim <- function(s) {
      inside <- est
      for (j in 1:2000) { rr <- est + s * j * se / 20; if (P(rr) > alpha) inside <- rr else { outside <- rr; break } }
      for (j in 1:100) { mid <- (inside + outside) / 2; if (P(mid) > alpha) inside <- mid else outside <- mid }
      (inside + outside) / 2
    }
    res$ci <- c(lim(-1), lim(1))
  }
  res
}
H <- list(list(c = c(0, 1, 0), r = 0), list(c = c(0, 1, 1), r = 0.5))
out <- list(note = "wcb2.R, R 4.3.3, base R refits (lm.fit) per weight vector", cases = list())
add <- function(id, d, tests) out$cases[[length(out$cases) + 1]] <<- list(id = id, data = d, tests = tests)

# Full enumeration: P and interval.
d <- gen(10, 101); e <- enumW(10, "rademacher")
add("enum.G10.rademacher", d, c(lapply(H, function(h) one(d, h$c, h$r, "restricted", "rademacher", e$W, e$pr)),
                                lapply(H, function(h) one(d, h$c, h$r, "unrestricted", "rademacher", e$W, e$pr))))
d <- gen(8, 202); e <- enumW(8, "mammen")
add("enum.G8.mammen", d, c(lapply(H, function(h) one(d, h$c, h$r, "restricted", "mammen", e$W, e$pr)),
                           lapply(H, function(h) one(d, h$c, h$r, "unrestricted", "mammen", e$W, e$pr))))
d <- gen(5, 303); e <- enumW(5, "webb")
add("enum.G5.webb", d, list(one(d, H[[1]]$c, H[[1]]$r, "restricted", "webb", e$W, e$pr, ci = FALSE),
                            one(d, H[[2]]$c, H[[2]]$r, "unrestricted", "webb", e$W, e$pr)))
# Monte Carlo target: exact WCU P with all 4,096 Rademacher vectors (the engine samples 9,999).
d <- gen(12, 404); e <- enumW(12, "rademacher")
add("mc.G12.rademacher", d, list(one(d, H[[1]]$c, H[[1]]$r, "unrestricted", "rademacher", e$W, e$pr, ci = FALSE),
                                 one(d, H[[1]]$c, H[[1]]$r, "restricted", "rademacher", e$W, e$pr, ci = FALSE)))
# Shared weights: the engine's own seeded draws.
sw <- fromJSON("wcb2-weights.json", simplifyVector = FALSE)$cases
for (s in sw) {
  idx <- t(sapply(s$draw, function(z) as.integer(strsplit(z, "")[[1]]) + 1L))
  W <- matrix(POINTS[[s$weights]][idx], ncol = s$G); pr <- rep(1 / nrow(W), nrow(W))
  d <- gen(s$G, s$seed %% 100000)
  tests <- list(one(d, H[[1]]$c, H[[1]]$r, "restricted", s$weights, W, pr, ci = FALSE),
                one(d, H[[2]]$c, H[[2]]$r, "unrestricted", s$weights, W, pr))
  for (j in seq_along(tests)) tests[[j]]$seed <- s$seed
  add(s$id, d, tests)
}
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA), "refs-wcb2-r.json")
