# Makes refs-wcb4-r.json: the multiway (two-way) wild cluster bootstrap (MacKinnon, Nielsen and
# Webb 2021) by brute force: every weight vector is a fresh lm() fit and the multiway variance is
# sandwich::vcovCL(fit, cluster = data[, c("a", "b")], type = "HC1", multi0, fix = TRUE), the lm-5
# convention (CR1 factor G_S/(G_S - 1) (N - 1)/(N - K) on each term; multi0: last term HC0) with the
# CGM eigenvalue fix, which MacKinnon, Nielsen and Webb 2021 apply to every V* (case F: fix = FALSE). Numbers only;
# written from the method, not from fwildclusterboot or boottest.
#
# The bootstrap is clustered by one dimension (column `boot`): one weight per cluster of it.
#   WCR: b~ = b - A c (c'b - r)/(c'A c); y* = X b~ + w u~; t* = (c'b* - r)/se*.
#   WCU: y* = X b + w u; t* = (c'b* - c'b)/se*.
#   Joint (R b = r, q rows): W = d'(R V R')^-1 d / q, restricted b~ by the constrained formula.
# P = probability mass of |t*| > |t| beyond a relative 1e-9 (ties not counted); a draw whose
# variance is 0 (relative 1e-12, after the fix) or not positive definite (joint) counts as exceeding.
# Full enumeration only.
# Restricted interval: per weight vector c'b* - r is linear in r and the raw (fix = FALSE) multiway
# variance matrix is quadratic in r (its scores are linear in r), so they are taken from vcovCL refits
# at three values of r and checked against a fourth (relative 1e-9, stored as `linearityCheck`); the
# fix (fixV, as sandwich's) is applied at each r. Each limit (outward scan, 100 bisections) is then
# confirmed by full refits (vcovCL with the fix) at the limit -+ 1e-7 se.
# WCU interval: closed form est -+ se a_(k) (1 - 1e-9).
# Run (in test/): Rscript wcb4.R  (R 4.3.3, sandwich, jsonlite; a few minutes). Synthetic seeded data.
library(sandwich); library(jsonlite)
TOL <- 1e-9
s5 <- sqrt(5)
POINTS <- list(rademacher = c(-1, 1), webb = c(-sqrt(1.5), -1, -sqrt(0.5), sqrt(0.5), 1, sqrt(1.5)),
               mammen = c((1 - s5) / 2, (1 + s5) / 2))
PROB <- list(rademacher = c(.5, .5), webb = rep(1 / 6, 6), mammen = c((s5 + 1) / (2 * s5), (s5 - 1) / (2 * s5)))

