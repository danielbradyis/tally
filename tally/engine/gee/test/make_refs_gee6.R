# Reference numbers for engine/gee, round 6: joint Wald tests on columns scaled 1e-6 to 1e10 (gee.wald works on the
# SE-scaled coefficients). Data: the three unit-scale data sets of refs-gee5.json (seed 20261123), read from that file.
# Run from this folder: R_LIBS=/tmp/Rlib Rscript make_refs_gee6.R
# Per case, on the raw data (arm, x) and on scaled data (arm * 1e-6, x * 1e10): gee::gee gives alpha, geepack::geeglm
# with the correlation held at gee's alpha gives the fit, and aod::wald.test on that fit's Liang-Zeger covariance gives
# W for three hypotheses (rows written for the raw coefficients; on the scaled fit the same rows times the column
# factors). anova.geeglm on the raw fit against the model without arm and x must equal the first (asserted; on the
# scaled fit it stops, its own solve singular), and the scaled fit's W
# must equal the raw fit's (asserted, 1e-8 relative), so the stored numbers are not R's own precision limit.
# R, gee, geepack and aod are GPL: numbers only, no code is taken from them.
suppressPackageStartupMessages({ library(geepack); library(gee); library(aod); library(jsonlite) })
g5 <- fromJSON("refs-gee5.json", simplifyVector = TRUE)
pick <- list(gauss = "gauss.1e3", binary = "binary.1e5", pois = "pois.1e-6")
fams <- list(gaussian = gaussian(), binomial = binomial(), poisson = poisson())
K <- c(1, 1e-6, 1e10)
H <- list(list(L = rbind(c(0, 1, 0), c(0, 0, 1)), rhs = c(0, 0)),
          list(L = rbind(c(1, 1, 0), c(0, 1, -1)), rhs = c(1, 0.5)),
          list(L = rbind(c(1, 2, -3)), rhs = 0.7))
fitOne <- function(d, fam, corstr) {   # zc global: anova.geeglm re-evaluates the fit call there
  dd <<- d
  invisible(capture.output(gg <- gee(y ~ arm + x, id = id, data = d, family = fam, corstr = corstr, maxiter = 200, tol = 1e-14)))
  a <- if (corstr == "exchangeable") gg$working.correlation[1, 2] else 0
  m <- max(table(d$id))
  zc <<- fixed2Zcor(matrix(a, m, m) + diag(1 - a, m), id = d$id, waves = ave(d$id, d$id, FUN = seq_along))
  gp <- geeglm(y ~ arm + x, id = id, data = dd, family = fam, corstr = "fixed", zcor = zc, std.err = "san.se", control = geese.control(epsilon = 1e-14, maxit = 200))
  g0 <- geeglm(y ~ 1, id = id, data = dd, family = fam, corstr = "fixed", zcor = zc, std.err = "san.se", control = geese.control(epsilon = 1e-14, maxit = 200))
  list(gp = gp, g0 = g0, alpha = a)
}
waldOf <- function(gp, h, k) {
  L <- sweep(h$L, 2, k, "*")   # rows for coefficients of columns multiplied by k: L0 b0 = (L0 diag(k)) b
  unname(wald.test(Sigma = gp$geese$vbeta, b = coef(gp), L = L, H0 = h$rhs)$result$chi2["chi2"])
}
rel <- function(a, b) max(abs(a - b) / pmax(abs(b), 1e-300))
out <- list()
for (nm in names(pick)) {
  c5 <- g5$cases[g5$cases$id == pick[[nm]], ]
  d <- data.frame(id = c5$data$id[[1]], arm = c5$data$arm[[1]], x = c5$data$x[[1]] / c5$k, y = c5$data$y[[1]])
  ds <- d; ds$arm <- d$arm * K[2]; ds$x <- d$x * K[3]
  fam <- fams[[c5$family]]
  r0 <- fitOne(d, fam, c5$correlation); rs <- fitOne(ds, fam, c5$correlation)
  w0 <- sapply(H, waldOf, gp = r0$gp, k = c(1, 1, 1)); ws <- sapply(H, waldOf, gp = rs$gp, k = K)
  stopifnot(rel(ws, w0) < 1e-8)
  fitOne(d, fam, c5$correlation)   # puts the raw data and zc back where anova looks
  av <- anova(r0$gp, r0$g0)$X2   # on the raw fit: anova.geeglm on the scaled fit stops (solve: rcond 2e-33)
  stopifnot(rel(av, ws[1]) < 1e-8)
  message(nm, ": W ", paste(signif(ws, 10), collapse = " "), "; scaled vs raw ", signif(rel(ws, w0), 3))
  out[[length(out) + 1]] <- list(id = nm, family = c5$family, link = c5$link, correlation = c5$correlation, k = K,
    data = list(id = ds$id, arm = ds$arm, x = ds$x, y = ds$y), alpha = rs$alpha, coefficients = unname(coef(rs$gp)),
    covLZ = unname(rs$gp$geese$vbeta), clusters = length(unique(ds$id)), wald = ws, anovaX2 = av)
}
writeLines(toJSON(list(meta = list(r = R.version.string, geepack = as.character(packageVersion("geepack")), gee = as.character(packageVersion("gee")),
  aod = as.character(packageVersion("aod")), jsonlite = as.character(packageVersion("jsonlite")), made = "2026-11-19", data = "refs-gee5.json, seed 20261123"),
  hypotheses = lapply(H, function(h) list(rows = h$L, rhs = h$rhs)), cases = out),
  auto_unbox = TRUE, digits = NA, pretty = FALSE, matrix = "rowmajor"), "refs-gee6.json")
