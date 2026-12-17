# R cross-check 2 for tally/engine/multivariate: prcomp, cmdscale, hclust (Ward = ward.D2, average,
# complete: every linkage Tally builds), cophenetic, cutree and dist (Euclidean). Base R only (stats);
# vegan is not used (GPL). Numbers only: R is not shipped, linked or read by Tally.
# Data (no package data set, by the data rule): a seeded synthetic 50 x 4 set on different scales
# with correlated columns, a seeded wide matrix, and a Manhattan distance matrix (non-Euclidean,
# so classical scaling meets negative eigenvalues). Run: Rscript test/make_r2_check.R (writes r2_check.json)
args <- commandArgs(trailingOnly = FALSE)
here <- dirname(sub("^--file=", "", args[grep("^--file=", args)]))
j <- function(x) {
  if (is.list(x)) {
    if (!is.null(names(x))) return(paste0("{", paste(sprintf('"%s":%s', names(x), vapply(x, j, "")), collapse = ","), "}"))
    return(paste0("[", paste(vapply(x, j, ""), collapse = ","), "]"))
  }
  if (is.matrix(x)) return(j(lapply(seq_len(nrow(x)), function(i) unname(x[i, ]))))
  if (is.character(x)) return(if (length(x) == 1) sprintf('"%s"', x) else paste0("[", paste(sprintf('"%s"', x), collapse = ","), "]"))
  if (is.logical(x)) return(tolower(as.character(x)))
  v <- sprintf("%.17g", unname(x)); if (length(x) == 1) v else paste0("[", paste(v, collapse = ","), "]")
}
set.seed(20261119)
F <- matrix(rnorm(50 * 2), 50, 2)
X <- round(cbind(8 + 4 * F[, 1], 170 + 80 * F[, 1] + 30 * rnorm(50), 65 + 14 * F[, 2], 21 + 6 * F[, 1] + 5 * F[, 2] + 3 * rnorm(50)), 2)
 W <- matrix(round(rnorm(5 * 8, 10, 3), 3), 5, 8)
cases <- list()
for (s in c(FALSE, TRUE)) for (nm in c("synthetic", "wide")) {
  M <- if (nm == "synthetic") X else W
  p <- prcomp(M, scale. = s); k <- min(nrow(M) - 1, ncol(M))
  cases[[length(cases) + 1]] <- list(id = sprintf("prcomp.%s.%s", nm, if (s) "cor" else "cov"), fn = "pca",
    args = list(X = M, scale = s), tol = 1e-10,
    expect = list(sdev = p$sdev[1:k], rotation = p$rotation[, 1:k, drop = FALSE], scores = p$x[, 1:k, drop = FALSE]))
}
DE <- as.matrix(dist(X)); DM <- as.matrix(dist(X[1:15, ], method = "manhattan"))
cases[[length(cases) + 1]] <- list(id = "dist.euclidean.synthetic", fn = "euclidean", args = list(X = X), tol = 1e-14, expect = list(D = DE))
for (nm in c("euclid", "manhattan")) {
  D <- if (nm == "euclid") DE else DM
  for (k in c(2, 3)) {
    m <- cmdscale(D, k = k, eig = TRUE)
    cases[[length(cases) + 1]] <- list(id = sprintf("cmdscale.%s.k%d", nm, k), fn = "cmdscale", args = list(D = D, k = k), tol = 1e-9,
      expect = list(points = m$points, eig = m$eig, GOF = m$GOF, negative = sum(m$eig < -1e-9 * m$eig[1])))
  }
}
for (nm in c("euclid", "manhattan")) for (meth in c("ward.D2", "average", "complete")) {
  D <- if (nm == "euclid") DE else DM; n <- nrow(D)
  h <- hclust(as.dist(D), method = meth)
  mg <- h$merge; conv <- function(v) ifelse(v < 0, -v - 1, n + v - 1)
  cases[[length(cases) + 1]] <- list(id = sprintf("hclust.%s.%s", nm, meth), fn = "hclust",
    args = list(D = D, method = c(ward.D2 = "ward", average = "average", complete = "complete")[[meth]]), tol = 1e-12,
    expect = list(height = h$height, merge = lapply(seq_len(n - 1), function(i) sort(conv(mg[i, ]))),
      cophenetic = as.matrix(cophenetic(h)), cut = lapply(2:6, function(k) unname(cutree(h, k = k)))))
}
writeLines(sprintf('{"r":"%s","cases":%s}', getRversion(), j(cases)), file.path(here, "r2_check.json"))
cat(length(cases), "cases\n")
