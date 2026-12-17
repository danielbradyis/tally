# Reference numbers for covariates on very different scales (repeated-scale.test.mjs). Run from this folder:
#   Rscript make-repeated-scale-refs.R     -> repeated-scale-refs.json
# mmrm 0.3.19 (Apache 2.0) and nlme (GPL: run as a reference only, no code taken). Data: set A of repeated-refs.json plus a covariate z
# simulated here with a fixed seed, stored in the JSON, so the tests need only Node.
suppressMessages({ library(mmrm); library(nlme); library(jsonlite) })
set.seed(20261120)
A <- fromJSON("repeated-refs.json")$sets$A
d <- as.data.frame(A$data, stringsAsFactors = FALSE)
d$z <- round(rnorm(nrow(d), 0, 1), 4)
d$y <- round(d$y + 0.3 * d$z, 4)
d$id <- factor(d$id); d$visit <- factor(d$visit, levels = A$levels); d$arm <- factor(d$arm)
# covariate scales: base alone from 1e-6 to 1e10; then base at 1e10 with z at 1e-6 together
scales <- list(list(base = 1, z = 1), list(base = 1e-6, z = 1), list(base = 1e-3, z = 1), list(base = 1e3, z = 1),
  list(base = 1e8, z = 1), list(base = 1e10, z = 1), list(base = 1e10, z = 1e-6))
fit <- function(st, dd) {
  vi <- varIdent(form = ~ 1 | visit)
  args <- switch(st,
    unstructured = list(correlation = corSymm(form = ~ vi | id), weights = vi),
    ar1 = list(correlation = corAR1(form = ~ vi | id)),
    "compound-symmetry" = list(correlation = corCompSymm(form = ~ 1 | id)))
  g <- do.call(gls, c(list(model = y ~ base + z + arm * visit, data = dd, method = "REML",
    control = glsControl(maxIter = 200, msMaxIter = 200, tolerance = 1e-12)), args))
  list(coefficients = unname(coef(g)), se = unname(sqrt(diag(vcov(g)))), m2logLik = -2 * as.numeric(logLik(g)),
    Sigma = { v <- getVarCov(g, individual = names(which.max(table(dd$id)))); matrix(as.numeric(v), nrow(v)) })
}
# mmrm, polished by a second nlminb run from its own answer (as make-repeated-refs.R); Kenward-Roger linear
mfit <- function(st, dd) {
  term <- switch(st, unstructured = "us(visit | id)", ar1 = "ar1(visit | id)", "compound-symmetry" = "cs(visit | id)")
  f <- as.formula(paste("y ~ base + z + arm * visit +", term))
  a <- mmrm(f, data = dd, control = mmrm_control(method = "Kenward-Roger", vcov = "Kenward-Roger-Linear"))
  m <- mmrm(f, data = dd, control = mmrm_control(method = "Kenward-Roger", vcov = "Kenward-Roger-Linear", start = a$theta_est, optimizer = "nlminb"))
  p <- length(coef(m))
  one <- lapply(seq_len(p), function(j) { l <- numeric(p); l[j] <- 1; r <- df_1d(m, l); list(se = r$se, df = r$df, t = r$t_stat, p = r$p_val) })
  list(coefficients = unname(coef(m)), seUnadj = unname(sqrt(diag(m$beta_vcov))), m2logLik = -2 * as.numeric(logLik(m)),
    Sigma = unname(as.matrix(VarCorr(m))), one = one)
}
cases <- list()
for (s in scales) {
  dd <- d; dd$base <- d$base * s$base; dd$z <- d$z * s$z
  one <- list(scale = s)
  for (st in c("unstructured", "ar1", "compound-symmetry"))
  {
    one[[st]] <- tryCatch(fit(st, dd), error = function(err) { cat(st, s$base, s$z, "gls failed:", conditionMessage(err), "\n"); NULL })
    one[[paste0(st, ":mmrm")]] <- tryCatch(mfit(st, dd), error = function(err) { cat(st, s$base, s$z, "mmrm failed:", conditionMessage(err), "\n"); NULL })
  }
  cases[[length(cases) + 1]] <- one
  cat("scale", s$base, s$z, "done\n")
}
dd <- d; dd$id <- as.character(dd$id); dd$visit <- as.character(dd$visit); dd$arm <- as.character(dd$arm)
out <- list(meta = list(R = R.version.string, mmrm = as.character(packageVersion("mmrm")), TMB = as.character(packageVersion("TMB")), nlme = as.character(packageVersion("nlme"))),
  names = colnames(model.matrix(y ~ base + z + arm * visit, d)), levels = A$levels,
  data = as.list(dd[c("id", "arm", "base", "z", "visit", "y")]), cases = cases)
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, null = "null"), "repeated-scale-refs.json")
