# Reference numbers for repeated.mjs (covariance patterns, REML, Kenward-Roger). Run from this folder:
#   Rscript make-repeated-refs.R     -> repeated-refs.json
# R 4.3.3, mmrm (Apache 2.0) and nlme (GPL: run as a reference only, no code taken). The data are
# simulated here with a fixed seed and stored in the JSON, so the tests need only Node.
suppressMessages({ library(mmrm); library(nlme); library(jsonlite) })
set.seed(20261119)

sim <- function(nsub, times, miss) {
  T <- length(times)
  S <- outer(seq_len(T), seq_len(T), function(i, j) 0.6^abs(i - j)) * outer(1 + 0.3 * seq_len(T), 1 + 0.3 * seq_len(T))
  S <- S + diag(0.2 * seq_len(T))
  Lc <- t(chol(S))
  rows <- list()
  for (s in seq_len(nsub)) {
    arm <- if (s %% 2) "A" else "B"; base <- round(rnorm(1, 10, 2), 3)
    e <- as.vector(Lc %*% rnorm(T))
    y <- 5 + 0.4 * base + (arm == "B") * 0.5 * seq_len(T) + 0.3 * seq_len(T) + e
    keep <- c(TRUE, runif(T - 1) > miss)
    for (v in which(keep)) rows[[length(rows) + 1]] <- data.frame(id = sprintf("S%02d", s), arm = arm, base = base,
      visit = sprintf("V%d", v), vi = v, t = times[v], y = round(y[v], 4))
  }
  d <- do.call(rbind, rows)
  d$id <- factor(d$id); d$visit <- factor(d$visit, levels = sprintf("V%d", seq_len(T))); d$arm <- factor(d$arm)
  d
}
sets <- list(
  A = list(data = sim(60, c(1, 2, 4, 7), 0.15), rhs = "base + arm * visit"),
  B = list(data = sim(30, c(0, 1, 2, 3, 5, 8), 0.1), rhs = "arm + visit"),
  C = list(data = local({ # weekly body weight: subject SD 15, noise SD 0.5, so visit correlations near 0.999
    d <- sim(40, c(1, 2, 3, 4, 5), 0.1); b <- rnorm(nlevels(d$id), 0, 15)
    d$y <- round(300 + b[as.integer(d$id)] + 5 * d$vi + (d$arm == "B") * 2 + rnorm(nrow(d), 0, 0.5), 4); d }), rhs = "arm + visit")
)
structs <- c(unstructured = "us", toeplitz = "toep", "toeplitz-heterogeneous" = "toeph", ar1 = "ar1",
  "ar1-heterogeneous" = "ar1h", "compound-symmetry" = "cs", "compound-symmetry-heterogeneous" = "csh", exponential = "sp_exp")
