# Reference values for the probability-of-superiority interval (superiority.mjs, test/superiority.test.mjs).
# R 4.3.3, brunnermunzel (Brunner-Munzel t interval, df), pROC (DeLong variance); the logit step and
# Newcombe (2006) method 5 are written here independently of the JavaScript. Synthetic seeded data only.
# Run: R_LIBS=/tmp/Rlib Rscript test/make_refs_superiority.R > test/refs-superiority.json
# MIT, Copyright (c) 2026 Daniel Brady.
suppressMessages({ library(brunnermunzel); library(pROC) })
set.seed(20261119)
cases <- list(
  continuous_5_5   = list(a = round(rnorm(5), 6), b = round(rnorm(5, 0.8), 6)),
  continuous_8_12  = list(a = round(rnorm(8), 6), b = round(rnorm(12, 0.5, 2), 6)),
  ties_five_point  = list(a = sample(1:5, 10, TRUE, c(.3, .3, .2, .1, .1)), b = sample(1:5, 12, TRUE, c(.1, .2, .2, .3, .2))),
  ties_poisson     = list(a = rpois(15, 1), b = rpois(7, 2)),
  ties_30_30       = list(a = sample(0:3, 30, TRUE), b = sample(0:4, 30, TRUE)),
  separated        = list(a = c(1.1, 2.3, 0.4, 1.7, 2.0), b = c(3.2, 4.1, 3.9, 5.0, 2.9, 3.3)),
  separated_low    = list(a = c(6, 7, 8, 9), b = c(1, 2, 3, 4, 5)),
  all_equal        = list(a = c(2, 2, 2, 2), b = c(2, 2, 2))
)
n5 <- function(th, m, n, lev) {
  z <- qnorm((1 + lev) / 2); Ns <- (m + n) / 2
  V <- function(t) t * (1 - t) / (m * n) * (1 + (Ns - 1) * (1 - t) / (2 - t) + (Ns - 1) * t / (1 + t))
  f <- function(t) (t - th)^2 - z^2 * V(t)
  lo <- if (th <= 0) 0 else uniroot(f, c(0, min(th, 1 - 1e-9)), tol = 1e-15)$root  # f(1) = 0 when th = 1: search inside
  hi <- if (th >= 1) 1 else uniroot(f, c(max(th, 1e-9), 1), tol = 1e-15)$root
  c(lo, hi)
}
num <- function(v) if (length(v) == 0 || any(!is.finite(v))) "null" else paste0("[", paste(sprintf("%.17g", v), collapse = ", "), "]")
one <- function(v) if (length(v) != 1 || !is.finite(v)) "null" else sprintf("%.17g", v)
out <- c()
for (id in names(cases)) {
  a <- cases[[id]]$a; b <- cases[[id]]$b
  # theta = P(b > a) + 0.5 P(tie), from the definition
  th <- mean(outer(b, a, function(u, v) (u > v) + 0.5 * (u == v)))
  bm <- suppressWarnings(tryCatch(brunnermunzel.test(a, b), error = function(e) NULL))
  bmci <- NULL; df <- NA; se <- NA; lg <- NULL
  if (!is.null(bm) && is.finite(bm$parameter) && all(is.finite(bm$conf.int)) && diff(bm$conf.int) > 0) {
    bmci <- as.numeric(bm$conf.int); df <- as.numeric(bm$parameter)
    se <- diff(bmci) / (2 * qt(0.975, df))
    if (th > 0 && th < 1) { L <- log(th / (1 - th)); s <- se / (th * (1 - th)); lg <- plogis(L + c(-1, 1) * qt(0.975, df) * s) }
  }
  dl <- NA
  if (th > 0 && th < 1) { r <- roc(controls = a, cases = b, direction = "<", quiet = TRUE); dl <- sqrt(var(r, method = "delong")) }
  out <- c(out, sprintf('"%s": {"a": %s, "b": %s, "estimate": %s, "bm_estimate": %s, "bm_t": %s, "df": %s, "se": %s, "se_delong": %s, "bm_logit": %s, "newcombe_5": %s}',
    id, num(a), num(b), one(th), if (is.null(bm)) "null" else one(as.numeric(bm$estimate)), if (is.null(bmci)) "null" else num(bmci),
    one(df), one(se), one(dl), if (is.null(lg)) "null" else num(lg), num(n5(th, length(b), length(a), 0.95))))
}
cat("{\n", paste(out, collapse = ",\n"), "\n}\n", sep = "")
