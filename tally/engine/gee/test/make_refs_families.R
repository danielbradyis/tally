# Reference numbers for engine/gee: binomial with trials (successes out of n), the probit and cloglog links, and the
# gamma family (log and inverse links), with exchangeable and independence working correlations, alpha and the
# dispersion estimated, Mancl-DeRouen default variance. Invented data, made here with a fixed seed and stored with the
# numbers in refs-families.json. Run from this folder: Rscript make_refs_families.R
# Three sources per case:
#   baseR   - the Liang-Zeger estimating equation solved here by Fisher scoring, with the moment estimators of
#             NOTES.md (phi = sum e^2 / (N - p); exchangeable alpha = sum of within-cluster products / ((pairs - p) phi)),
#             trials as weights (variance of the proportion phi v(mu) / n), then naive, Liang-Zeger and
#             Mancl-DeRouen covariances, t on G - p, written from the papers;
#   gee     - gee::gee with the same family and link (binomial with trials as cbind(successes, failures));
#   geepack - geeglm with the correlation held at baseR's alpha (corstr "fixed"; geepack's own alpha estimator
#             divides differently), trials as weights on the proportion: coefficients and the Liang-Zeger covariance.
# R, gee and geepack are GPL: numbers only, no code is taken from them.
suppressPackageStartupMessages({ library(geepack); library(gee); library(jsonlite) })
set.seed(20261120)
clusters <- function(G, lo, hi) { m <- sample(lo:hi, G, TRUE); data.frame(id = rep(seq_len(G), m), arm = rep(rep(0:1, length.out = G), m)) }
d1 <- clusters(14, 3, 6); d1$x <- round(rnorm(nrow(d1)), 3); d1$n <- sample(5:20, nrow(d1), TRUE)
u <- rnorm(14, 0, 0.5); d1$y <- rbinom(nrow(d1), d1$n, plogis(-0.4 + 0.7 * d1$arm + 0.5 * d1$x + u[d1$id]))
d2 <- clusters(16, 4, 9); d2$x <- round(rnorm(nrow(d2)), 3)
u <- rnorm(16, 0, 0.4); d2$y <- rbinom(nrow(d2), 1, pnorm(-0.2 + 0.6 * d2$arm + 0.4 * d2$x + u[d2$id]))
d3 <- clusters(15, 3, 7); d3$x <- round(rnorm(nrow(d3)), 3); d3$n <- sample(3:12, nrow(d3), TRUE)
u <- rnorm(15, 0, 0.4); d3$y <- rbinom(nrow(d3), d3$n, 1 - exp(-exp(-1 + 0.5 * d3$arm + 0.3 * d3$x + u[d3$id])))
d4 <- clusters(12, 3, 6); d4$x <- round(rnorm(nrow(d4)), 3)
u <- rnorm(12, 0, 0.3); d4$y <- round(rgamma(nrow(d4), shape = 3, rate = 3 / exp(1 + 0.4 * d4$arm - 0.3 * d4$x + u[d4$id])), 4)
d5 <- clusters(13, 3, 6); d5$x <- round(runif(nrow(d5)), 3)
u <- rnorm(13, 0, 0.2); d5$y <- round(rgamma(nrow(d5), shape = 4, rate = 4 * (0.5 + 0.3 * d5$arm + 0.4 * d5$x) * exp(u[d5$id])), 4)
specs <- list(
  list(id = "trials.logit", d = d1, fam = binomial("logit"), family = "binomial", link = "logit", trials = TRUE),
  list(id = "binary.probit", d = d2, fam = binomial("probit"), family = "binomial", link = "probit", trials = FALSE),
  list(id = "trials.cloglog", d = d3, fam = binomial("cloglog"), family = "binomial", link = "cloglog", trials = TRUE),
  list(id = "gamma.log", d = d4, fam = Gamma("log"), family = "gamma", link = "log", trials = FALSE),
  list(id = "gamma.inverse", d = d5, fam = Gamma("inverse"), family = "gamma", link = "inverse", trials = FALSE))
