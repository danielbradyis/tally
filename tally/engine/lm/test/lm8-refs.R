# Reference numbers for the lack-of-fit test (doe.mjs lackOf, lm-8): the pure-error F test written out
# in base R (pure error from the groups of identical settings; checked against anova(reduced polynomial lm,
# full factor lm with one level per distinct setting) at 1e-10 where the pure error is not 0).
# Computed once on the unscaled data; the test checks Tally's F and p at responses scaled 1e-300..1e300
# against these (F and p do not depend on the scale; R itself overflows there: squares near 1e600).
# Run from this folder: Rscript lm8-refs.R   -> writes lm8-refs.json (base R only)
lof <- function(d, y, model) {
  x1 <- d[, 1]; x2 <- if (ncol(d) > 1) d[, 2] else NULL
  red <- switch(model,
    linear1 = lm(y ~ x1),
    quad2 = lm(y ~ x1 + x2 + x1:x2 + I(x1^2) + I(x2^2)),
    inter2 = lm(y ~ x1 + x2 + x1:x2))
  g <- factor(apply(d, 1, paste, collapse = ","))
  full <- lm(y ~ g)
  a <- suppressWarnings(anova(red, full))
  # the pure-error test written out: exact replicates give exactly 0 pure error (the factor lm leaves rounding noise)
  pe <- sum(tapply(y, g, function(v) sum((v - mean(v))^2))); pdf <- length(y) - nlevels(g)
  ss <- deviance(red) - pe; df <- df.residual(red) - pdf
  F <- (ss / df) / (pe / pdf); p <- pf(F, df, pdf, lower.tail = FALSE)
  if (pe > 0) stopifnot(abs(F / a$F[2] - 1) < 1e-10, abs(p / a$`Pr(>F)`[2] - 1) < 1e-10, df == a$Df[2], pdf == a$Res.Df[2])
  c(ss = ss, df = df, F = F, p = p, pe_ss = pe, pe_df = pdf)
}
cases <- list(
  list(id = "line", model = "linear1", d = matrix(c(-1, -1, 0, 0, 1, 1), ncol = 1), y = c(0.9, 1.1, 3.9, 4.1, 0.9, 1.1)),
  list(id = "lineNeg", model = "linear1", d = matrix(c(-1, -1, -1, 0, 0, 1, 1, 1), ncol = 1), y = c(-1.7, -1.2, -1.9, 0.4, 0.1, -0.8, -0.3, -0.6)),
  list(id = "ccdQuad", model = "quad2",
       d = rbind(c(-1, -1), c(1, -1), c(-1, 1), c(1, 1), c(-1.414, 0), c(1.414, 0), c(0, -1.414), c(0, 1.414), c(0, 0), c(0, 0), c(0, 0), c(0, 0), c(1, 1), c(-1, -1)),
       y = c(76.5, 77.0, 78.0, 79.5, 75.6, 78.4, 77.0, 78.5, 79.9, 80.3, 80.0, 79.7, 79.1, 76.0)),
  list(id = "facInter", model = "inter2",
       d = rbind(c(-1, -1), c(1, -1), c(-1, 1), c(1, 1), c(0, 0), c(-1, -1), c(1, -1), c(-1, 1), c(1, 1), c(0, 0), c(0, 0)),
       y = c(2.1, 4.0, 3.2, 7.9, 6.0, 2.3, 3.7, 3.1, 8.3, 5.6, 5.9)),
  list(id = "zeroPE", model = "linear1", d = matrix(c(-1, -1, 0, 0, 1, 1), ncol = 1), y = c(1, 1, 3, 3, 2, 2)))
num <- function(v) if (is.infinite(v)) (if (v > 0) '"Infinity"' else '"-Infinity"') else sprintf("%.17g", v)
out <- sapply(cases, function(k) {
  r <- lof(k$d, k$y, k$model)
  sprintf('"%s":{"model":"%s","design":[%s],"y":[%s],%s}', k$id, k$model,
    paste0("[", apply(k$d, 1, function(row) paste(sprintf("%.17g", row), collapse = ",")), "]", collapse = ","),
    paste(sprintf("%.17g", k$y), collapse = ","),
    paste(sprintf('"%s":%s', names(r), sapply(r, num)), collapse = ","))
})
writeLines(paste0('{"R":"', R.version.string, '",', paste(out, collapse = ","), "}"), "lm8-refs.json")
