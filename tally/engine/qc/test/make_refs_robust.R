# References for robust.mjs (algorithm A, u(x_pt), robust scores). R 4.3.3, metRology 0.9.29.2.
# Synthetic data from fixed seeds; no book or package data. Run: Rscript make_refs_robust.R > refs-robust.json
suppressMessages(library(metRology))
set.seed(20261119)
sets <- list(
  normal12 = rnorm(12, 50, 2),
  outliers20 = c(rnorm(17, 10, 0.5), 14.2, 3.1, 16.8),
  skew30 = rlnorm(30, 1, 0.4),
  heavy15 = 100 + 3 * rt(15, 2),
  small6 = c(4.1, 4.3, 3.9, 4.0, 5.6, 4.2)
)
# Second implementation with ISO printed constants and both stopping rules (same author as the engine; R by hand).
isoA <- function(x, stop = "converged", tol = 1e-12) {
  p <- length(x); xs <- median(x); ss <- 1.483 * median(abs(x - xs)); it <- 0
  repeat {
    d <- 1.5 * ss; z <- pmin(pmax(x, xs - d), xs + d); xn <- mean(z); sn <- 1.134 * sqrt(sum((z - xn)^2) / (p - 1)); it <- it + 1
    if (stop == "iso") { q <- 10^(floor(log10(sn)) - 2); done <- round(sn / q) == round(ss / q) && round(xn / q) == round(xs / q) }
    else done <- abs(xn - xs) <= tol * sn && abs(sn - ss) <= tol * sn
    xs <- xn; ss <- sn; if (done || it >= 1000) break
  }
  list(x = xs, s = ss, it = it)
}
# Independent of the iteration: solve the fixed-point equations directly with nested uniroot.
# For s, x*(s) solves mean(clamp(x, x* +/- 1.5 s)) = x* (monotone); then s solves 1.134 sd(clamp) = s.
# fixA takes the root inside the bracket [s0/20, 20 s0]; uniroot stops with an error if the bracket holds none.
fixA <- function(x, cs = 1.134) {
  clampAt <- function(m, s) pmin(pmax(x, m - 1.5 * s), m + 1.5 * s)
  xOf <- function(s) uniroot(function(m) mean(clampAt(m, s)) - m, range(x), tol = 1e-15)$root
  g <- function(s) cs * sd(clampAt(xOf(s), s)) - s
  s0 <- 1.483 * mad(x, constant = 1); lo <- s0 / 20; hi <- s0 * 20
  sr <- uniroot(g, c(lo, hi), tol = 1e-15)$root
  list(x = xOf(sr), s = sr)
}
num <- function(v) formatC(v, digits = 17, format = "g")
vec <- function(v) paste0("[", paste(num(v), collapse = ","), "]")
out <- c()
for (nm in names(sets)) {
  x <- sets[[nm]]; p <- length(x)
  m <- algA(x, k = 1.5, tol = 1e-14, maxiter = 1000)
  a <- isoA(x); b <- isoA(x, "iso"); f <- fixA(x)
  xpt <- a$x; spt <- a$s; u <- 1.25 * spt / sqrt(p); U <- 2 * u
  ux <- rep(0.3, p); Ux <- 2 * ux
  out <- c(out, sprintf('"%s":{"x":%s,"metrology":{"mu":%s,"s":%s},"iso":{"x":%s,"s":%s},"fixed":{"x":%s,"s":%s},"isoStop":{"x":%s,"s":%s,"it":%d},"u":%s,"z":%s,"zPrime":%s,"zeta":%s,"en":%s}',
    nm, vec(x), num(m$mu), num(m$s), num(a$x), num(a$s), num(f$x), num(f$s), num(b$x), num(b$s), b$it, num(u),
    vec((x - xpt) / spt), vec((x - xpt) / sqrt(spt^2 + u^2)), vec((x - xpt) / sqrt(ux^2 + u^2)), vec((x - xpt) / sqrt(Ux^2 + U^2))))
}
cat('{"generator":"make_refs_robust.R","R":"', as.character(getRversion()), '","metRology":"', as.character(packageVersion("metRology")), '","cases":{', paste(out, collapse = ","), '}}\n', sep = "")
