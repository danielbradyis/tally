# Cross-check numbers for results/models.mjs twoWay: Dunnett simultaneous intervals and adjusted P (each level
# against the control, within each level of `by`, or averaged when there is no interaction and no eachLevel).
# R lm with sum-to-zero contrasts, emmeans for the means and contrasts, and the multivariate t computed directly
# with mvtnorm at tight settings (GenzBretz, abseps 1e-6), cross-checked with multcomp::glht Dunnett.
# Run: Rscript xcheck_dunnett.R (writes xcheck-dunnett.json). R, emmeans, multcomp and mvtnorm are GPL and used only to
# compute numbers; no code is copied. The data are simulated (seed below), not measured.
suppressMessages({ library(emmeans); library(multcomp); library(mvtnorm); library(jsonlite) })
here <- dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)))
set.seed(20261119)
GB <- GenzBretz(maxpts = 2e7, abseps = 1e-6, releps = 0)
cases <- list()
run <- function(id, d, ctl, each, log = FALSE) {
  options(contrasts = c("contr.sum", "contr.poly"))
  d$g <- factor(d$g); d$s <- factor(d$s); d$b <- factor(d$b)
  d$ly <- if (log) log(d$y) else d$y
  fit <- lm(ly ~ g * s + b, data = d)
  em <- if (each) emmeans(fit, ~ g | s) else emmeans(fit, ~ g)
  ref <- which(levels(d$g) == ctl)
  cn <- contrast(em, "trt.vs.ctrl", ref = ref, adjust = "none")
  sm <- as.data.frame(summary(cn))
  L <- cn@linfct; V <- L %*% vcov(fit) %*% t(L)
  groups <- if (each) split(seq_len(nrow(sm)), sm$s) else list(all = seq_len(nrow(sm)))
  rows <- list()
  for (gname in names(groups)) {
    ix <- groups[[gname]]; C <- cov2cor(V[ix, ix, drop = FALSE]); df <- fit$df.residual
    # qmvt's own root search stops at ptol 1e-3, so the critical value is found here by uniroot on pmvt
    pin <- function(cv) { set.seed(1); pmvt(lower = rep(-cv, nrow(C)), upper = rep(cv, nrow(C)), corr = C, df = df, algorithm = GB)[1] - 0.95 }
    crit <- uniroot(pin, c(1.5, 4), tol = 1e-9)$root
    for (i in ix) {
      tt <- abs(sm$t.ratio[i])
      padj <- 1 - pmvt(lower = rep(-tt, length(ix)), upper = rep(tt, length(ix)), corr = C, df = df, algorithm = GB)[1]
      rows[[length(rows) + 1]] <- list(contrast = as.character(sm$contrast[i]), at = if (each) as.character(sm$s[i]) else NA,
        estimate = sm$estimate[i], se = sm$SE[i], df = df, t = sm$t.ratio[i], critical = crit, pDunnett = padj,
        lower = sm$estimate[i] - crit * sm$SE[i], upper = sm$estimate[i] + crit * sm$SE[i])
    }
    # multcomp, same linear functions, as a second route to the same adjusted P
    g <- summary(glht(fit, linfct = L[ix, , drop = FALSE]), test = adjusted("single-step"))
    for (k in seq_along(ix)) rows[[length(rows) - length(ix) + k]]$pMultcomp <- unname(g$test$pvalues[k])
  }
  cases[[length(cases) + 1]] <<- list(id = id, control = ctl, eachLevel = each, log = log,
    data = list(y = d$y, g = as.character(d$g), s = as.character(d$s), b = as.character(d$b)), rows = rows)
}
mk <- function(lv, n, eff, drop = 0) {
  d <- expand.grid(rep = 1:n, g = lv, s = c("F", "M"), stringsAsFactors = FALSE)
  d$b <- paste0("b", (d$rep - 1) %% 3 + 1)
  d$y <- round(10 + eff[match(d$g, lv)] + ifelse(d$s == "M", 1.5, 0) + rnorm(nrow(d), 0, 1.2), 3)
  if (drop) d <- d[-sample(nrow(d), drop), ]
  d
}
run("four.each.balanced", mk(c("ctl", "m1", "m2", "m3"), 4, c(0, 1, 2.5, 0.3)), "ctl", TRUE)
run("five.each.unbalanced", mk(c("a", "b", "c", "d", "e"), 5, c(0, 0.5, 1, 1.5, 2), drop = 6), "c", TRUE)
run("four.main.unbalanced", mk(c("ctl", "x", "y", "z"), 5, c(0, 1, -1, 2), drop = 4), "ctl", FALSE)
d <- mk(c("w", "p", "q"), 6, c(0, 0.4, 0.8)); d$y <- exp(d$y / 5)
run("three.each.log", d, "w", TRUE, log = TRUE)
writeLines(toJSON(list(meta = list(r = R.version.string, emmeans = as.character(packageVersion("emmeans")), multcomp = as.character(packageVersion("multcomp")),
  mvtnorm = as.character(packageVersion("mvtnorm")), made = "2026-11-19"), cases = cases), auto_unbox = TRUE, digits = NA, na = "null", pretty = TRUE),
  file.path(here, "xcheck-dunnett.json"))
