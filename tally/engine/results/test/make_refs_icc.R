# References for assoc.mjs icc and regression. R 4.3.3, irr 0.85 and psych 2.6.9 (both GPL: references only, never code).
# Run: Rscript make_refs_icc.R > refs-icc.json   (from tally/engine/results/test)
suppressMessages({ library(irr); library(psych) })
num <- function(x) if (length(x) == 1) sprintf("%.17g", x) else paste0("[", paste(sprintf("%.17g", x), collapse = ", "), "]")
mat <- function(m) paste0("[", paste(apply(m, 2, function(c) paste0("[", paste(ifelse(is.na(c), "null", sprintf("%.15g", c)), collapse = ", "), "]")), collapse = ", "), "]")
make <- function(seed, n, k, bias, na = FALSE, positive = TRUE) {
  set.seed(seed)
  u <- rnorm(n, 50, 10)
  m <- sapply(seq_len(k), function(j) round(u + bias * (j - 1) + rnorm(n, 0, 4), 3))
  if (na) m[2, k] <- NA
  m
}
one <- function(name, m) {
  cc <- m[complete.cases(m), , drop = FALSE]
  f <- function(model, type, unit) irr::icc(m, model = model, type = type, unit = unit)
  A1 <- f("twoway", "agreement", "single"); Ak <- f("twoway", "agreement", "average")
  C1 <- f("twoway", "consistency", "single"); Ck <- f("twoway", "consistency", "average")
  P <- psych::ICC(cc, lmer = FALSE)$results
  g <- function(x) c(x$value, x$lbound, x$ubound, x$Fvalue, x$df1, x$df2, x$p.value)
  pr <- function(r) c(P$ICC[r], P$`lower bound`[r], P$`upper bound`[r], P$F[r], P$df1[r], P$df2[r], P$p[r])
  pp <- m[complete.cases(m[, 1:2]), 1:2, drop = FALSE]; x <- pp[, 1]; y <- pp[, 2]; fit <- lm(y ~ x); ci <- confint(fit); s <- summary(fit)
  out <- c(sprintf('"%s": { "data": %s', name, mat(m)),
    sprintf('"irr": { "A1": %s, "Ak": %s, "C1": %s, "Ck": %s }', num(g(A1)), num(g(Ak)), num(g(C1)), num(g(Ck))),
    sprintf('"psych": { "ICC2": %s, "ICC2k": %s, "ICC3": %s, "ICC3k": %s }', num(pr(2)), num(pr(5)), num(pr(3)), num(pr(6))),
    sprintf('"lm": { "coef": %s, "ciIntercept": %s, "ciSlope": %s, "r2": %s, "t": %s, "p": %s, "n": %d }',
      num(coef(fit)), num(ci[1, ]), num(ci[2, ]), num(s$r.squared), num(s$coefficients[2, 3]), num(s$coefficients[2, 4]), nrow(pp)), sprintf('"iccUnits": %d', nrow(cc)))
  if (all(pp > 0)) { lf <- lm(log(y) ~ log(x)); lc <- confint(lf)
    out <- c(out, sprintf('"lmLog": { "coef": %s, "ciIntercept": %s, "ciSlope": %s, "r2": %s }', num(coef(lf)), num(lc[1, ]), num(lc[2, ]), num(summary(lf)$r.squared))) }
  paste0(paste(out, collapse = ",\n  "), " }")
}
cat("{\n", paste(c(one("twoMethods", make(20261119, 12, 2, 2.5)), one("threeRaters", make(20261120, 20, 3, 1)),
  one("fourWithMissing", make(20261121, 9, 4, 3, na = TRUE))), collapse = ",\n"), "\n}\n")
