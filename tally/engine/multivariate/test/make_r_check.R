# R cross-check numbers for tally/engine/multivariate (18 November 2026). Run: Rscript make_r_check.R (writes r_check.json).
# R is GPL: used only to compute reference numbers; no R code is copied into Tally.
# Versions: R 4.6.2 (stats::manova / summary.manova, base); MASS 7.3.66 (lda); ICSNP 1.2.0 (HotellingsT2); jsonlite 2.0.0.
# Data are simulated here with set.seed and rounded to 4 decimals; the rounded values are written to the JSON and used for the R numbers.
suppressMessages({ library(MASS); library(ICSNP); library(jsonlite) })
set.seed(20261118)
r4 <- function(x) round(x, 4)
cases <- list()
add <- function(id, fn, args, expect, tol, source, priorsProportional = NULL) cases[[length(cases) + 1]] <<- c(list(id = id, fn = fn, args = args, expect = expect, tol = tol, source = source), if (!is.null(priorsProportional)) list(priorsProportional = priorsProportional))
S3 <- matrix(c(1, .5, .3, .5, 1, .4, .3, .4, 1), 3)
# ---- MANOVA: R's summary.manova with all four tests ----
mstat <- function(fit, row) {
  out <- list()
  for (t in c("Wilks", "Pillai", "Hotelling-Lawley", "Roy")) {
    s <- summary(fit, test = t)$stats[row, ]
    out[[switch(t, Wilks = "wilks", Pillai = "pillai", `Hotelling-Lawley` = "hotellingLawley", Roy = "roy")]] <-
      list(value = unname(s[2]), F = unname(s[3]), df1 = unname(s[4]), df2 = unname(s[5]), p = unname(s[6]))
  }
  out
}
manovaCase <- function(id, df, terms, resp, source) {
  fml <- as.formula(paste("cbind(", paste(resp, collapse = ","), ") ~", paste(terms, collapse = "+")))
  fit <- manova(fml, data = df); sm <- summary(fit)
  rn <- rownames(sm$stats); exp <- list()
  for (r in rn[rn != "Residuals"]) exp[[r]] <- mstat(fit, r)
  data <- lapply(df, function(v) if (is.factor(v)) as.character(v) else v)
  add(id, "manova", list(model = list(responses = resp, terms = terms), data = data, type = 1), exp, 1e-8, source)
}
# one-way, 4 groups, 3 responses (s = 3: Hotelling-Lawley with s > 1)
g <- factor(rep(c("a", "b", "c", "d"), c(8, 9, 7, 10))); Y <- mvrnorm(34, c(0, 0, 0), S3); Y <- Y + cbind(as.integer(g) * .35, (as.integer(g) == 2) * .6, -(as.integer(g) %% 2) * .4)
df <- data.frame(y1 = r4(Y[, 1]), y2 = r4(Y[, 2]), y3 = r4(Y[, 3]), g = g)
manovaCase("manova.oneway.s3", df, "g", c("y1", "y2", "y3"), "R stats::summary.manova, one-way, 4 groups, 3 responses (s = 3)")
# one-way, 3 groups, 2 responses (s = 2)
g <- factor(rep(c("a", "b", "c"), c(11, 12, 10))); Y <- mvrnorm(33, c(0, 0), S3[1:2, 1:2]) + cbind(as.integer(g) * .5, (as.integer(g) == 3) * .7)
df <- data.frame(y1 = r4(Y[, 1]), y2 = r4(Y[, 2]), g = g)
manovaCase("manova.oneway.s2", df, "g", c("y1", "y2"), "R stats::summary.manova, one-way, 3 groups, 2 responses (s = 2)")
# two groups (s = 1): all four tests agree and equal Hotelling
g <- factor(rep(c("a", "b"), c(12, 14))); Y <- mvrnorm(26, c(0, 0, 0), S3) + cbind((as.integer(g) - 1) * .8, (as.integer(g) - 1) * .3, 0)
df <- data.frame(y1 = r4(Y[, 1]), y2 = r4(Y[, 2]), y3 = r4(Y[, 3]), g = g)
manovaCase("manova.two.groups.s1", df, "g", c("y1", "y2", "y3"), "R stats::summary.manova, two groups (s = 1)")
# two factors with interaction, balanced (type 1 = 2 = 3)
d <- expand.grid(rep = 1:6, g = c("a", "b", "c"), h = c("u", "v")); Y <- mvrnorm(nrow(d), c(0, 0, 0), S3)
Y <- Y + cbind((d$g == "b") * .9, (d$h == "v") * .7 + (d$g == "c" & d$h == "v") * .8, -(d$g == "c") * .5)
df <- data.frame(y1 = r4(Y[, 1]), y2 = r4(Y[, 2]), y3 = r4(Y[, 3]), g = factor(d$g), h = factor(d$h))
manovaCase("manova.twoway.balanced", df, c("g", "h", "g:h"), c("y1", "y2", "y3"), "R stats::summary.manova, 3 x 2 balanced with interaction")
# unbalanced two-way, sequential (type 1, R's own)
manovaCase("manova.twoway.unbalanced.type1", df[-c(2, 3, 9, 15, 16, 22, 30, 31, 40), ], c("g", "h", "g:h"), c("y1", "y2", "y3"), "R stats::summary.manova (sequential), unbalanced 3 x 2")
# ---- Hotelling T-squared: ICSNP::HotellingsT2 (its statistic is the F form) ----
ht1 <- function(id, X, mu) {
  r <- HotellingsT2(X, mu = mu)
  add(id, "hotellingOne", list(X = unname(split(X, row(X))), mu = mu), list(F = unname(r$statistic), df1 = unname(r$parameter[1]), df2 = unname(r$parameter[2]), p = r$p.value), 1e-9, "R ICSNP::HotellingsT2, one sample")
}
X <- r4(mvrnorm(18, c(.4, 0, -.3), S3)); ht1("hotelling.one.1", X, c(0, 0, 0))
X <- r4(mvrnorm(25, c(1, 2), S3[1:2, 1:2])); ht1("hotelling.one.2", X, c(1.2, 1.8))
ht2 <- function(id, X, Y) {
  r <- HotellingsT2(X, Y)
  add(id, "hotellingTwo", list(X1 = unname(split(X, row(X))), X2 = unname(split(Y, row(Y)))), list(F = unname(r$statistic), df1 = unname(r$parameter[1]), df2 = unname(r$parameter[2]), p = r$p.value), 1e-9, "R ICSNP::HotellingsT2, two samples (pooled covariance)")
}
ht2("hotelling.two.1", r4(mvrnorm(15, c(0, 0, 0), S3)), r4(mvrnorm(19, c(.5, .2, 0), S3)))
ht2("hotelling.two.2", r4(mvrnorm(10, c(0, 0), S3[1:2, 1:2])), r4(mvrnorm(12, c(.9, -.4), S3[1:2, 1:2])))
# ---- LDA: MASS::lda (scaling normalised so the pooled within-group covariance is the identity, up to sign) ----
ldaCase <- function(id, X, grp, priors, newX, source) {
  fit <- lda(X, grp, prior = priors); pr <- predict(fit, newX)
  add(id, "lda", list(X = unname(split(X, row(X))), groups = as.character(grp), priors = as.list(setNames(priors, levels(grp))), new = unname(split(newX, row(newX)))),
      list(absScaling = unname(abs(fit$scaling)), proportion = unname(fit$svd^2 / sum(fit$svd^2)), posterior = unname(pr$posterior), classes = as.character(pr$class)), 1e-8, source, priorsProportional = isTRUE(all.equal(unname(priors), as.numeric(table(grp)) / length(grp))))
}
g <- factor(rep(c("p", "q", "r"), c(14, 16, 12))); X <- r4(mvrnorm(42, c(0, 0, 0, 0), diag(4) + .3) + cbind(as.integer(g) * .6, (g == "q") * .9, -(g == "r") * .7, 0)); nw <- r4(mvrnorm(6, c(.6, .2, -.3, 0), diag(4) + .3))
ldaCase("lda.3g.proportional", X, g, as.numeric(table(g)) / length(g), nw, "R MASS::lda, 3 groups, 4 variables, priors = group proportions")
ldaCase("lda.3g.equal", X, g, rep(1 / 3, 3), nw, "R MASS::lda, 3 groups, 4 variables, equal priors (groups of 14, 16, 12)")
ldaCase("lda.3g.priors", X, g, c(.5, .3, .2), nw, "R MASS::lda, 3 groups, 4 variables, priors 0.5, 0.3, 0.2")
g <- factor(rep(c("n", "y"), c(20, 15))); X <- r4(mvrnorm(35, c(0, 0, 0), S3) + outer(as.integer(g == "y"), c(.9, .5, 0))); nw <- r4(mvrnorm(5, c(.4, .2, 0), S3))
ldaCase("lda.2g", X, g, c(.6, .4), nw, "R MASS::lda, 2 groups, 3 variables, priors 0.6, 0.4")
out <- list(meta = list(made = "2026-11-18", R = R.version.string, MASS = as.character(packageVersion("MASS")), ICSNP = as.character(packageVersion("ICSNP"))), cases = cases)
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA), "r_check.json"); cat(length(cases), "cases\n")
