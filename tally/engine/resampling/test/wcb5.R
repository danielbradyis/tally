# Makes refs-wcb5-r.json: the multiway wild cluster bootstrap (MacKinnon, Nielsen and Webb 2021)
# with case weights, fixed effects and three dimensions, by brute force: every weight vector is a
# fresh lm() fit (weights = wt; fixed effects as factor dummies) and the multiway variance is
# sandwich::vcovCL(fit, cluster = d[, dims], type = "HC0", cadjust = TRUE, fix = FALSE) (each term
# G_S/(G_S - 1)) times (N - 1)/(N - K), K given per case (all lm coefficients, or the lm-6 'nested'
# count where a fixed effect nested in a cluster dimension is not counted), then the CGM eigenvalue
# fix on the reported block (the coefficients other than the fixed-effect dummies and the intercept
# when fixed effects are present; robust.mjs's convention). Rows with case weight 0 are dropped
# before fitting (the JavaScript side gets them, with weight 0). Numbers only; written from the
# method, not from fwildclusterboot or boottest (GPL). Same P, tie and interval rules as wcb4.R.
# Run (in test/): Rscript wcb5.R  (R 4.3+, sandwich, jsonlite; several minutes). Synthetic seeded data.
library(sandwich); library(jsonlite)
TOL <- 1e-9
fixV <- function(V) { e <- eigen(V, symmetric = TRUE); if (any(e$values < 0)) V <- e$vectors %*% diag(pmax(e$values, 0), nrow(V)) %*% t(e$vectors); V }

gen <- function(Ga, Gb, Gc, seed, n = 120, zeros = 0) {
  set.seed(seed)
  a <- sample(rep(seq_len(Ga), length.out = n)); b <- sample(rep(seq_len(Gb), length.out = n)); cc <- sample(rep(seq_len(Gc), length.out = n))
  x <- round(rnorm(n), 4); x2 <- round(rnorm(n) + 0.3 * x, 4); z <- round(rnorm(Gb), 4)[b]
  wt <- round(runif(n, 0.3, 3), 3); if (zeros > 0) wt[sample(n, zeros)] <- 0
  y <- 1 + 0.5 * x - 0.3 * x2 + 0.2 * z + rnorm(Ga, 0, 0.7)[a] + rnorm(Gb, 0, 0.7)[b] + rnorm(Gc, 0, 0.5)[cc] + rnorm(n, 0, 1 + 0.4 * abs(x))
  data.frame(y = round(y, 4), x = x, x2 = x2, z = z, wt = wt, a = paste0("a", a), b = paste0("b", b), c = paste0("c", cc), stringsAsFactors = FALSE)
}
enumW <- function(G) { idx <- as.matrix(expand.grid(rep(list(1:2), G))); list(W = matrix(c(-1, 1)[idx], ncol = G), pr = rep(2^-G, 2^G)) }

