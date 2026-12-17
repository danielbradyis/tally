# Reference numbers for engine/gee, round 3: case (prior) weights, QIC / QICu / CIC (Pan 2001; CIC of Hin and Wang 2009)
# and a fit that needs the safe start and step-halving (gamma, inverse link). Invented data made here with fixed seeds
# and stored with the numbers in refs-gee3.json. Run from this folder: R_LIBS=/tmp/Rlib Rscript make_refs_gee3.R
# Sources per case:
#   baseR   - the Liang-Zeger estimating equation solved by Fisher scoring with the moment estimators of NOTES.md, the
#             prior weights w as R's (variance of row i is phi v(mu) / w_i; with trials, w_i times the trials), naive,
#             Liang-Zeger and Mancl-DeRouen covariances; QIC written from Pan 2001: Q = sum w q(y, mu) / phi,
#             Omega_I = sum D' A^-1 D / phi at the fitted coefficients, CIC = trace(Omega_I V_LZ), QIC = -2Q + 2 CIC,
#             QICu = -2Q + 2p. Step-halving (range only) and the intercept-only start where least squares gives an invalid
#             mean, as the engine;
#   geepack - geeglm with the same prior weights and the correlation held at baseR's alpha (corstr "fixed"): coefficients
#             and the Liang-Zeger covariance; geepack::QIC on the independence fit with the scale held at baseR's phi
#             (there Pan's Omega_I and geepack's coincide; see qicConvention below);
#   gee     - gee::gee has no prior weights, so it checks only the unweighted cases.
# R, gee and geepack are GPL: numbers only, no code is taken from them.
suppressPackageStartupMessages({ library(geepack); library(gee); library(jsonlite) })
set.seed(20261121)
clusters <- function(G, lo, hi) { m <- sample(lo:hi, G, TRUE); data.frame(id = rep(seq_len(G), m), arm = rep(rep(0:1, length.out = G), m)) }
wts <- function(n) round(runif(n, 0.5, 3), 2)
dg <- clusters(14, 3, 7); dg$x <- round(rnorm(nrow(dg)), 3); dg$w <- wts(nrow(dg))
u <- rnorm(14, 0, 0.6); dg$y <- round(1 + 0.8 * dg$arm - 0.5 * dg$x + u[dg$id] + rnorm(nrow(dg)) / sqrt(dg$w), 4)
db <- clusters(18, 4, 8); db$x <- round(rnorm(nrow(db)), 3); db$w <- wts(nrow(db))
u <- rnorm(18, 0, 0.5); db$y <- rbinom(nrow(db), 1, plogis(-0.3 + 0.7 * db$arm + 0.6 * db$x + u[db$id]))
dp <- clusters(15, 3, 7); dp$x <- round(rnorm(nrow(dp)), 3); dp$w <- wts(nrow(dp))
u <- rnorm(15, 0, 0.4); dp$y <- rpois(nrow(dp), exp(0.6 + 0.4 * dp$arm + 0.3 * dp$x + u[dp$id]))
dm <- clusters(13, 3, 6); dm$x <- round(rnorm(nrow(dm)), 3); dm$w <- wts(nrow(dm))
u <- rnorm(13, 0, 0.3); dm$y <- round(rgamma(nrow(dm), shape = 3, rate = 3 / exp(1 + 0.4 * dm$arm - 0.3 * dm$x + u[dm$id])), 4)
dt <- clusters(14, 3, 6); dt$x <- round(rnorm(nrow(dt)), 3); dt$w <- wts(nrow(dt)); dt$n <- sample(4:15, nrow(dt), TRUE)
u <- rnorm(14, 0, 0.5); dt$y <- rbinom(nrow(dt), dt$n, plogis(-0.4 + 0.6 * dt$arm + 0.5 * dt$x + u[dt$id]))
# Gamma with the inverse link where least squares on 1/y gives a fitted 1/mu at or below 0 (searched over seeds from 1).
for (s in 1:1000) { set.seed(s); di <- clusters(12, 3, 6); di$x <- round(runif(nrow(di), 0, 3), 3)
  u <- rnorm(12, 0, 0.2); di$y <- round(rgamma(nrow(di), shape = 2, rate = 2 * (0.05 + 0.4 * di$x) * exp(u[di$id])), 4)
  if (all(di$y > 0) && min(fitted(lm(1 / di$y ~ di$arm + di$x))) <= 0) break }