gen2 <- function(Ga, Gb, seed, n = 120) {
  set.seed(seed)
  a <- sample(rep(seq_len(Ga), length.out = n)); b <- sample(rep(seq_len(Gb), length.out = n))
  x <- round(rnorm(n), 4); z <- round(rnorm(Gb), 4)[b]
  y <- 1 + 0.5 * x + 0.2 * z + rnorm(Ga, 0, 0.7)[a] + rnorm(Gb, 0, 0.7)[b] + rnorm(n, 0, 1 + 0.4 * abs(x))
  data.frame(y = round(y, 4), x = x, z = z, a = paste0("a", a), b = paste0("b", b), stringsAsFactors = FALSE)
}
enumW <- function(G, scheme) {
  k <- length(POINTS[[scheme]])
  idx <- as.matrix(expand.grid(rep(list(seq_len(k)), G)))
  list(W = matrix(POINTS[[scheme]][idx], ncol = G), pr = apply(matrix(PROB[[scheme]][idx], ncol = G), 1, prod))
}
FORM <- y ~ x + z
mv <- function(m, multi0, d, fix = FIX) vcovCL(m, cluster = d[, c("a", "b")], type = "HC1", multi0 = multi0, fix = fix)
FIX <- TRUE
# CGM 2011 fix as sandwich applies it (fix = TRUE): negative eigenvalues set to 0
fixV <- function(V) { e <- eigen(V, symmetric = TRUE); if (any(e$values < 0)) V <- e$vectors %*% diag(pmax(e$values, 0), nrow(V)) %*% t(e$vectors); V }
base <- function(d, R, r, type) {
  m <- lm(FORM, d); X <- model.matrix(m); b <- coef(m); A <- solve(crossprod(X))
  if (type == "restricted") { RA <- R %*% A; bt <- b - drop(t(RA) %*% solve(RA %*% t(R), drop(R %*% b) - r)); r0 <- r }
  else { bt <- b; r0 <- drop(R %*% b) }
  f0 <- drop(X %*% bt); list(f0 = f0, u = d$y - f0, r0 = r0)
}
# per weight vector: numerator R b* - r0 (q) and R V* R' (q by q), as a list
draw1 <- function(d, B, w, g, R, multi0) {
  dd <- d; dd$y <- B$f0 + w[g] * B$u
  m <- lm(FORM, dd); V <- mv(m, multi0, dd)
  list(num = drop(R %*% coef(m)) - B$r0, V = R %*% V %*% t(R))
}
stat1 <- function(o) { # sqrt(W*) (or |t*|); -Inf flags a degenerate draw
  ok <- tryCatch({ ch <- chol(o$V); TRUE }, error = function(e) FALSE)
  if (!ok || any(!is.finite(o$V)) || min(eigen(o$V, symmetric = TRUE, only.values = TRUE)$values) <= 1e-12 * max(abs(o$V))) return(Inf)
  sqrt(max(drop(t(o$num) %*% solve(o$V, o$num)), 0))
}
mass <- function(a, at, pr) {
  tol <- TOL * pmax(a, at); gt <- a == Inf | a - at > tol; ge <- a == Inf | a - at >= -tol
  c(gt = sum(pr[gt]), geq = sum(pr[ge]), ngt = sum(gt), ngeq = sum(ge), deg = sum(a == Inf))
}
observed <- function(d, multi0) { m <- lm(FORM, d); list(b = coef(m), V = mv(m, multi0, d), N = nrow(d), K = length(coef(m))) }
roots <- function(d, R, r, type, e, g, multi0) {
  B <- base(d, R, r, type); apply(e$W, 1, function(w) stat1(draw1(d, B, w, g, R, multi0)))
}
joint <- function(d, R, r, type, scheme, e, g, multi0) {
  o <- observed(d, multi0); dv <- drop(R %*% o$b) - r; RVR <- R %*% o$V %*% t(R)
  W0 <- drop(t(dv) %*% solve(RVR, dv)) / nrow(R)
  m <- mass(roots(d, R, r, type, e, g, multi0), sqrt(W0 * nrow(R)), e$pr)
  list(kind = "joint", R = R, r = r, type = type, weights = scheme, draws = nrow(e$W),
       est = drop(R %*% o$b), vcov = RVR, wald = W0 * nrow(R), F = W0,
       countGreater = m[["ngt"]], countGreaterOrEqual = m[["ngeq"]], degenerate = m[["deg"]], p = m[["gt"]], pTiesCounted = m[["geq"]])
}
scalar <- function(d, cc, r, type, scheme, e, g, multi0, level = 0.95) {
  o <- observed(d, multi0); R <- matrix(cc, 1)
  est <- sum(cc * o$b); se <- sqrt(drop(R %*% o$V %*% t(R)))
  m <- mass(roots(d, R, r, type, e, g, multi0), abs(est - r) / se, e$pr)
  res <- list(kind = "scalar", c = cc, r = r, type = type, weights = scheme, draws = nrow(e$W),
              est = est, se = se, t = (est - r) / se,
              countGreater = m[["ngt"]], countGreaterOrEqual = m[["ngeq"]], degenerate = m[["deg"]], p = m[["gt"]], pTiesCounted = m[["geq"]])
  alpha <- 1 - level
  if (type == "unrestricted") {
    a0 <- roots(d, R, est, type, e, g, multi0); ord <- order(a0, decreasing = TRUE)
    k <- which(cumsum(e$pr[ord]) > alpha)[1]; h <- se * a0[ord][k] * (1 - TOL)
    res$ci <- c(est - h, est + h); return(res)
  }
  parts <- function(rr) { B <- base(d, R, rr, "restricted"); t(apply(e$W, 1, function(w) {
    dd <- d; dd$y <- B$f0 + w[g] * B$u; m <- lm(FORM, dd)
    c(sum(cc * coef(m)) - rr, as.vector(mv(m, multi0, dd, fix = FALSE))) })) }
  r1 <- est - se; r2 <- est + se; r3 <- est + 0.37 * se
  P1 <- parts(r1); P2 <- parts(r2); P3 <- parts(r3)
  # numerator linear (r1, r2); variance quadratic through (r1, r2, r3) by Lagrange
  numAt <- function(rr) P1[, 1] + (rr - r1) / (r2 - r1) * (P2[, 1] - P1[, 1])
  # raw (unfixed) V entries: quadratic in r, Lagrange through r1, r2, r3
  rawAt <- function(rr) P1[, -1] * (rr - r2) * (rr - r3) / ((r1 - r2) * (r1 - r3)) +
    P2[, -1] * (rr - r1) * (rr - r3) / ((r2 - r1) * (r2 - r3)) + P3[, -1] * (rr - r1) * (rr - r2) / ((r3 - r1) * (r3 - r2))
  r4 <- est - 2.3 * se; P4 <- parts(r4)
  chk <- max(max(abs(P4[, 1] - numAt(r4))) / max(abs(P4[, 1])), max(abs(P4[, -1] - rawAt(r4))) / max(abs(P4[, -1])))
  stopifnot(chk < 1e-9)
  K <- length(cc)
  varAt <- function(rr) { Vr <- rawAt(rr); apply(Vr, 1, function(v) { V <- matrix(v, K); if (FIX) V <- fixV(V); drop(t(cc) %*% V %*% cc) }) }
  Pfast <- function(rr) { v <- varAt(rr); a <- ifelse(v > 0, abs(numAt(rr)) / sqrt(pmax(v, 0)), Inf); mass(a, abs(est - rr) / se, e$pr)[["gt"]] }
  Pfull <- function(rr) mass(roots(d, R, rr, "restricted", e, g, multi0), abs(est - rr) / se, e$pr)[["gt"]]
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

H1 <- list(c = c(0, 1, 0), r = 0); H2 <- list(c = c(0, 1, 1), r = 0.5)
J1 <- list(R = rbind(c(0, 1, 0), c(0, 0, 1)), r = c(0, 0.2))
out <- list(note = paste("wcb4.R, R", getRversion(), "sandwich", packageVersion("sandwich"), "vcovCL per weight vector"), cases = list())
add <- function(id, d, boot, multi0, tests) out$cases[[length(out$cases) + 1]] <<- list(id = id, data = d, boot = boot, multi0 = multi0, fix = FIX, tests = tests)
run <- function(id, d, boot, scheme, multi0, spec) {
  g <- match(d[[boot]], unique(d[[boot]])); e <- enumW(max(g), scheme)
  tests <- lapply(spec, function(s) if (s$kind == "s") scalar(d, s$h$c, s$h$r, s$type, scheme, e, g, multi0)
                  else joint(d, s$j$R, s$j$r, s$type, scheme, e, g, multi0))
  add(id, d, boot, multi0, tests); cat(id, "done\n")
}
S <- function(h, type) list(kind = "s", h = h, type = type)
Jt <- function(j, type) list(kind = "j", j = j, type = type)

dA <- gen2(10, 14, 401)
run("A.rademacher.boot-a", dA, "a", "rademacher", FALSE,
    list(S(H1, "restricted"), S(H1, "unrestricted"), S(H2, "restricted"), Jt(J1, "restricted"), Jt(J1, "unrestricted")))
run("B.rademacher.multi0", dA, "a", "rademacher", TRUE, list(S(H1, "restricted"), Jt(J1, "restricted")))
run("C.webb.G5", gen2(5, 9, 402), "a", "webb", FALSE, list(S(H1, "restricted"), Jt(J1, "unrestricted")))
run("D.mammen.G8", gen2(8, 11, 403), "a", "mammen", FALSE, list(S(H2, "unrestricted"), S(H2, "restricted"), Jt(J1, "restricted")))
FIX <- FALSE
run("F.rademacher.nofix", dA, "a", "rademacher", FALSE, list(S(H1, "restricted"), Jt(J1, "restricted")))
FIX <- TRUE
run("E.rademacher.boot-max", gen2(6, 11, 404), "b", "rademacher", FALSE, list(S(H1, "restricted"), Jt(J1, "restricted")))
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, matrix = "rowmajor", dataframe = "columns"), "refs-wcb4-r.json")