# A case: S = list(form, wcol (or NULL), dims, block (names of the reported coefficients), Kfun)
fitc <- function(S, d) if (is.null(S$wcol)) lm(S$form, d) else lm(S$form, d, weights = wt)
mvar <- function(S, m, d, fix = S$fix) {
  V <- vcovCL(m, cluster = d[, S$dims], type = "HC0", cadjust = TRUE, fix = FALSE) * (nrow(d) - 1) / (nrow(d) - S$K)
  V <- V[S$block, S$block, drop = FALSE]; if (fix) V <- fixV(V); V
}
full <- function(S, m, v) { o <- setNames(rep(0, length(coef(m))), names(coef(m))); o[S$block] <- v; o }
base <- function(S, d, R, r, type) {
  m <- fitc(S, d); X <- model.matrix(m); b <- coef(m)
  W <- if (is.null(S$wcol)) rep(1, nrow(d)) else d[[S$wcol]]
  A <- solve(crossprod(X, X * W))
  if (type == "restricted") { RA <- R %*% A; bt <- b - drop(t(RA) %*% solve(RA %*% t(R), drop(R %*% b) - r)); r0 <- r }
  else { bt <- b; r0 <- drop(R %*% b) }
  f0 <- drop(X %*% bt); list(f0 = f0, u = d$y - f0, r0 = r0)
}
draw1 <- function(S, d, B, w, g, R, Rb, fix = S$fix) {
  dd <- d; dd$y <- B$f0 + w[g] * B$u; m <- fitc(S, dd); V <- mvar(S, m, dd, fix)
  list(num = drop(R %*% coef(m)) - B$r0, V = Rb %*% V %*% t(Rb), Vraw = if (!fix) V else NULL)
}
stat1 <- function(o) {
  ok <- tryCatch({ chol(o$V); TRUE }, error = function(e) FALSE)
  if (!ok || any(!is.finite(o$V)) || min(eigen(o$V, symmetric = TRUE, only.values = TRUE)$values) <= 1e-12 * max(abs(o$V))) return(Inf)
  sqrt(max(drop(t(o$num) %*% solve(o$V, o$num)), 0))
}
mass <- function(a, at, pr) {
  tol <- TOL * pmax(a, at); gt <- a == Inf | a - at > tol; ge <- a == Inf | a - at >= -tol
  c(gt = sum(pr[gt]), geq = sum(pr[ge]), ngt = sum(gt), ngeq = sum(ge), deg = sum(a == Inf))
}
roots <- function(S, d, R, Rb, r, type, e, g) { B <- base(S, d, R, r, type); apply(e$W, 1, function(w) stat1(draw1(S, d, B, w, g, R, Rb))) }
joint <- function(S, d, Rb, r, type, e, g) {
  m <- fitc(S, d); R <- t(apply(Rb, 1, function(v) full(S, m, v))); V <- mvar(S, m, d)
  dv <- drop(R %*% coef(m)) - r; RVR <- Rb %*% V %*% t(Rb); W0 <- drop(t(dv) %*% solve(RVR, dv))
  mm <- mass(roots(S, d, R, Rb, r, type, e, g), sqrt(W0), e$pr)
  list(kind = "joint", R = Rb, r = r, type = type, draws = nrow(e$W), est = drop(R %*% coef(m)), wald = W0, F = W0 / nrow(Rb),
       countGreater = mm[["ngt"]], countGreaterOrEqual = mm[["ngeq"]], degenerate = mm[["deg"]], p = mm[["gt"]], pTiesCounted = mm[["geq"]])
}
scalar <- function(S, d, cb, r, type, e, g, level = 0.95) {
  m <- fitc(S, d); cc <- full(S, m, cb); R <- matrix(cc, 1); Rb <- matrix(cb, 1); V <- mvar(S, m, d)
  est <- sum(cc * coef(m)); se <- sqrt(drop(Rb %*% V %*% t(Rb)))
  mm <- mass(roots(S, d, R, Rb, r, type, e, g), abs(est - r) / se, e$pr)
  res <- list(kind = "scalar", c = cb, r = r, type = type, draws = nrow(e$W), est = est, se = se, t = (est - r) / se,
              countGreater = mm[["ngt"]], countGreaterOrEqual = mm[["ngeq"]], degenerate = mm[["deg"]], p = mm[["gt"]], pTiesCounted = mm[["geq"]])
  alpha <- 1 - level
  if (type == "unrestricted") {
    a0 <- roots(S, d, R, Rb, est, type, e, g); ord <- order(a0, decreasing = TRUE)
    k <- which(cumsum(e$pr[ord]) > alpha)[1]; h <- se * a0[ord][k] * (1 - TOL); res$ci <- c(est - h, est + h); return(res)
  }
  parts <- function(rr) { B <- base(S, d, R, rr, "restricted"); t(apply(e$W, 1, function(w) {
    o <- draw1(S, d, B, w, g, R, Rb, fix = FALSE); c(o$num, as.vector(o$Vraw)) })) }
  r1 <- est - se; r2 <- est + se; r3 <- est + 0.37 * se
  P1 <- parts(r1); P2 <- parts(r2); P3 <- parts(r3)
  numAt <- function(rr) P1[, 1] + (rr - r1) / (r2 - r1) * (P2[, 1] - P1[, 1])
  rawAt <- function(rr) P1[, -1] * (rr - r2) * (rr - r3) / ((r1 - r2) * (r1 - r3)) +
    P2[, -1] * (rr - r1) * (rr - r3) / ((r2 - r1) * (r2 - r3)) + P3[, -1] * (rr - r1) * (rr - r2) / ((r3 - r1) * (r3 - r2))
  r4 <- est - 2.3 * se; P4 <- parts(r4)
  chk <- max(max(abs(P4[, 1] - numAt(r4))) / max(abs(P4[, 1])), max(abs(P4[, -1] - rawAt(r4))) / max(abs(P4[, -1])))
  stopifnot(chk < 1e-8)
  K <- length(cb)
  varAt <- function(rr) apply(rawAt(rr), 1, function(v) { V <- matrix(v, K); if (S$fix) V <- fixV(V); drop(t(cb) %*% V %*% cb) })
  Pfast <- function(rr) { v <- varAt(rr); a <- ifelse(v > 0, abs(numAt(rr)) / sqrt(pmax(v, 0)), Inf); mass(a, abs(est - rr) / se, e$pr)[["gt"]] }
  Pfull <- function(rr) mass(roots(S, d, R, Rb, rr, "restricted", e, g), abs(est - rr) / se, e$pr)[["gt"]]
  lim <- function(s) {
    inside <- est
    for (j in 1:2000) { rr <- est + s * j * se / 20; if (Pfast(rr) > alpha) inside <- rr else { outside <- rr; break } }
    for (j in 1:100) { mid <- (inside + outside) / 2; if (Pfast(mid) > alpha) inside <- mid else outside <- mid }
    x <- (inside + outside) / 2
    stopifnot(Pfull(x - s * 1e-7 * se) > alpha, Pfull(x + s * 1e-7 * se) <= alpha)
    x
  }
  res$ci <- c(lim(-1), lim(1)); res$linearityCheck <- chk
  res
}

