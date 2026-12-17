# Reference numbers for engine/gee round 4: the Fay-Graubard (2001) bias-corrected sandwich with its df, and the
# average of Kauermann-Carroll and Mancl-DeRouen (Ford and Westgate 2017). Invented data from a fixed seed, stored
# with the numbers in refs-gee4.json. Run from this folder: R_LIBS=/tmp/Rlib Rscript make_refs_gee4.R
# Sources per case:
#   baseR   - the estimating equation solved by Fisher scoring with the engine's moment rules (NOTES.md), then the
#             covariances written from the papers in the unwhitened form: MD (I - H_ii)^-1, KC the principal root of
#             (I - H_ii)^-1 (through the symmetric form Vi^-1/2 D Hi D' Vi^-1/2), KCMD = (KC + MD) / 2, FG with
#             H_i = diag{(1 - min(b, [Omega_i V_m]_jj))^-1/2}, and FG's d-tilde (corrected pieces) for each
#             coefficient (b = 0.75, the default, and 0.1, which binds), built from the explicit pK x pK block matrices of Fay and Graubard's eq. 5;
#   gee     - gee::gee (coefficients, alpha, scale);
#   saws    - saws::saws(geeUOmega(gee fit), method "d5", bound b): FG covariance and df per coefficient;
#   geesmv  - GEE.var.fg, GEE.var.kc, GEE.var.md: variances (diagonal only). Its Gaussian branch uses the full-size
#             working correlation for every cluster, so it is run on Gaussian data only with equal cluster sizes.
# R, gee, saws and geesmv are GPL: numbers only, no code is taken from them.
suppressPackageStartupMessages({ library(gee); library(saws); library(geesmv); library(jsonlite) })
set.seed(20261122)
mk <- function(G, lo, hi) { m <- if (lo == hi) rep(lo, G) else sample(lo:hi, G, TRUE)
  d <- data.frame(id = rep(seq_len(G), m), arm = rep(rep(0:1, length.out = G), m)); d$x <- round(rnorm(nrow(d)), 3); d }
sim <- function(d, fam) { u <- rnorm(max(d$id), 0, 0.5)[d$id]; eta <- 0.3 + 0.5 * d$arm + 0.4 * d$x + u
  switch(fam, gaussian = round(eta + rnorm(nrow(d)), 4), binomial = rbinom(nrow(d), 1, plogis(eta - 0.3)), poisson = rpois(nrow(d), exp(eta))) }
specs <- list(list(id = "gauss.exch.G8.unequal", G = 8, lo = 2, hi = 12, fam = "gaussian", cor = "exchangeable"),
  list(id = "gauss.ind.G12.equal", G = 12, lo = 5, hi = 5, fam = "gaussian", cor = "independence"),
  list(id = "gauss.exch.G20.equal", G = 20, lo = 4, hi = 4, fam = "gaussian", cor = "exchangeable"),
  list(id = "binom.exch.G16.unequal", G = 16, lo = 3, hi = 15, fam = "binomial", cor = "exchangeable"),
  list(id = "binom.ind.G24.unequal", G = 24, lo = 2, hi = 8, fam = "binomial", cor = "independence"),
  list(id = "pois.exch.G40.unequal", G = 40, lo = 1, hi = 9, fam = "poisson", cor = "exchangeable"),
  list(id = "pois.ind.G10.unequal", G = 10, lo = 3, hi = 10, fam = "poisson", cor = "independence"),
  list(id = "gauss.exch.G8.leverage", G = 8, lo = 3, hi = 6, fam = "gaussian", cor = "exchangeable", lever = TRUE))
blkdiag <- function(L) { n <- sum(sapply(L, nrow)); M <- matrix(0, n, n); o <- 0
  for (B in L) { k <- nrow(B); M[o + 1:k, o + 1:k] <- B; o <- o + k }; M }
