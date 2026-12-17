# R reference numbers for the asymptotic Hodges-Lehmann interval (the normal path of hodgesLehmann).
# Run: Rscript make_r_hl.R   (writes r_hl.json beside it). Base R only; R 4.3.3 on 19 November 2026.
# R is GPL: used here only to compute reference numbers; no R code is copied into Tally.
# Each case is a path where R's wilcox.test uses its asymptotic interval: ties, zeros, or 50 or more values.
set.seed(20261119)
cases <- list()
add <- function(id, x, y = NULL, conf = 0.95) {
  w <- suppressWarnings(if (is.null(y)) wilcox.test(x, conf.int = TRUE, conf.level = conf)
                        else wilcox.test(x, y, conf.int = TRUE, conf.level = conf))
  cases[[length(cases) + 1]] <<- list(id = id, x = x, y = if (is.null(y)) NA else y, conf = conf,
    ci = as.numeric(w$conf.int), achievedConf = attr(w$conf.int, "conf.level"), estimate = unname(w$estimate))
}
add("one.ties.60", round(rnorm(60, 0.4, 1), 1))
add("one.noties.80.c90", rnorm(80, 1, 2), conf = 0.90)
add("one.ties.12", c(1.2, 0.4, -0.3, 1.2, 2.5, 0.4, 3.1, -1.0, 0.8, 1.2, 2.2, 0.6))
add("one.zeros.15", c(0, 0, 1.5, 2.1, -0.4, 0.9, 3.3, 1.1, 0, 2.7, -1.2, 0.5, 1.8, 2.4, 0.7))
add("one.tiny.3", c(1, 1, 2))
add("two.ties.55.60", round(rnorm(55, 10.5, 2), 1), round(rnorm(60, 10, 2), 1))
add("two.ties.8.7", c(3.1, 4.2, 4.2, 5.0, 6.3, 6.3, 7.1, 8.0), c(2.0, 3.1, 3.1, 4.2, 4.9, 5.5, 6.0))
add("two.noties.51.40.c99", rnorm(51, 2, 1), rnorm(40, 1.5, 1), conf = 0.99)
add("two.end.1.59", 1, 2:60)
writeLines(jsonlite::toJSON(list(meta = list(r = R.version.string, made = "2026-11-19"), cases = cases),
  auto_unbox = TRUE, digits = NA, na = "null", pretty = TRUE), "r_hl.json")
