# R cross-check for tally/engine/linalg on ill-conditioned matrices. Base R only: qr (LAPACK = TRUE,
# column-pivoted dgeqp3, the same pivoting rule as Tally; and the default LINPACK rank at tol 1e-7),
# chol, svd, eigen (symmetric), solve. Numbers only: R is not shipped, linked or read by Tally.
# Run: Rscript test/make_r_check.R   (writes r_check.json beside it)
args <- commandArgs(trailingOnly = FALSE)
here <- dirname(sub("^--file=", "", args[grep("^--file=", args)]))
num <- function(x) { v <- sprintf("%.17g", unname(as.vector(x))); v }
vecj <- function(x) paste0("[", paste(num(x), collapse = ","), "]")
matj <- function(m) paste0("[", paste(apply(m, 1, vecj), collapse = ","), "]")
hilbert <- function(n) outer(1:n, 1:n, function(i, j) 1 / (i + j - 1))
vander <- function(x, p) outer(x, 0:(p - 1), "^")
set.seed(20261119)
Z <- matrix(rnorm(40 * 4), 40, 4)
near <- cbind(Z, Z[, 1] + Z[, 2] + 1e-9 * rnorm(40))          # near-dependent fifth column
defic <- cbind(Z, Z[, 1] - 2 * Z[, 3])                       # exactly dependent (rank 4)
mats <- list(hilbert8 = hilbert(8), hilbert10 = hilbert(10), hilbert12 = hilbert(12),
             vander8 = vander(seq(0, 1, length.out = 8), 8), vander_rect = vander(seq(1, 2, length.out = 20), 7),
             near = near, deficient = defic)
spd <- list(hilbert8 = hilbert(8), hilbert10 = hilbert(10), near_xtx = crossprod(near),
            scaled = diag(10^(0:7)) %*% hilbert(8)[, 8:1] %*% hilbert(8)[8:1, ] %*% diag(10^(0:7)) + diag(8))
out <- character(0)
for (nm in names(mats)) {
  A <- mats[[nm]]; s <- svd(A); d <- s$d
  q <- qr(A, LAPACK = TRUE); k <- min(dim(A))
  Rf <- qr.R(q)
  parts <- c(sprintf('"id":"%s","A":%s,"cond":%s', nm, matj(A), num(d[1] / d[length(d)])),
    sprintf('"svd":{"d":%s,"u":%s,"v":%s}', vecj(d), matj(s$u), matj(s$v)),
    sprintf('"qr":{"pivot":%s,"Rabs":%s,"rank7":%d}', vecj(q$pivot - 1), matj(abs(Rf)), qr(A, tol = 1e-7)$rank))
  if (nrow(A) == ncol(A)) {
    b <- A %*% rep(1, ncol(A))
    x <- tryCatch(solve(A, b), error = function(e) NULL)
    parts <- c(parts, if (is.null(x)) '"solve":null' else sprintf('"solve":{"b":%s,"x":%s}', vecj(b), vecj(x)))
  }
  out <- c(out, paste0("{", paste(parts, collapse = ","), "}"))
}
sym <- character(0)
for (nm in names(spd)) {
  A <- spd[[nm]]; A <- (A + t(A)) / 2; e <- eigen(A, symmetric = TRUE)
  L <- tryCatch(t(chol(A)), error = function(e) NULL)
  sym <- c(sym, sprintf('{"id":"%s","A":%s,"cond":%s,"eigen":%s,"L":%s}', nm, matj(A), num(max(e$values) / min(e$values)),
    vecj(rev(e$values)), if (is.null(L)) "null" else matj(L)))
}
writeLines(sprintf('{"r":"%s","rect":[%s],"sym":[%s]}', getRversion(), paste(out, collapse = ",\n"), paste(sym, collapse = ",\n")), file.path(here, "r_check.json"))
cat(length(out), "rectangular,", length(sym), "symmetric\n")
