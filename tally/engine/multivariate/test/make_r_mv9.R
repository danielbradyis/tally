# Set 9: the nearly collinear cases of mv9_mp.json through R: MASS::qda (predict, and CV = TRUE),
# MASS::lda(CV = TRUE), Box's M written out (log(det()) of the covariance matrices) and the
# Hotelling T-squared chart written out as qcc does (mahalanobis(), so solve() of S). Writes
# r_mv9.json with R's values and R's own error against the 60-digit mpmath answers (absolute for
# posteriors, relative to max(|value|, 1) otherwise), so the test uses R as the reference only
# where R is itself accurate to 1e-9.
# Run from tally/engine/multivariate: Rscript test/make_r_mv9.R   (R 4.3.3, MASS, jsonlite)
suppressMessages({ library(jsonlite); library(MASS) })
ref <- fromJSON("test/mv9_mp.json", simplifyVector = FALSE)
mtx <- function(L) do.call(rbind, lapply(L, function(r) unlist(r)))
err <- function(got, want) max(abs(got - want) / pmax(abs(want), 1))
aerr <- function(got, want) max(abs(got - want))
one <- function(cs) {
  Y <- mtx(cs$Y); g <- factor(unlist(cs$g)); n <- nrow(Y); p <- ncol(Y); G <- nlevels(g)
  q <- qda(Y, g); qp <- unname(predict(q, Y)$posterior)
  qcv <- unname(qda(Y, g, CV = TRUE)$posterior); lcv <- unname(lda(Y, g, CV = TRUE)$posterior)
  covs <- lapply(levels(g), function(k) cov(Y[g == k, , drop = FALSE])); cnt <- as.vector(table(g))
  ld <- sapply(covs, function(S) log(det(S)))
  pooled <- Reduce(`+`, Map(function(S, m) (m - 1) * S, covs, cnt)) / (n - G); pld <- log(det(pooled))
  M <- (n - G) * pld - sum((cnt - 1) * ld)
  C <- mtx(cs$chartY); t2i <- mahalanobis(C, colMeans(C), cov(C))
  k <- cs$chartSubgroupSize; m <- nrow(C) / k; sg <- rep(seq_len(m), each = k)
  mu <- t(sapply(seq_len(m), function(i) colMeans(C[sg == i, , drop = FALSE])))
  Sb <- Reduce(`+`, lapply(seq_len(m), function(i) cov(C[sg == i, , drop = FALSE]))) / m
  t2s <- k * mahalanobis(mu, colMeans(mu), Sb)
  list(id = cs$id, qdaPosterior = qp, cvQdaPosterior = qcv, cvLdaPosterior = lcv, boxM = M, boxLogDet = ld, boxPooledLogDet = pld,
       chartIndividualT2 = unname(t2i), chartSubgroupT2 = unname(t2s),
       rError = list(qdaPosterior = aerr(qp, mtx(cs$qdaPosterior)), cvQdaPosterior = aerr(qcv, mtx(cs$cvQdaPosterior)),
                     cvLdaPosterior = aerr(lcv, mtx(cs$cvLdaPosterior)), boxM = err(M, cs$boxM),
                     boxLogDet = err(c(ld, pld), c(unlist(cs$boxLogDet), cs$boxPooledLogDet)),
                     chartIndividualT2 = err(t2i, unlist(cs$chartIndividualT2)), chartSubgroupT2 = err(t2s, unlist(cs$chartSubgroupT2))))
}
out <- lapply(ref$cases, function(cs) tryCatch(one(cs), error = function(e) list(id = cs$id, refused = conditionMessage(e))))
writeLines(toJSON(list(note = paste("R", getRversion(), "MASS", packageVersion("MASS")), cases = out),
                  digits = I(17), auto_unbox = TRUE, pretty = FALSE), "test/r_mv9.json")
for (o in out) if (is.null(o$refused)) cat(o$id, sprintf("%s=%.0e", names(o$rError), unlist(o$rError)), "\n") else cat(o$id, "refused:", o$refused, "\n")