baseR <- function(d, fam, wt, corstr) {
  X <- model.matrix(~ arm + x, d); N <- nrow(X); p <- ncol(X); y <- d$y / wt
  ids <- split(seq_len(N), d$id); G <- length(ids); pairs <- sum(sapply(ids, function(r) length(r) * (length(r) - 1) / 2))
  state <- function(b, a) { eta <- as.vector(X %*% b); mu <- fam$linkinv(eta); vf <- fam$variance(mu) / wt; dm <- fam$mu.eta(eta)
    e <- (y - mu) / sqrt(vf); phi <- sum(e^2) / (N - p)
    if (is.null(a)) a <- if (corstr == "independence") 0 else sum(sapply(ids, function(r) { s <- sum(e[r]) ^ 2 - sum(e[r]^2); s / 2 })) / ((pairs - p) * phi)
    parts <- lapply(ids, function(r) { k <- length(r); R <- matrix(a, k, k); diag(R) <- 1; A <- diag(sqrt(vf[r]), k)
      list(D = diag(dm[r], k) %*% X[r, , drop = FALSE], Vi = solve(phi * A %*% R %*% A), e = y[r] - mu[r]) })
    Hi <- solve(Reduce(`+`, lapply(parts, function(q) t(q$D) %*% q$Vi %*% q$D)))
    list(a = a, phi = phi, parts = parts, Hi = Hi, U = Reduce(`+`, lapply(parts, function(q) t(q$D) %*% q$Vi %*% q$e))) }
  d$s <- d$y; d$f <- wt - d$y   # glm's fit is only the start
  b <- coef(if (fam$family == "Gamma") glm(y ~ arm + x, data = d, family = fam) else glm(cbind(s, f) ~ arm + x, data = d, family = fam))
  a <- NULL
  for (it in 1:500) { st <- state(b, NULL); step <- as.vector(st$Hi %*% st$U); b <- b + step
    if (max(abs(step) / sqrt(diag(st$Hi))) < 1e-14 && (is.null(a) || abs(st$a - a) < 1e-14)) break; a <- st$a }
  st <- state(b, NULL); Hi <- st$Hi
  meat <- function(md) Reduce(`+`, lapply(st$parts, function(q) { e <- q$e
    if (md) { H <- q$D %*% Hi %*% t(q$D) %*% q$Vi; e <- solve(diag(nrow(H)) - H, e) }
    u <- t(q$D) %*% q$Vi %*% e; u %*% t(u) }))
  md <- Hi %*% meat(TRUE) %*% Hi; lz <- Hi %*% meat(FALSE) %*% Hi; se <- sqrt(diag(md)); df <- G - p
  list(coefficients = unname(b), alpha = st$a, dispersion = st$phi, iterations = it, covNaive = unname(Hi), covLZ = unname(lz), covMD = unname(md),
       se = unname(se), df = df, p = unname(2 * pt(-abs(b / se), df)), lower = unname(b - qt(0.975, df) * se), upper = unname(b + qt(0.975, df) * se))
}
out <- list()
for (s in specs) for (corstr in c("exchangeable", "independence")) {
  d <- s$d; wt <- if (s$trials) d$n else rep(1, nrow(d)); message(s$id, " ", corstr)
  B <- baseR(d, s$fam, wt, corstr)
  fo <- if (s$trials) cbind(y, n - y) ~ arm + x else y ~ arm + x
  invisible(capture.output(gg <- gee(fo, id = id, data = d, family = s$fam, corstr = corstr, maxiter = 200, tol = 1e-13)))
  d$prop <- d$y / wt; d$wt <- wt
  zc <- fixed2Zcor(matrix(B$alpha, 9, 9) + diag(1 - B$alpha, 9), id = d$id, waves = ave(d$id, d$id, FUN = seq_along))
  gp <- geeglm(prop ~ arm + x, id = id, data = d, weights = wt, family = s$fam, corstr = "fixed", zcor = zc, std.err = "san.se",
               control = geese.control(epsilon = 1e-13, maxit = 200))
  out[[length(out) + 1]] <- list(id = paste(s$id, corstr, sep = "."), family = s$family, link = s$link, correlation = corstr, trials = s$trials,
    data = c(list(id = d$id, arm = d$arm, x = d$x, y = d$y), if (s$trials) list(n = d$n)),
    baseR = B,
    gee = list(coefficients = unname(coef(gg)), alpha = if (corstr == "exchangeable") gg$working.correlation[1, 2] else 0, scale = gg$scale,
               robust = unname(gg$robust.variance), naive = unname(gg$naive.variance)),
    geepack = list(coefficients = unname(coef(gp)), covLZ = unname(gp$geese$vbeta)))
}
writeLines(toJSON(list(meta = list(r = R.version.string, geepack = as.character(packageVersion("geepack")), gee = as.character(packageVersion("gee")),
  jsonlite = as.character(packageVersion("jsonlite")), made = "2026-11-19", seed = 20261120), cases = out),
  auto_unbox = TRUE, digits = NA, pretty = FALSE, matrix = "rowmajor"), "refs-families.json")