halvingSeed <- s
specs <- list(
  list(id = "gauss.w", d = dg, fam = gaussian(), family = "gaussian", link = "identity", weights = TRUE),
  list(id = "binary.w", d = db, fam = binomial(), family = "binomial", link = "logit", weights = TRUE),
  list(id = "pois.w", d = dp, fam = poisson(), family = "poisson", link = "log", weights = TRUE),
  list(id = "gamma.w", d = dm, fam = Gamma("log"), family = "gamma", link = "log", weights = TRUE),
  list(id = "trials.w", d = dt, fam = binomial(), family = "binomial", link = "logit", weights = TRUE, trials = TRUE),
  list(id = "gauss.u", d = dg, fam = gaussian(), family = "gaussian", link = "identity", weights = FALSE),
  list(id = "binary.u", d = db, fam = binomial(), family = "binomial", link = "logit", weights = FALSE),
  list(id = "pois.u", d = dp, fam = poisson(), family = "poisson", link = "log", weights = FALSE),
  list(id = "gamma.inverse.halving", d = di, fam = Gamma("inverse"), family = "gamma", link = "inverse", weights = FALSE))
qfun <- function(fam, y, mu) switch(fam$family,
  gaussian = -(y - mu)^2 / 2,
  binomial = ifelse(y == 0, 0, y * log(mu)) + ifelse(y == 1, 0, (1 - y) * log(1 - mu)),
  poisson = ifelse(y == 0, 0, y * log(mu)) - mu,
  Gamma = -y / mu - log(mu))
