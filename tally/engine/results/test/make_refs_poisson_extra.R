# Extra R reference values for the exact Poisson functions, beyond tally/docs/jobs/batch3/refs-batch3.json:
# very large counts, a null ratio other than 1, no events in the second group.
# Run from tally/: Rscript engine/results/test/make_refs_poisson_extra.R   (R 4.3.3, jsonlite)
library(jsonlite)
one <- function(x, T, conf) { r <- poisson.test(x, T, conf.level = conf); list(events = x, time = T, conf = conf, rate = unname(r$estimate), lower = r$conf.int[1], upper = r$conf.int[2]) }
two <- function(x, T, conf, r0 = 1) { r <- poisson.test(x, T, r = r0, conf.level = conf)
  list(events = x, time = T, conf = conf, ratio0 = r0, rateRatio = unname(r$estimate), lower = r$conf.int[1], upper = if (is.finite(r$conf.int[2])) r$conf.int[2] else NULL, p = r$p.value) }
out <- list(made_by = "engine/results/test/make_refs_poisson_extra.R", r = R.version.string,
  rate = list(one(1e6, 1, 0.95), one(1e8, 250.5, 0.99), one(1, 3, 0.95), one(3, 0.2, 0.999)),
  ratio = list(two(c(17, 31), c(1250.5, 1100.2), 0.95, 2), two(c(17, 31), c(1250.5, 1100.2), 0.95, 0.25), two(c(4, 0), c(10, 30), 0.95), two(c(7, 7), c(1, 1), 0.9),
    two(c(12, 30), c(100, 100), 0.95), two(c(1, 0), c(5, 5), 0.95), two(c(60000, 59000), c(1, 1.01), 0.95)))
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null"), "engine/results/test/refs-poisson-extra.json")
