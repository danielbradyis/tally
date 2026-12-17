# Reference numbers for msd.mjs (MSD dissolution comparison, Tsong et al. 1996). Written separately from the engine,
# base R only (solve, qf, pf, cov); synthetic profiles from fixed seeds, no book or package data.
# If disprofas is installed (R_LIBS), its mimcr() results are stored alongside as a second tool.
# Run: R_LIBS=/tmp/Rlib Rscript make_refs_msd.R > refs-msd.json
library(jsonlite)

gen <- function(seed, n, mu, sds, rho) {
  set.seed(seed)
  p <- length(mu)
  C <- outer(1:p, 1:p, function(i, j) rho^abs(i - j)) * outer(sds, sds)
  z <- matrix(rnorm(n * p), n, p) %*% chol(C)
  round(sweep(z, 2, mu, "+"), 6)
}

msd_ref <- function(R, T, maxDiff = 10, conf = 0.9) {
  nR <- nrow(R); nT <- nrow(T); p <- ncol(R); N <- nR + nT
  S <- ((nR - 1) * cov(R) + (nT - 1) * cov(T)) / (N - 2)
  Si <- solve(S)
  d <- colMeans(T) - colMeans(R)
  dg <- rep_len(maxDiff, p)
  dm <- sqrt(drop(t(d) %*% Si %*% d)); lim <- sqrt(drop(t(dg) %*% Si %*% dg))
  K <- nR * nT / N * (N - p - 1) / ((N - 2) * p)
  Fc <- qf(conf, p, N - p - 1)
  # bounds by direct maximisation and minimisation over the ellipsoid boundary (Lagrange: y = d (1 +/- c))
  cc <- sqrt(Fc / (K * dm^2))
  yU <- d * (1 + cc); yL <- d * (1 - cc)
  up <- sqrt(drop(t(yU) %*% Si %*% yU))
  lo <- if (cc >= 1) 0 else sqrt(drop(t(yL) %*% Si %*% yL))
  T2 <- nR * nT / N * dm^2; F <- K * dm^2
  list(ref = R, test = T, maxDiff = maxDiff, confidence = conf,
       meanRef = colMeans(R), meanTest = colMeans(T), pooledCov = S, msd = dm, msdLimit = lim, K = K, fCrit = Fc,
       lower = lo, upper = up, similar = up <= lim, boundUpper = yU, boundLower = yL,
       hotellingT2 = T2, F = F, pValue = pf(F, p, N - p - 1, lower.tail = FALSE))
}

mu1 <- c(22, 41, 58, 71, 80)
cases <- list()
R <- gen(20261121, 12, mu1, c(4, 4.5, 4, 3.5, 3), 0.6); T <- gen(20261122, 12, mu1 + c(2, 3, 2, 2, 1), c(4, 4.5, 4, 3.5, 3), 0.6)
cases$similar <- msd_ref(R, T)
T <- gen(20261123, 12, mu1 + c(16, 18, 12, 6, 3), c(4, 4.5, 4, 3.5, 3), 0.6)
cases$dissimilar <- msd_ref(R, T)
R6 <- gen(20261124, 12, c(15, 30, 45, 60, 72, 81), c(3, 4, 4, 4, 3, 2.5), 0.5); T6 <- gen(20261125, 10, c(18, 34, 47, 61, 71, 80), c(3, 4, 4, 4, 3, 2.5), 0.5)
cases$unequal <- msd_ref(R6, T6)
cases$perPoint <- msd_ref(R6, T6, maxDiff = c(15, 12, 10, 10, 8, 8), conf = 0.95)
T0 <- gen(20261126, 12, mu1 + 0.2, c(4, 4.5, 4, 3.5, 3), 0.6)
cases$nearZero <- msd_ref(R, T0)
R3 <- gen(20261127, 4, mu1[1:3], c(4, 4, 4), 0.3); T3 <- gen(20261128, 4, mu1[1:3] + 1, c(4, 4, 4), 0.3)
cases$smallDf <- msd_ref(R3, T3)   # N - p - 1 = 4

# disprofas::mimcr (GPL), a second tool, when available: its region covers (1 - signif) 100 %, so signif = 1 - conf;
# bounds widened so every point is used (all means here lie between 1 and 85 anyway)
second <- NULL
if (requireNamespace("disprofas", quietly = TRUE)) {
  second <- list(version = as.character(packageVersion("disprofas")), cases = list())
  for (nm in names(cases)) {
    cs <- cases[[nm]]
    if (length(cs$maxDiff) > 1) next
    p <- ncol(cs$ref)
    long <- rbind(data.frame(type = "R", tablet = seq_len(nrow(cs$ref)), cs$ref), data.frame(type = "T", tablet = seq_len(nrow(cs$test)), cs$test))
    names(long)[3:(2 + p)] <- paste0("t.", seq_len(p) * 10)
    long$type <- factor(long$type, levels = c("R", "T"))
    res <- tryCatch(disprofas::mimcr(long, tcol = 3:(2 + p), grouping = "type", mtad = cs$maxDiff,
                                     signif = 1 - cs$confidence, bounds = c(0, 100)),
                    error = function(e) conditionMessage(e))
    second$cases[[nm]] <- if (is.character(res)) list(error = res) else
      c(as.list(res$Parameters), list(similar = unname(res$Similarity[1]), ci = res$NR.CI$CI))
  }
}
cat(toJSON(list(source = "make_refs_msd.R", R = R.version.string, cases = cases, disprofas = second),
           digits = NA, auto_unbox = TRUE, matrix = "rowmajor"))