baseR <- function(d, fam, tr, w, corstr) {
  X <- model.matrix(~ arm + x, d); N <- nrow(X); p <- ncol(X); y <- d$y / tr; wt <- tr * w
  ids <- split(seq_len(N), d$id); G <- length(ids); pairs <- sum(sapply(ids, function(r) length(r) * (length(r) - 1) / 2))
  valid <- function(b) { eta <- as.vector(X %*% b); mu <- fam$linkinv(eta); all(is.finite(mu)) && all(fam$variance(mu) > 0) && fam$valideta(eta) && fam$validmu(mu) }
  state <- function(b) { eta <- as.vector(X %*% b); mu <- fam$linkinv(eta); vf <- fam$variance(mu) / wt; dm <- fam$mu.eta(eta)
    e <- (y - mu) / sqrt(vf); phi <- sum(e^2) / (N - p)
    a <- if (corstr == "independence") 0 else sum(sapply(ids, function(r) (sum(e[r])^2 - sum(e[r]^2)) / 2)) / ((pairs - p) * phi)
    parts <- lapply(ids, function(r) { k <- length(r); R <- matrix(a, k, k); diag(R) <- 1; A <- diag(sqrt(vf[r]), k)
      list(D = diag(dm[r], k) %*% X[r, , drop = FALSE], Vi = solve(phi * A %*% R %*% A), e = y[r] - mu[r]) })
    Hi <- solve(Reduce(`+`, lapply(parts, function(q) t(q$D) %*% q$Vi %*% q$D)))
    list(a = a, phi = phi, parts = parts, Hi = Hi, U = Reduce(`+`, lapply(parts, function(q) t(q$D) %*% q$Vi %*% q$e)),
         mu = mu, vf = vf, dm = dm) }
  z <- fam$linkfun(if (fam$family == "binomial") (wt * y + 0.5) / (wt + 1) else if (fam$family == "poisson") y + 0.5 else y)
  b <- unname(qr.coef(qr(X), z))
  start <- "least squares"
  if (!valid(b)) { b <- c(fam$linkfun(sum(wt * y) / sum(wt)), 0, 0); start <- "intercept" }
  a <- NULL; halvings <- 0
  for (it in 1:500) { st <- state(b); step <- as.vector(st$Hi %*% st$U); h <- 0
    while (!valid(b + step / 2^h)) h <- h + 1
    halvings <- halvings + h; b <- b + step / 2^h
    if (h == 0 && max(abs(step) / sqrt(diag(st$Hi))) < 1e-14 && (is.null(a) || abs(st$a - a) < 1e-14)) break; a <- st$a }
  st <- state(b); Hi <- st$Hi
  meat <- function(md) Reduce(`+`, lapply(st$parts, function(q) { e <- q$e
    if (md) { H <- q$D %*% Hi %*% t(q$D) %*% q$Vi; e <- solve(diag(nrow(H)) - H, e) }
    u <- t(q$D) %*% q$Vi %*% e; u %*% t(u) }))
  md <- Hi %*% meat(TRUE) %*% Hi; lz <- Hi %*% meat(FALSE) %*% Hi; se <- sqrt(diag(md)); df <- G - p
  Q <- sum(wt * qfun(fam, y, st$mu)) / st$phi
  OmegaI <- t(X) %*% diag(st$dm^2 / st$vf) %*% X / st$phi
  cic <- sum(diag(OmegaI %*% lz))
  list(coefficients = unname(b), alpha = st$a, dispersion = st$phi, iterations = it, halvings = halvings, start = start,
       covNaive = unname(Hi), covLZ = unname(lz), covMD = unname(md),
       se = unname(se), df = df, p = unname(2 * pt(-abs(b / se), df)), lower = unname(b - qt(0.975, df) * se), upper = unname(b + qt(0.975, df) * se),
       quasiLikelihood = Q, cic = cic, qic = -2 * Q + 2 * cic, qicu = -2 * Q + 2 * p)
}
out <- list()
for (s in specs) for (corstr in c("exchangeable", "independence")) {
  d <- s$d; tr <- if (isTRUE(s$trials)) d$n else rep(1, nrow(d)); w <- if (s$weights) d$w else rep(1, nrow(d)); message(s$id, " ", corstr)
  B <- tryCatch(baseR(d, s$fam, tr, w, corstr), error = function(e) NULL)
  if (is.null(B)) { message("  base R failed: case left out"); next }
  d$prop <- d$y / tr; d$wt <- tr * w
  zc <- fixed2Zcor(matrix(B$alpha, 9, 9) + diag(1 - B$alpha, 9), id = d$id, waves = ave(d$id, d$id, FUN = seq_along))
  gp <- geeglm(prop ~ arm + x, id = id, data = d, weights = wt, family = s$fam, corstr = "fixed", zcor = zc, std.err = "san.se",
               control = geese.control(epsilon = 1e-13, maxit = 200))
  gpk <- list(coefficients = unname(coef(gp)), covLZ = unname(gp$geese$vbeta))
  if (corstr == "independence") {
    gi <- geeglm(prop ~ arm + x, id = id, data = d, weights = wt, family = s$fam, corstr = "independence", std.err = "san.se",
                 scale.fix = TRUE, scale.value = rep(B$dispersion, nrow(d)), control = geese.control(epsilon = 1e-13, maxit = 200))
    q <- QIC(gi); gpk$qicRaw <- unname(q[c("QIC", "QICu", "Quasi Lik", "CIC")]); gpk$coefficientsIndep <- unname(coef(gi))
  }
  gg <- NULL
  if (!s$weights) { invisible(capture.output(g0 <- gee(y ~ arm + x, id = id, data = d, family = s$fam, corstr = corstr, maxiter = 200, tol = 1e-13)))
    gg <- list(coefficients = unname(coef(g0)), alpha = if (corstr == "exchangeable") g0$working.correlation[1, 2] else 0, scale = g0$scale,
               robust = unname(g0$robust.variance), naive = unname(g0$naive.variance)) }
  out[[length(out) + 1]] <- c(list(id = paste(s$id, corstr, sep = "."), family = s$family, link = s$link, correlation = corstr,
    weights = s$weights, trials = isTRUE(s$trials),
    data = c(list(id = d$id, arm = d$arm, x = d$x, y = d$y), if (s$weights) list(w = d$w), if (isTRUE(s$trials)) list(n = d$n)),
    baseR = B, geepack = gpk), if (!is.null(gg)) list(gee = gg))
}
writeLines(toJSON(list(meta = list(r = R.version.string, geepack = as.character(packageVersion("geepack")), gee = as.character(packageVersion("gee")),
  jsonlite = as.character(packageVersion("jsonlite")), made = "2026-11-19", seed = 20261121, halvingSeed = halvingSeed), cases = out),
  auto_unbox = TRUE, digits = NA, pretty = FALSE, matrix = "rowmajor"), "refs-gee3.json")