symroot <- function(S, pw) { e <- eigen((S + t(S)) / 2, symmetric = TRUE); e$vectors %*% diag(e$values^pw, nrow(S)) %*% t(e$vectors) }
baseR <- function(d, famname, corstr, b) {
  fam <- switch(famname, gaussian = gaussian(), binomial = binomial(), poisson = poisson())
  X <- model.matrix(~ arm + x, d); N <- nrow(X); p <- ncol(X); y <- d$y
  ids <- split(seq_len(N), d$id); G <- length(ids); pairs <- sum(sapply(ids, function(r) length(r) * (length(r) - 1) / 2))
  state <- function(bt) { eta <- as.vector(X %*% bt); mu <- fam$linkinv(eta); vf <- fam$variance(mu); dm <- fam$mu.eta(eta)
    e <- (y - mu) / sqrt(vf); phi <- sum(e^2) / (N - p)
    a <- if (corstr == "independence") 0 else sum(sapply(ids, function(r) (sum(e[r])^2 - sum(e[r]^2)) / 2)) / ((pairs - p) * phi)
    parts <- lapply(ids, function(r) { k <- length(r); R <- matrix(a, k, k); diag(R) <- 1; A <- diag(sqrt(vf[r]), k); V <- phi * A %*% R %*% A
      list(D = diag(dm[r], k) %*% X[r, , drop = FALSE], V = V, Vi = solve(V), e = y[r] - mu[r]) })
    Hi <- solve(Reduce(`+`, lapply(parts, function(q) t(q$D) %*% q$Vi %*% q$D)))
    list(a = a, phi = phi, parts = parts, Hi = Hi, U = Reduce(`+`, lapply(parts, function(q) t(q$D) %*% q$Vi %*% q$e))) }
  bt <- coef(glm(y ~ arm + x, data = d, family = fam)); ap <- NULL
  for (it in 1:500) { st <- state(bt); step <- as.vector(st$Hi %*% st$U); bt <- bt + step
    if (max(abs(step) / sqrt(diag(st$Hi))) < 1e-14 && (is.null(ap) || abs(st$a - ap) < 1e-14)) break; ap <- st$a }
  st <- state(bt); Vm <- st$Hi
  U <- lapply(st$parts, function(q) t(q$D) %*% q$Vi %*% q$e)
  meat <- function(adj) Reduce(`+`, lapply(st$parts, function(q) { Vh <- symroot(q$V, 0.5); Vhi <- symroot(q$V, -0.5)
    S <- Vhi %*% q$D %*% Vm %*% t(q$D) %*% Vhi; e <- Vh %*% symroot(diag(nrow(S)) - S, adj) %*% Vhi %*% q$e
    u <- t(q$D) %*% q$Vi %*% e; u %*% t(u) }))
  MD <- Vm %*% meat(-1) %*% Vm; KC <- Vm %*% meat(-0.5) %*% Vm; LZ <- Vm %*% meat(0) %*% Vm
  Om <- lapply(st$parts, function(q) t(q$D) %*% q$Vi %*% q$D)
  Hd <- lapply(Om, function(O) diag((1 - pmin(b, diag(O %*% Vm)))^-0.5, p))
  HU <- mapply(function(H, u) H %*% u, Hd, U, SIMPLIFY = FALSE)
  FG <- Vm %*% Reduce(`+`, lapply(HU, function(v) v %*% t(v))) %*% Vm
  # Fay and Graubard eq. 5, d-tilde with the corrected pieces, explicit block matrices.
  OmT <- Reduce(`+`, Om); Ft <- do.call(cbind, rep(list(diag(p)), G)); Omh <- do.call(rbind, Om)
  Gm <- diag(p * G) - Omh %*% Vm %*% Ft
  PsiHat <- Reduce(`+`, lapply(HU, function(v) v %*% t(v)))
  dfFG <- sapply(seq_len(p), function(j) { cc <- diag(p)[, j, drop = FALSE]
    M <- blkdiag(lapply(Hd, function(H) H %*% Vm %*% cc %*% t(cc) %*% Vm %*% H))
    w <- sapply(seq_len(G), function(i) as.numeric(t(cc) %*% (solve(OmT - Om[[i]]) - Vm) %*% cc))
    Psi <- blkdiag(lapply(w, function(wi) wi / sum(w) * PsiHat)); B1 <- t(Gm) %*% M %*% Gm; PB <- Psi %*% B1
    sum(diag(PB))^2 / sum(diag(PB %*% PB)) })
  pv <- function(V, df) { se <- sqrt(diag(V)); list(se = unname(se), p = unname(2 * pt(-abs(bt / se), df)),
    lower = unname(bt - qt(0.975, df) * se), upper = unname(bt + qt(0.975, df) * se)) }
  KCMD <- (KC + MD) / 2; sz <- sapply(ids, length)
  list(coefficients = unname(bt), alpha = st$a, dispersion = st$phi, covLZ = unname(LZ), covMD = unname(MD), covKC = unname(KC),
       covKCMD = unname(KCMD), covFG = unname(FG), dfFG = dfFG, fg = pv(FG, dfFG), kcmd = pv(KCMD, G - p), df = G - p,
       clusterSizeCV = sd(sz) / mean(sz))
}
out <- list()
for (s in specs) {
  d <- mk(s$G, s$lo, s$hi); if (isTRUE(s$lever)) d$x[d$id == 1] <- d$x[d$id == 1] * 8   # one cluster dominates x: the bound binds
  d$y <- sim(d, s$fam); message(s$id)
  for (b in c(0.75, 0.1)) {
    B <- baseR(d, s$fam, s$cor, b)
    invisible(capture.output(g <- gee(y ~ arm + x, id = id, data = d, family = s$fam, corstr = s$cor, maxiter = 200, tol = 1e-13)))
    sw <- saws(geeUOmega(g), method = "d5", bound = b)
    useSmv <- s$fam != "gaussian" || s$lo == s$hi
    smv <- if (useSmv) invisible(capture.output(r <- list(fg = GEE.var.fg(y ~ arm + x, id = "id", data = d, family = s$fam, corstr = s$cor, b = b)$cov.beta,
      kc = GEE.var.kc(y ~ arm + x, id = "id", data = d, family = s$fam, corstr = s$cor)$cov.beta,
      md = GEE.var.md(y ~ arm + x, id = "id", data = d, family = s$fam, corstr = s$cor)$cov.beta)))
    out[[length(out) + 1]] <- list(id = paste0(s$id, ".b", b), family = s$fam, correlation = s$cor, fgBound = b,
      data = list(id = d$id, arm = d$arm, x = d$x, y = d$y), baseR = B,
      gee = list(coefficients = unname(coef(g)), alpha = if (s$cor == "exchangeable") g$working.correlation[1, 2] else 0, scale = g$scale),
      saws = list(covFG = unname(sw$V), dfFG = unname(as.vector(sw$df))),
      geesmv = if (useSmv) list(varFG = unname(r$fg), varKC = unname(r$kc), varMD = unname(r$md)) else NULL)
  }
}
writeLines(toJSON(list(meta = list(r = R.version.string, gee = as.character(packageVersion("gee")), saws = as.character(packageVersion("saws")),
  geesmv = as.character(packageVersion("geesmv")), jsonlite = as.character(packageVersion("jsonlite")), made = "2026-11-19", seed = 20261122), cases = out),
  auto_unbox = TRUE, digits = NA, pretty = FALSE, matrix = "rowmajor", null = "null"), "refs-gee4.json")