out <- list(note = paste("wcb5.R, R", getRversion(), "sandwich", packageVersion("sandwich"), "vcovCL per weight vector"), cases = list())
run <- function(id, d, S, boot, spec, js) {
  dfit <- if (is.null(S$wcol)) d else d[d[[S$wcol]] > 0, ]
  m <- fitc(S, dfit); S$K <- if (is.numeric(S$Kfun)) S$Kfun else length(coef(m))
  g <- match(dfit[[boot]], unique(dfit[[boot]])); e <- enumW(max(g))
  tests <- lapply(spec, function(s) if (s$kind == "s") scalar(S, dfit, s$c, s$r, s$type, e, g) else joint(S, dfit, s$R, s$r, s$type, e, g))
  out$cases[[length(out$cases) + 1]] <<- list(id = id, data = d, boot = boot, dims = S$dims, K = S$K, fix = S$fix, block = S$block, js = js, tests = tests)
  cat(id, "done\n")
}
Ss <- function(cc, r, type) list(kind = "s", c = cc, r = r, type = type)
Js <- function(R, r, type) list(kind = "j", R = R, r = r, type = type)
B3 <- c("(Intercept)", "x", "z"); B2 <- c("x", "x2")
J3 <- rbind(c(0, 1, 0), c(0, 0, 1)); J2 <- rbind(c(1, 0), c(0, 1))

# W: case weights (five rows weight 0), y ~ x + z, two-way, bootstrap by a then by b.
dW <- gen(9, 12, 7, 501, zeros = 5)
SW <- list(form = y ~ x + z, wcol = "wt", dims = c("a", "b"), block = B3, Kfun = NULL, fix = TRUE)
run("W1.weights.boot-a", dW, SW, "a", list(Ss(c(0, 1, 0), 0, "restricted"), Ss(c(0, 1, 1), 0.5, "unrestricted"), Js(J3, c(0, 0.2), "restricted")),
    list(terms = c("x", "z"), weights = "wt"))
