# engine-fix-1 job J (item 16): reference numbers for smallest-p.test.mjs. R 4.3.3 base only (full enumeration).
# Run: Rscript smallest-p-refs.R
perms <- function(v) { if (length(v) <= 1) return(list(v)); out <- list(); for (i in seq_along(v)) for (p in perms(v[-i])) out[[length(out) + 1]] <- c(v[i], p); out }
transect <- function(n) { W <- matrix(0, n, n); for (i in 1:(n - 1)) { W[i, i + 1] <- 1; W[i + 1, i] <- 1 }; W }
moran <- function(x, W) { z <- x - mean(x); length(x) / sum(W) * sum(W * outer(z, z)) / sum(z^2) }
geary <- function(x, W) { z <- x - mean(x); (length(x) - 1) / (2 * sum(W)) * sum(W * outer(x, x, function(a, b) (a - b)^2)) / sum(z^2) }
show <- function(label, x, W) {
  P <- perms(x); I <- sapply(P, moran, W = W); C <- sapply(P, geary, W = W); N <- length(P); tol <- 1e-9
  cat(label, ": orderings", N, "\n")
  cat("  Moran: at the largest I", sum(I >= max(I) - tol), " at the smallest I", sum(I <= min(I) + tol),
      " smallest p positive", format(sum(I >= max(I) - tol) / N, digits = 10), " negative", format(sum(I <= min(I) + tol) / N, digits = 10),
      " two-sided", format(min(1, 2 * min(sum(I >= max(I) - tol), sum(I <= min(I) + tol)) / N), digits = 10), "\n")
  cat("  Geary: at the smallest C", sum(C <= min(C) + tol), " at the largest C", sum(C >= max(C) - tol),
      " smallest p positive", format(sum(C <= min(C) + tol) / N, digits = 10), " negative", format(sum(C >= max(C) - tol) / N, digits = 10),
      " two-sided", format(min(1, 2 * min(sum(C <= min(C) + tol), sum(C >= max(C) - tol)) / N), digits = 10), "\n")
}
show("transect of 4, x = 1:4", 1:4, transect(4))
show("transect of 5, x = 1:5", 1:5, transect(5))
show("transect of 6, x = c(1, 2, 4, 7, 11, 16)", c(1, 2, 4, 7, 11, 16), transect(6))
show("transect of 5 with ties, x = c(1, 1, 2, 3, 3)", c(1, 1, 2, 3, 3), transect(5))
cat("Monte Carlo, M = 999 (Phipson and Smyth 2010, (b + 1)/(M + 1)): one-sided", 1 / 1000, " two-sided", 2 / 1000, "\n")
