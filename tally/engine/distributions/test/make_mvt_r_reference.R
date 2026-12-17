# Third reference for tally_mvt.mjs: R's ptukey and qtukey, and mvtnorm (GPL: numbers only, no code read).
# MIT License, Copyright (c) 2026 Daniel Brady. Run: Rscript test/make_mvt_r_reference.R > test/mvt_r_reference.tsv
suppressMessages(library(mvtnorm))
options(digits = 17)
out <- function(...) cat(paste(..., sep = "\t"), "\n", sep = "")
out("kind", "args", "value")
pts <- list(c(3.5, 4, 20, 1), c(3.876777, 3, 10, 1), c(2, 2, 1, 1), c(10, 2, 1, 1), c(4.5, 5, 2, 1), c(0.5, 3, 5, 1),
  c(6, 10, 30, 1), c(5, 20, 120, 1), c(7, 50, 15, 1), c(9, 100, 60, 1), c(3, 3, 7.5, 1), c(4, 6, 1000, 1),
  c(3.3, 3, 100000, 1), c(4, 4, Inf, 1), c(2.5, 10, Inf, 1), c(5, 3, 12, 2), c(4.25, 4, Inf, 3), c(15, 3, 3, 1),
  c(8, 5, 8, 1), c(12, 4, 25, 1))
for (p in pts) {
  a <- paste(p, collapse = ",")
  out("tukey_cdf", a, suppressWarnings(ptukey(p[1], p[2], p[3], p[4])))
  out("tukey_sf", a, suppressWarnings(ptukey(p[1], p[2], p[3], p[4], lower.tail = FALSE)))
  out("tukey_q95", a, suppressWarnings(qtukey(0.95, p[2], p[3], p[4])))
}
# Correlations that are not of the form l_i l_j.
R3 <- matrix(c(1, 0.5, 0.2, 0.5, 1, -0.3, 0.2, -0.3, 1), 3)
R5 <- 0.5^abs(outer(1:5, 1:5, "-"))
gb <- GenzBretz(maxpts = 5e7, abseps = 1e-8)
set.seed(1); out("mvt_two", "R3,2.3,12", pmvt(rep(-2.3, 3), rep(2.3, 3), df = 12, corr = R3, algorithm = gb)[1])
set.seed(1); out("mvt_two", "R3,2.3,Inf", pmvnorm(rep(-2.3, 3), rep(2.3, 3), corr = R3, algorithm = gb)[1])
out("mvt_one", "R3,1.9,12", pmvt(rep(-Inf, 3), rep(1.9, 3), df = 12, corr = R3, algorithm = TVPACK(1e-12))[1])
out("mvt_one", "R3,1.9,Inf", pmvnorm(rep(-Inf, 3), rep(1.9, 3), corr = R3, algorithm = TVPACK(1e-12))[1])
set.seed(1); out("mvt_two", "R5,2.6,20", pmvt(rep(-2.6, 5), rep(2.6, 5), df = 20, corr = R5, algorithm = gb)[1])
# One-sided with correlations of both signs, l = (0.6, -0.5) and (0.6, -0.5, 0.3): TVPACK is exact here.
L2 <- matrix(c(1, -0.3, -0.3, 1), 2)
L3 <- matrix(c(1, -0.3, 0.18, -0.3, 1, -0.15, 0.18, -0.15, 1), 3)
out("mvt_one", "L2,1.2,9", pmvt(rep(-Inf, 2), rep(1.2, 2), df = 9, corr = L2, algorithm = TVPACK(1e-12))[1])
out("mvt_one", "L3,0.8,7", pmvt(rep(-Inf, 3), rep(0.8, 3), df = 7, corr = L3, algorithm = TVPACK(1e-12))[1])
out("mvt_one", "L3,-1.1,Inf", pmvnorm(rep(-Inf, 3), rep(-1.1, 3), corr = L3, algorithm = TVPACK(1e-12))[1])
f <- function(x) { set.seed(1); pmvt(rep(-x, 3), rep(x, 3), df = 12, corr = R3, algorithm = gb)[1] - 0.95 }
out("maxt_q95", "R3,12", uniroot(f, c(2, 4), tol = 1e-10)$root)
cat("# ", R.version.string, ", mvtnorm ", as.character(packageVersion("mvtnorm")), "\n", sep = "")