run("W2.weights.boot-b.nofix", dW, modifyList(SW, list(fix = FALSE)), "b", list(Ss(c(0, 1, 0), 0, "restricted")), list(terms = c("x", "z"), weights = "wt"))
# F: fixed effects a and b (dummies), y ~ x + x2 + a + b, clusters a and b. K 'nested' = 3 (x, x2, constant).
dF <- gen(9, 10, 6, 502)
SF <- list(form = y ~ x + x2 + factor(a) + factor(b), wcol = NULL, dims = c("a", "b"), block = B2, Kfun = 3, fix = TRUE)
run("F1.fe-ab.boot-a.nested", dF, SF, "a", list(Ss(c(1, 0), 0, "restricted"), Ss(c(1, 1), -0.2, "unrestricted"), Js(J2, c(0.4, 0), "restricted")),
    list(terms = c("x", "x2", "a", "b"), fixedEffects = c("a", "b"), kCount = "nested"))
# One fixed effect b (dummies), bootstrap by a (b not nested in a), K all coefficients ('full').
SF1 <- list(form = y ~ x + x2 + factor(b), wcol = NULL, dims = c("a", "b"), block = B2, Kfun = NULL, fix = TRUE)
run("F2.fe-b.boot-a.full", dF, SF1, "a", list(Ss(c(1, 0), 0.3, "restricted"), Js(J2, c(0.4, 0), "restricted")),
    list(terms = c("x", "x2", "b"), fixedEffects = c("b"), kCount = "full"))
# Weighted, fixed effects a and b, bootstrap by a (absorbed in the JavaScript test: the projection is needed).
dFW <- gen(8, 10, 6, 503, zeros = 4)
SFW <- list(form = y ~ x + x2 + factor(a) + factor(b), wcol = "wt", dims = c("a", "b"), block = B2, Kfun = 3, fix = TRUE)
run("F3.fe-ab.weights.boot-a.nested", dFW, SFW, "a", list(Ss(c(1, 0), 0, "restricted"), Js(J2, c(0.4, 0), "restricted")),
    list(terms = c("x", "x2", "a", "b"), fixedEffects = c("a", "b"), kCount = "nested", weights = "wt"))
# Three-way: clusters a, b and c, y ~ x + z, bootstrap by c (the fewest clusters).
dT <- gen(11, 12, 8, 504, n = 150)
ST <- list(form = y ~ x + z, wcol = NULL, dims = c("a", "b", "c"), block = B3, Kfun = NULL, fix = TRUE)
run("T1.three-way.boot-c", dT, ST, "c", list(Ss(c(0, 1, 0), 0, "restricted"), Ss(c(0, 1, 0), 0, "unrestricted"), Js(J3, c(0, 0.2), "restricted")),
    list(terms = c("x", "z")))
# Weighted, one fixed effect b absorbed (the exact weighted level-mean projection), bootstrap by a.
SFW1 <- list(form = y ~ x + x2 + factor(b), wcol = "wt", dims = c("a", "b"), block = B2, Kfun = NULL, fix = TRUE)
run("F4.fe-b.weights.boot-a.full", dFW, SFW1, "a", list(Ss(c(1, 0), 0, "restricted"), Js(J2, c(0.4, 0), "restricted")),
    list(terms = c("x", "x2", "b"), fixedEffects = c("b"), kCount = "full", weights = "wt"))
# Fixed effect b with the observed variance of the reported block not positive semi-definite (the
# fix changes it; seed found by search), 6 x 7 clusters, bootstrap by a. Its fixed 2 x 2 block has
# rank 1, so the joint test of both is singular (refused in JavaScript, 'singular-variance').
run("F5.fe-b.observed-fix.boot-a", gen(6, 7, 5, 600, n = 60), SF1, "a", list(Ss(c(1, 0), 0, "restricted"), Ss(c(0, 1), 0, "unrestricted")),
    list(terms = c("x", "x2", "b"), fixedEffects = c("b"), kCount = "full", observedFixed = TRUE))
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, matrix = "rowmajor", dataframe = "columns"), "refs-wcb5-r.json")
