# References for the Bland-Altman spread check and regression-based limits (19 November 2026).
# Written from Bland and Altman 1999 (Stat Methods Med Res 8:135-160), section 3: lm(d ~ m), then lm(|residual| ~ m);
# limits b0 + b1 m -+ z sqrt(pi/2) (c0 + c1 m). R 4.3.3 (stats: lm, confint, qnorm), jsonlite. Synthetic data from
# fixed seeds only. Run in test/:  R_LIBS=/tmp/Rlib Rscript make_ba_regression_refs.R   (writes ba-regression-refs.json)
library(jsonlite)
fitOf <- function(y, x, lev) {
  f <- lm(y ~ x); s <- summary(f); co <- s$coefficients
  list(intercept = unname(co[1, 1]), slope = unname(co[2, 1]), se = unname(co[2, 2]), p = unname(co[2, 4]),
       ci = unname(confint(f, level = lev)[2, ]), r2 = s$r.squared, df = f$df.residual, res = unname(resid(f)))
}
cases <- list(
  list(n = 30, lev = 0.95, kind = "flat", log = FALSE),
  list(n = 60, lev = 0.95, kind = "rising", log = FALSE),
  list(n = 80, lev = 0.95, kind = "bias-rising", log = FALSE, at = c(-50, 0, 20, 60, 140)),
  list(n = 40, lev = 0.95, kind = "rising", log = TRUE),
  list(n = 20, lev = 0.90, kind = "rising", log = FALSE, grid = 7),
  list(n = 50, lev = 0.95, kind = "crosses-zero", log = FALSE),
  list(n = 120, lev = 0.99, kind = "bias-rising", log = FALSE)
)
out <- list(versions = list(R = R.version.string), ba = list())
for (i in seq_along(cases)) {
  cs <- cases[[i]]; n <- cs$n; lev <- cs$lev
  set.seed(500 + i)
  if (cs$kind == "flat") { a <- rnorm(n, 50, 10); b <- a + rnorm(n, 0.5, 2) }
  if (cs$kind == "rising") { a <- runif(n, 5, 200); b <- a * exp(rnorm(n, 0.02, 0.12)) }
  if (cs$kind == "bias-rising") { a <- runif(n, 10, 120); b <- 1.08 * a + rnorm(n, 0, 0.5 + 0.06 * a) }
  if (cs$kind == "crosses-zero") { a <- runif(n, -20, 100); b <- a + rnorm(n, 0, 0.5 + 0.08 * (a + 20)) }
  a <- round(a, 4); b <- round(b, 4)
  if (cs$log) { x <- log(a); y <- log(b) } else { x <- a; y <- b }
  d <- x - y; m <- (x + y) / 2; z <- qnorm(1 - (1 - lev) / 2)
  pb <- fitOf(d, m, lev); st <- fitOf(abs(pb$res), m, lev)
  at <- if (!is.null(cs$at)) cs$at else seq(min(m), max(m), length.out = if (is.null(cs$grid)) 50 else cs$grid)
  bias <- pb$intercept + pb$slope * at; sdv <- sqrt(pi / 2) * (st$intercept + st$slope * at)
  lo <- ifelse(sdv > 0, bias - z * sdv, NA); hi <- ifelse(sdv > 0, bias + z * sdv, NA)
  rises <- st$slope > 0 && st$p < 1 - lev
  flag <- if (!rises) NA else if (cs$log) "spread-rises-on-log-scale" else if (all(a > 0 & b > 0)) "spread-rises-consider-log" else "spread-rises-log-not-possible"
  pb$res <- NULL; st$res <- NULL
  out$ba[[i]] <- list(a = a, b = b, level = lev, log = cs$log, at = if (is.null(cs$at)) NA else cs$at,
                      grid = if (is.null(cs$grid)) NA else cs$grid, pb = pb, st = st, flag = flag,
                      rows = list(mean = at, bias = bias, sd = sdv, lo = lo, hi = hi))
}
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, na = "null"), "ba-regression-refs.json")
