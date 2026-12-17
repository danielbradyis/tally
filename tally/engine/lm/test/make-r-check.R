# R cross-check numbers for tally/engine/lm: Tukey and Dunnett through emmeans and multcomp (18 November 2026).
# Run: Rscript make-r-check.R (writes r-check.json). R is GPL: used only to compute reference numbers; no R code is copied into Tally.
# Versions: R 4.6.2; emmeans 2.0.4, multcomp 1.4.32, mvtnorm 1.4.2, jsonlite 2.0.0.
# Precision (SETTLED.md, section 2 of docs/design/chat-trials/2026-11-17 Drosophila trial runs/r-check/): emmeans and multcomp use the randomised
# Genz-Bretz routine at abseps 0.001, so their third decimal is not reliable. emmeans' default "dunnett" is the approximation "dunnettx"
# (up to 0.03 from the exact p in these data), so its exact option adjust = "mvt" is used here. Therefore:
#   estimate, SE, df, t, unadjusted p: emmeans, deterministic, compared at 1e-9 (relative);
#   Tukey adjusted p and simultaneous limits: emmeans (ptukey/qtukey, deterministic), compared at 1e-7;
#   Dunnett adjusted p: mvtnorm::pmvt at abseps 1e-9 (seeded, stored), 1e-6 absolute; critical value 1e-5 absolute (SETTLED.md: accurate to 1e-5);
#   the same quantities as multcomp::glht and emmeans themselves print them: compared at 3e-3 (absolute), their stated precision.
suppressMessages({ library(emmeans); library(multcomp); library(mvtnorm); library(jsonlite) })
set.seed(20261118)
cases <- list()
nrm <- function(x) unname(as.numeric(x))
mk <- function(sizes, shift, sd = 1.2) { g <- factor(rep(letters[seq_along(sizes)], sizes)); data.frame(g = g, y = round(rnorm(sum(sizes), 10 + shift[as.integer(g)], sd), 3)) }
dunnettExact <- function(ct, tt, df, side) {   # ct: unadjusted contrast emmGrid; tt: t ratios; side: 0 two-sided, 1 greater, -1 less
  R <- cov2cor(vcov(ct)); m <- nrow(R); set.seed(1)
  pf <- function(a) { if (side == 0) pmvt(lower = rep(-a, m), upper = rep(a, m), df = df, corr = R, algorithm = GenzBretz(abseps = 1e-9, maxpts = 2e6))
                      else pmvt(lower = rep(-Inf, m), upper = rep(a, m), df = df, corr = R, algorithm = GenzBretz(abseps = 1e-9, maxpts = 2e6)) }
  p <- vapply(tt, function(t) { a <- if (side == -1) -t else if (side == 1) t else abs(t); 1 - pf(a) }, 0)
  crit <- uniroot(function(a) pf(a) - 0.95, c(0.5, 8), tol = 1e-9)$root
  list(p = p, crit = crit)
}
tukeyCase <- function(id, d, formula, specs, source, withGlht = FALSE) {
  fit <- lm(formula, data = d); em <- emmeans(fit, specs)
  pr <- pairs(em, adjust = "tukey"); s <- summary(pr, infer = TRUE); un <- summary(pairs(em, adjust = "none"))
  gl <- if (withGlht) summary(glht(fit, linfct = mcp(g = "Tukey")))$test else NULL
  e <- list(estimate = nrm(s$estimate), se = nrm(s$SE), df = nrm(s$df), t = nrm(s$t.ratio), p = nrm(un$p.value), pAdjusted = nrm(s$p.value),
            lowerAdjusted = nrm(s$lower.CL), upperAdjusted = nrm(s$upper.CL), contrast = as.character(s$contrast))
  if (!is.null(gl)) e$multcompP <- nrm(gl$pvalues)
  cases[[length(cases) + 1]] <<- list(id = id, kind = "tukey", model = list(response = "y", terms = attr(terms(fit), "term.labels"), factor = specs), data = lapply(d, function(v) if (is.factor(v)) as.character(v) else v), expect = e, source = source)
}
dunnettCase <- function(id, d, ref, side = 0, source) {
  fit <- lm(y ~ g, data = d); em <- emmeans(fit, "g"); refi <- which(levels(d$g) == ref)
  un <- contrast(em, "trt.vs.ctrl", ref = refi); su <- summary(un)
  alt <- c("two.sided", "greater", "less")[match(side, c(0, 1, -1))]
  ex <- dunnettExact(un, su$t.ratio, df.residual(fit), side)
  ds <- summary(contrast(em, "trt.vs.ctrl", ref = refi), adjust = "mvt", side = side, infer = TRUE)
  M <- model.matrix(~g, data.frame(g = factor(levels(d$g), levels = levels(d$g)))); K <- M[-refi, , drop = FALSE] - rep(1, nrow(M) - 1) %o% M[refi, ]
  rownames(K) <- paste0(levels(d$g)[-refi], " - ", ref)
  gl <- summary(glht(fit, linfct = K, alternative = alt))$test
  e <- list(estimate = nrm(su$estimate), se = nrm(su$SE), df = nrm(su$df), t = nrm(su$t.ratio), pAdjusted = ex$p, critical = ex$crit,
            emmeansP = nrm(ds$p.value), multcompP = nrm(gl$pvalues), contrast = as.character(su$contrast))
  cases[[length(cases) + 1]] <<- list(id = id, kind = "dunnett", ref = paste0("", ref), alternative = c("two-sided", "greater", "less")[match(side, c(0, 1, -1))], model = list(response = "y", terms = "g"), data = list(g = as.character(d$g), y = d$y), expect = e, source = source)
}
d1 <- mk(rep(7, 4), c(0, .8, 1.5, .3)); tukeyCase("tukey.balanced4", d1, y ~ g, "g", source = "R emmeans pairs(adjust = tukey); multcomp glht(mcp Tukey) at its own precision", withGlht = TRUE)
d2 <- mk(c(5, 9, 6, 11, 8), c(0, .5, 1.2, 2, .9), 1.5); tukeyCase("tukey.unbalanced5", d2, y ~ g, "g", source = "R emmeans Tukey-Kramer, 5 groups of 5, 9, 6, 11, 8; multcomp at its own precision", withGlht = TRUE)
d3 <- mk(c(8, 7, 9), c(0, 1, 2)); d3$x <- round(rnorm(nrow(d3), 5, 1.5), 3); d3$y <- round(d3$y + .4 * d3$x, 3)
tukeyCase("tukey.covariate", d3, y ~ g + x, "g", source = "R emmeans Tukey on adjusted means, one factor and a covariate")
d4 <- expand.grid(rep = 1:5, A = c("a", "b", "c"), B = c("u", "v")); d4 <- d4[-c(3, 9, 17, 24), ]; d4$y <- round(rnorm(nrow(d4), 10 + (d4$A == "b") * .9 + (d4$A == "c") * 1.8 + (d4$B == "v") * .6, 1.1), 3); d4$rep <- NULL
tukeyCase("tukey.twofactor.unbalanced", d4, y ~ A * B, "A", source = "R emmeans Tukey on marginal means of A in an unbalanced A x B model with interaction")
dunnettCase("dunnett.balanced4", d1, "a", 0, "R emmeans dunnett; adjusted p and critical value by mvtnorm::pmvt abseps 1e-9; multcomp and emmeans printed values at 3e-3")
dunnettCase("dunnett.unbalanced5.ctrl.c", d2, "c", 0, "R as above, control 'c' of 6 observations, unequal group sizes")
dunnettCase("dunnett.greater", d2, "a", 1, "R as above, one-sided (treatment greater than control)")
dunnettCase("dunnett.less", d1, "b", -1, "R as above, one-sided (treatment less than control)")
out <- list(meta = list(made = "2026-11-18", R = R.version.string, emmeans = as.character(packageVersion("emmeans")), multcomp = as.character(packageVersion("multcomp")), mvtnorm = as.character(packageVersion("mvtnorm"))), cases = cases)
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA), "r-check.json"); cat(length(cases), "cases\n")