nlmeFit <- function(st, f, d, method) {
  vi <- varIdent(form = ~ 1 | visit)
  args <- switch(st,
    unstructured = list(correlation = corSymm(form = ~ vi | id), weights = vi),
    ar1 = list(correlation = corAR1(form = ~ vi | id)),
    "ar1-heterogeneous" = list(correlation = corAR1(form = ~ vi | id), weights = vi),
    "compound-symmetry" = list(correlation = corCompSymm(form = ~ 1 | id)),
    "compound-symmetry-heterogeneous" = list(correlation = corCompSymm(form = ~ 1 | id), weights = vi),
    exponential = list(correlation = corExp(form = ~ t | id)),
    NULL)
  if (is.null(args)) return(NULL)
  g <- do.call(gls, c(list(model = f, data = d, method = method, control = glsControl(maxIter = 200, msMaxIter = 200, tolerance = 1e-10)), args))
  list(logLik = as.numeric(logLik(g)), coefficients = unname(coef(g)), Sigma = { v <- getVarCov(g, individual = names(which.max(table(d$id)))); matrix(as.numeric(v), nrow(v)) },
    aic = AIC(g))
}
out <- list(meta = list(R = R.version.string, mmrm = as.character(packageVersion("mmrm")), nlme = as.character(packageVersion("nlme"))), sets = list())
for (nm in names(sets)) {
  d <- sets[[nm]]$data; rhs <- sets[[nm]]$rhs
  fx <- as.formula(paste("y ~", rhs))
  X <- model.matrix(fx, d); p <- ncol(X)
  cases <- list()
  for (st in names(structs)) {
    cs <- structs[[st]]
    term <- if (cs == "sp_exp") "sp_exp(t | id)" else paste0(cs, "(visit | id)")
    f <- as.formula(paste("y ~", rhs, "+", term))
    # mmrm's default optimiser stops near 1e-4 in the estimates; a second nlminb run (exact Hessian)
    # from mmrm's own first answer polishes each fit to the optimum.
    polish <- function(method, reml, vcov = NULL) {
      a <- mmrm(f, data = d, control = mmrm_control(method = method, vcov = vcov), reml = reml)
      mmrm(f, data = d, control = mmrm_control(method = method, vcov = vcov, start = a$theta_est, optimizer = "nlminb"), reml = reml)
    }
    # kr: "Kenward-Roger-Linear" (Tally's default); kr2: "Kenward-Roger" with the second-derivative term
    ok <- tryCatch({
      kr <- polish("Kenward-Roger", TRUE, "Kenward-Roger-Linear"); kr2 <- polish("Kenward-Roger", TRUE, "Kenward-Roger")
      sat <- polish("Satterthwaite", TRUE); ml <- polish("Satterthwaite", FALSE); TRUE }, error = function(err) { cat(nm, st, "mmrm failed:", conditionMessage(err), "\n"); FALSE })
    if (!ok) next
    one <- lapply(seq_len(p), function(j) { l <- numeric(p); l[j] <- 1; a <- df_1d(kr, l); a2 <- df_1d(kr2, l); b <- df_1d(sat, l)
      list(se = a$se, df = a$df, t = a$t_stat, se2 = a2$se, df2 = a2$df, t2 = a2$t_stat, satDf = b$df, satSe = b$se) })
    # several-df test: the arm-by-visit coefficients (set A) or the visit coefficients (set B)
    cols <- if (nm == "A") grep("^armB:visit", colnames(X)) else grep("^visit", colnames(X))
    Lm <- matrix(0, length(cols), p); for (k in seq_along(cols)) Lm[k, cols[k]] <- 1
    mdk <- df_md(kr, Lm); mdk2 <- df_md(kr2, Lm); mds <- df_md(sat, Lm)
    cases[[st]] <- list(
      coefficients = unname(coef(kr)), seUnadj = unname(sqrt(diag(component(sat, "beta_vcov")))),
      vcovAdj = unname(as.matrix(kr$beta_vcov_adj)), vcovAdj2 = unname(as.matrix(kr2$beta_vcov_adj)), theta = unname(kr$theta_est),
      Sigma = unname(as.matrix(VarCorr(kr))), m2logLikREML = -2 * as.numeric(logLik(kr)),
      m2logLikML = -2 * as.numeric(logLik(ml)), mlCoefficients = unname(coef(ml)),
      one = one, multiCols = cols - 1, kr = list(ndf = mdk$num_df, ddf = mdk$denom_df, F = mdk$f_stat, p = mdk$p_val),
      kr2 = list(ndf = mdk2$num_df, ddf = mdk2$denom_df, F = mdk2$f_stat, p = mdk2$p_val),
      sat = list(ndf = mds$num_df, ddf = mds$denom_df, F = mds$f_stat, p = mds$p_val),
      nlmeREML = nlmeFit(st, fx, d, "REML"), nlmeML = nlmeFit(st, fx, d, "ML"))
    cat(nm, st, "done\n")
  }
  dd <- d; dd$id <- as.character(dd$id); dd$visit <- as.character(dd$visit); dd$arm <- as.character(dd$arm)
  out$sets[[nm]] <- list(rhs = rhs, names = colnames(X), data = as.list(dd[c("id", "arm", "base", "visit", "vi", "t", "y")]),
    levels = levels(d$visit), cases = cases)
}
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, null = "null"), "repeated-refs.json")
