# R references for regboot.mjs (run in test/): Rscript regboot.R <draws.json>   (draws.json from: node regboot-dump.mjs)
# R 4.3.3, boot 1.3-30, sandwich 3.1-0, lmtest 0.9-40, jsonlite. Writes refs-regboot-r.json. No code shared with
# regboot.py: every resample is a fresh lm() fit of y* = X b + e* (the engine's draws: row numbers or wild weights),
# residual variances from summary.lm, HC0 to HC3 from sandwich::vcovHC, leverages from hatvalues, and the
# percentile, basic and studentised limits from boot::boot.ci (norm.inter, D&H eq. 5.8) on a boot object built
# from those refits. Exact laws on the first 10 rows: Rademacher Var*(b*) over all 1,024 sign vectors, and
# sandwich HC0 / HC2 / HC3 of that fit; HC1 t of the full fit by lmtest::coeftest.
suppressMessages({ library(boot); library(sandwich); library(lmtest); library(jsonlite) })
d <- fromJSON("regboot-data.json"); dr <- fromJSON(commandArgs(TRUE)[1], simplifyDataFrame = FALSE, simplifyMatrix = TRUE)
dat <- data.frame(y = d$y, x = d$x, g = d$g); fit <- lm(y ~ x + g, dat); X <- model.matrix(fit); n <- nrow(X); p <- ncol(X)
b <- coef(fit); e <- resid(fit); h <- hatvalues(fit); mu <- fitted(fit)
cvar <- function(f, sch, hc) if (sch == "residual") diag(vcov(f)) else diag(vcovHC(f, type = hc))
cases <- lapply(dr, function(cs) {
  D <- as.matrix(cs$draws); if (is.list(cs$draws)) D <- do.call(rbind, lapply(cs$draws, unlist)); R <- nrow(D)
  if (cs$scheme == "residual") { r <- e / sqrt(1 - h); pool <- r - mean(r); E <- matrix(pool[D + 1], R) }
  else { f <- switch(cs$transform, none = e, HC2 = e / sqrt(1 - h), HC3 = e / (1 - h)); E <- sweep(D, 2, f, "*") }
  v0 <- cvar(fit, cs$scheme, cs$hc); tt <- matrix(0, R, 2 * p)
  for (k in 1:R) { ds <- dat; ds$y <- mu + E[k, ]; fk <- lm(y ~ x + g, ds); tt[k, ] <- c(coef(fk), cvar(fk, cs$scheme, cs$hc)) }
  bo <- boot(dat, function(x, i) 0, R = 2); bo$t0 <- c(b, v0); bo$t <- tt; bo$R <- R
  coefs <- lapply(1:p, function(j) { ci <- boot.ci(bo, conf = 0.95, type = c("perc", "basic", "stud"), index = c(j, p + j))
    list(estimate = unname(b[j]), se = sqrt(unname(v0[j])), bootSe = sd(tt[, j]), percentile = ci$percent[4:5], basic = ci$basic[4:5], studentised = ci$student[4:5]) })
  list(id = cs$id, scheme = cs$scheme, seed = cs$seed, R = R, coefficients = coefs) })
d10 <- dat[1:10, ]; f10 <- lm(y ~ x, d10); e10 <- resid(f10); h10 <- hatvalues(f10); X10 <- model.matrix(f10)
S <- as.matrix(expand.grid(rep(list(c(-1, 1)), 10))); A10 <- solve(crossprod(X10))
lawVar <- function(fe) { B <- t(apply(S, 1, function(v) coef(lm.fit(X10, fitted(f10) + v * fe)))); crossprod(sweep(B, 2, coef(f10))) / nrow(B) }
r10 <- e10 / sqrt(1 - h10); pool10 <- r10 - mean(r10)
exact <- list(x = d10$x, y = d10$y, HC0 = unname(vcovHC(f10, "HC0")), HC2 = unname(vcovHC(f10, "HC2")), HC3 = unname(vcovHC(f10, "HC3")),
  lawNone = unname(lawVar(e10)), lawHC2 = unname(lawVar(e10 / sqrt(1 - h10))), lawHC3 = unname(lawVar(e10 / (1 - h10))),
  residualVar = unname(mean(pool10^2) * A10), HC1t = unname(coeftest(fit, vcov. = vcovHC(fit, "HC1"))[, 3]))
write_json(list(made_by = paste0("R ", R.version$major, ".", R.version$minor, ", boot ", packageVersion("boot"), ", sandwich ", packageVersion("sandwich"),
  ", lmtest ", packageVersion("lmtest"), " (test/regboot.R)"), cases = cases, exact = exact), "refs-regboot-r.json", digits = NA, auto_unbox = TRUE)
