# R cross-check grid 2 for tally/engine/distributions: far tails, noncentral t/F/chi-squared, the
# f_isf subnormal case. Numbers only (R is not shipped, linked or read by Tally).
# Run: Rscript test/make_r2_reference.R   (writes r2_reference.json beside it)
# Tally has cdf, sf, quantile and isf (no densities), so R's d* functions are not used.
args <- commandArgs(trailingOnly = FALSE)
here <- dirname(sub("^--file=", "", args[grep("^--file=", args)]))
out <- character(0)
num <- function(v) if (is.nan(v)) '"NaN"' else if (is.infinite(v)) (if (v > 0) '"Inf"' else '"-Inf"') else sprintf("%.17g", v)
# A value R warns about (precision not reached, or a full-precision failure) is kept but marked "rWarn".
add <- function(fn, a, expr) {
  w <- NULL
  v <- withCallingHandlers(expr, warning = function(m) { w <<- conditionMessage(m); invokeRestart("muffleWarning") })
  out <<- c(out, sprintf('{"fn":"%s","args":[%s],"r":%s%s}', fn, paste(vapply(a, num, ""), collapse = ","), num(v),
    if (is.null(w)) "" else sprintf(',"rWarn":"%s"', gsub('["\\\n]', " ", w))))
}
ps <- c(1e-300, 1e-100, 1e-30, 1e-12, 1e-6, 0.01, 0.3, 0.5, 0.9)
fam <- list(
  norm   = list(p = pnorm,  q = qnorm,  pars = list(numeric(0)), xs = c(-38, -20, -8, -1, 0, 1.5, 8, 20, 38)),
  t      = list(p = pt,     q = qt,     pars = list(1, 2, 3.5, 30, 1000), xs = c(-1e10, -1e3, -30, -2, 0.5, 4, 50, 1e6)),
  f      = list(p = pf,     q = qf,     pars = list(c(1, 1), c(2, 2), c(5, 30), c(100, 3), c(0.5, 8)), xs = c(1e-12, 1e-4, 0.3, 1, 4, 50, 1e5, 1e12)),
  chi2   = list(p = pchisq, q = qchisq, pars = list(0.3, 1, 4, 50, 5000), xs = c(1e-20, 1e-5, 0.5, 3, 30, 200, 2000, 8000)),
  beta   = list(p = pbeta,  q = qbeta,  pars = list(c(0.5, 0.5), c(1, 3), c(3, 1), c(2, 5), c(50, 0.1), c(1e-3, 1e3)), xs = c(1e-30, 1e-8, 0.01, 0.3, 0.5, 0.9, 0.999999)),
  gamma  = list(p = function(x, a, s, ...) pgamma(x, shape = a, scale = s, ...), q = function(x, a, s, ...) qgamma(x, shape = a, scale = s, ...),
                pars = list(c(0.01, 1), c(1, 2), c(7.5, 0.3), c(500, 1)), xs = c(1e-30, 1e-6, 0.4, 2, 9, 60, 700)),
  nct    = list(p = function(x, d, l, ...) pt(x, d, ncp = l, ...), q = function(x, d, l, ...) qt(x, d, ncp = l, ...),
                pars = list(c(3, 1), c(10, -2), c(25, 5), c(200, 10), c(5, 30)), xs = c(-20, -3, 0, 1, 4, 12, 40, 200)),
  ncchi2 = list(p = function(x, d, l, ...) pchisq(x, d, ncp = l, ...), q = function(x, d, l, ...) qchisq(x, d, ncp = l, ...),
                pars = list(c(1, 0.5), c(4, 10), c(20, 100), c(2, 1000)), xs = c(1e-6, 0.5, 5, 30, 150, 600, 1500, 3000)),
  ncf    = list(p = function(x, a, b, l, ...) pf(x, a, b, ncp = l, ...), q = function(x, a, b, l, ...) qf(x, a, b, ncp = l, ...),
                pars = list(c(2, 2, 1), c(3, 20, 8), c(10, 50, 40), c(1, 5, 200)), xs = c(1e-6, 0.2, 1, 3, 10, 40, 300))
)
for (nm in names(fam)) {
  f <- fam[[nm]]
  for (a in f$pars) {
    for (x in f$xs) {
      add(paste0(nm, "_cdf"), c(x, a), do.call(f$p, c(list(x), as.list(a), lower.tail = TRUE)))
      add(paste0(nm, "_sf"), c(x, a), do.call(f$p, c(list(x), as.list(a), lower.tail = FALSE)))
    }
    for (p in ps) {
      add(paste0(nm, "_quantile"), c(p, a), do.call(f$q, c(list(p), as.list(a), lower.tail = TRUE)))
      add(paste0(nm, "_isf"), c(p, a), do.call(f$q, c(list(p), as.list(a), lower.tail = FALSE)))
    }
  }
}
# Discrete families: tails only (R's p/q functions at whole numbers).
for (a in list(c(20, 0.3), c(1000, 1e-3))) for (k in c(0, 2, 6, 15, 19)) {
  add("binom_cdf", c(k, a), pbinom(k, a[1], a[2])); add("binom_sf", c(k, a), pbinom(k, a[1], a[2], lower.tail = FALSE)) }
for (l in c(0.5, 40)) for (k in c(0, 3, 30, 100)) {
  add("pois_cdf", c(k, l), ppois(k, l)); add("pois_sf", c(k, l), ppois(k, l, lower.tail = FALSE)) }
# The subnormal case of OPEN-ITEMS (true value 1e308), and its neighbours.
for (q in c(1e-300, 1e-307, 1e-308, 1e-310)) add("f_isf", c(q, 2, 2), qf(q, 2, 2, lower.tail = FALSE))
add("ncf_isf", c(1e-308, 2, 2, 1), qf(1e-308, 2, 2, ncp = 1, lower.tail = FALSE))
writeLines(c(sprintf('{"r":"%s","values":[', getRversion()), paste(out, collapse = ",\n"), "]}"), file.path(here, "r2_reference.json"))
cat(length(out), "values written\n")
