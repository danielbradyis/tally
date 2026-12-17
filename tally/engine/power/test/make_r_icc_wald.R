# Wald (1940) exact ICC interval, hand-written in R from Burdick and Graybill (1992) section 6.2, as the R reference for
# iccRange({ interval: 'wald' }). Reads the data sets in icc_wald_reference.json and writes r_icc_wald.json.
# Run (needs R and jsonlite): Rscript test/make_r_icc_wald.R   MIT, Copyright (c) 2026 Daniel Brady.
library(jsonlite)
ref <- fromJSON("test/icc_wald_reference.json", simplifyVector = FALSE)
wald <- function(groups, conf) {
  ns <- sapply(groups, length); k <- length(ns); N <- sum(ns); m <- sapply(groups, mean)
  msw <- sum(mapply(function(g, mu) sum((g - mu)^2), groups, m)) / (N - k)
  H <- function(r) { w <- ns * (1 - r) / (1 + (ns - 1) * r); yw <- sum(w * m) / sum(w); sum(w * (m - yw)^2) / ((k - 1) * msw) }
  a <- (1 - conf) / 2; fl <- -1 / (max(ns) - 1); st <- fl + 1e-9 * (1 - fl)
  lim <- function(cv) if (H(st) <= cv) fl else uniroot(function(r) H(r) - cv, c(st, 1 - 1e-12), tol = 1e-15, maxiter = 1000)$root
  c(lim(qf(1 - a, k - 1, N - k)), lim(qf(a, k - 1, N - k)))
}
out <- lapply(ref$cases, function(cs) list(id = cs$id, wald = wald(lapply(cs$y, unlist), cs$conf)))
writeLines(toJSON(list(R = R.version.string, cases = out), digits = NA, auto_unbox = TRUE), "test/r_icc_wald.json")
