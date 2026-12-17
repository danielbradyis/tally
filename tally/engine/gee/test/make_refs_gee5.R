# Reference numbers for engine/gee, round 5: columns on very different scales (the rank test and every solve run on
# unit-length columns). Invented data made here with a fixed seed, stored with the numbers in refs-gee5.json.
# Run from this folder: R_LIBS=/tmp/Rlib Rscript make_refs_gee5.R
# Per scaled case: gee::gee (coefficients, alpha, scale, robust = Liang-Zeger, naive) and geepack::geeglm with the
# correlation held at gee's alpha (coefficients and Liang-Zeger), both on the raw (scaled) data. As a check on R itself
# the script refits on x / k and asserts the back-transformed numbers agree (1e-9), so the stored R numbers are not
# R's own precision limit. Near-aliased and aliased designs store only R's qr() rank (lm's rule, tol 1e-7).
# R, gee and geepack are GPL: numbers only, no code is taken from them.
suppressPackageStartupMessages({ library(geepack); library(gee); library(jsonlite) })
set.seed(20261123)
clusters <- function(G, lo, hi) { m <- sample(lo:hi, G, TRUE); data.frame(id = rep(seq_len(G), m), arm = rep(rep(0:1, length.out = G), m)) }
dg <- clusters(16, 3, 7); dg$x <- round(rnorm(nrow(dg)), 3)
u <- rnorm(16, 0, 0.6); dg$y <- round(1 + 0.8 * dg$arm - 0.5 * dg$x + u[dg$id] + rnorm(nrow(dg)), 4)
db <- clusters(20, 4, 8); db$x <- round(rnorm(nrow(db)), 3)
u <- rnorm(20, 0, 0.5); db$y <- rbinom(nrow(db), 1, plogis(-0.3 + 0.7 * db$arm + 0.6 * db$x + u[db$id]))
dp <- clusters(15, 3, 7); dp$x <- round(rnorm(nrow(dp)), 3)
u <- rnorm(15, 0, 0.4); dp$y <- rpois(nrow(dp), exp(0.6 + 0.4 * dp$arm + 0.3 * dp$x + u[dp$id]))
specs <- list(
  list(id = "gauss.4e8", d = dg, k = 4e8, fam = gaussian(), family = "gaussian", link = "identity", corstr = "exchangeable"),
  list(id = "gauss.1e3", d = dg, k = 1e3, fam = gaussian(), family = "gaussian", link = "identity", corstr = "exchangeable"),
  list(id = "gauss.1e10", d = dg, k = 1e10, fam = gaussian(), family = "gaussian", link = "identity", corstr = "exchangeable"),
  list(id = "binary.4e8", d = db, k = 4e8, fam = binomial(), family = "binomial", link = "logit", corstr = "exchangeable"),
  list(id = "binary.1e5", d = db, k = 1e5, fam = binomial(), family = "binomial", link = "logit", corstr = "exchangeable"),
  list(id = "pois.1e10", d = dp, k = 1e10, fam = poisson(), family = "poisson", link = "log", corstr = "independence"),
  list(id = "pois.1e-6", d = dp, k = 1e-6, fam = poisson(), family = "poisson", link = "log", corstr = "exchangeable"))
fitBoth <- function(d, fam, corstr) {
  invisible(capture.output(gg <- gee(y ~ arm + x, id = id, data = d, family = fam, corstr = corstr, maxiter = 200, tol = 1e-14)))
  a <- if (corstr == "exchangeable") gg$working.correlation[1, 2] else 0
  m <- max(table(d$id))
  zc <- fixed2Zcor(matrix(a, m, m) + diag(1 - a, m), id = d$id, waves = ave(d$id, d$id, FUN = seq_along))
  gp <- geeglm(y ~ arm + x, id = id, data = d, family = fam, corstr = "fixed", zcor = zc, std.err = "san.se",
               control = geese.control(epsilon = 1e-14, maxit = 200))
  list(gee = list(coefficients = unname(coef(gg)), alpha = a, scale = gg$scale,
                  robust = unname(gg$robust.variance), naive = unname(gg$naive.variance)),
       geepack = list(coefficients = unname(coef(gp)), covLZ = unname(gp$geese$vbeta)))
}
rel <- function(a, b) max(abs(a - b) / pmax(abs(b), 1e-300))
out <- list()
for (s in specs) {
  d <- s$d; d$x <- d$x * s$k; message(s$id)
  r <- fitBoth(d, s$fam, s$corstr)
  d1 <- s$d; r1 <- fitBoth(d1, s$fam, s$corstr)   # unit-scale x: the same model, coefficients of x times k
  D <- c(1, 1, 1 / s$k)
  stopifnot(rel(r$gee$coefficients, r1$gee$coefficients * D) < 1e-9, rel(r$geepack$coefficients, r1$geepack$coefficients * D) < 1e-9,
            rel(r$gee$robust, r1$gee$robust * outer(D, D)) < 1e-9, rel(r$geepack$covLZ, r1$geepack$covLZ * outer(D, D)) < 1e-9)
  out[[length(out) + 1]] <- c(list(id = s$id, k = s$k, family = s$family, link = s$link, correlation = s$corstr,
    data = list(id = d$id, arm = d$arm, x = d$x, y = d$y)), r)
}
# Near-aliased and aliased: x3 = x + e |x| r, r the unit residual of z on (1, arm, x), so on unit columns x3's residual is
# about e (1e-6 a decade above lm's 1e-7, 1e-8 a decade below), then x and x3 multiplied by 1e8; and x3 = 2 x exactly.
d <- dg; z <- rnorm(nrow(d)); r <- resid(lm(z ~ arm + x, d)); r <- r / sqrt(sum(r^2))
alias <- list()
for (e in c(1e-6, 1e-8, 0)) for (k in c(1, 1e8)) {
  x3 <- if (e == 0) 2 * d$x else d$x + e * sqrt(sum(d$x^2)) * r
  X <- cbind(1, d$arm, d$x * k, x3 * k)
  alias[[length(alias) + 1]] <- list(e = e, k = k, x = d$x * k, x3 = x3 * k, rRank = qr(X, tol = 1e-7)$rank)
}
writeLines(toJSON(list(meta = list(r = R.version.string, geepack = as.character(packageVersion("geepack")), gee = as.character(packageVersion("gee")),
  jsonlite = as.character(packageVersion("jsonlite")), made = "2026-11-19", seed = 20261123),
  cases = out, alias = list(id = dg$id, arm = dg$arm, y = dg$y, designs = alias)),
  auto_unbox = TRUE, digits = NA, pretty = FALSE, matrix = "rowmajor"), "refs-gee5.json")
