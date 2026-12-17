# Reference numbers for distance-tests.mjs and ordination.mjs (numbers only; vegan and ca are
# GPL, no code from them enters Tally). Run from this folder: Rscript make_r_distance.R
# Needs R with vegan, ca, jsonlite, and node (the permutations come from Tally's own seeded
# generator, perms-cli.mjs, and are handed to vegan as a supplied matrix, so P must agree exactly).
suppressMessages({ library(vegan); library(ca); library(jsonlite) })
source("synthetic_data.R")  # synthetic stand-in for iris (licence: NOTES.md)
perms <- function(n, B, seed, strata = NULL) {
  args <- c("perms-cli.mjs", n, B, seed, if (!is.null(strata)) paste(strata, collapse = ","))
  out <- system2("node", args, stdout = TRUE)
  do.call(rbind, lapply(strsplit(out, " "), as.integer))
}
tab <- function(a) { d <- as.data.frame(a); list(term = rownames(d), df = d$Df, ss = d$SumOfSqs, r2 = d$R2, F = d$F, p = d[["Pr(>F)"]]) }
cases <- list()
set.seed(20261119)

# 1-3: PERMANOVA on Bray-Curtis counts, two factors and a covariate, unbalanced.
n <- 24
A <- rep(c("a", "b", "c"), times = c(9, 8, 7)); B <- rep(c("x", "y"), 12); x <- round(rnorm(n), 3)
Y <- matrix(rpois(n * 5, lambda = rep(c(3, 6, 9), times = c(9, 8, 7))), n) + 1L
dat <- data.frame(A, B, x); D <- vegdist(Y, "bray")
P <- perms(n, 199, 11)
for (by in c("terms", "margin")) {
  a <- adonis2(D ~ A + B + x, dat, permutations = P, by = by)
  cases[[length(cases) + 1]] <- list(id = paste0("permanova.bray.", by), fn = "permanova", Y = Y, dist = "bray", data = dat,
    terms = c("A", "B", "x"), by = by, B = 199, seed = 11, expect = tab(a))
}
for (by in c("terms", "margin")) {
  a <- adonis2(D ~ A * B, dat, permutations = P, by = by)
  cases[[length(cases) + 1]] <- list(id = paste0("permanova.bray.AxB.", by), fn = "permanova", Y = Y, dist = "bray", data = dat,
    terms = c("A", "B", "A:B"), by = by, B = 199, seed = 11, expect = tab(a))
}
a <- adonis2(D ~ A + B + x, dat, permutations = P, by = NULL)
cases[[length(cases) + 1]] <- list(id = "permanova.bray.overall", fn = "permanova", Y = Y, dist = "bray", data = dat,
  terms = c("A", "B", "x"), by = "overall", B = 199, seed = 11, expect = tab(a))

# 4: one factor, Euclidean, permutations within strata (blocks).
n2 <- 20; Z <- matrix(rnorm(n2 * 3), n2); g <- rep(c("p", "q"), 10); blk <- rep(c("k1", "k2", "k3", "k4"), each = 5)
Z[g == "q", 1] <- Z[g == "q", 1] + 1
P2 <- perms(n2, 299, 13, blk)
a <- adonis2(dist(Z) ~ g, data.frame(g), permutations = P2)
cases[[length(cases) + 1]] <- list(id = "permanova.euclid.strata", fn = "permanova", Y = Z, dist = "euclidean", data = data.frame(g),
  terms = "g", by = "terms", B = 299, seed = 13, strata = blk, expect = tab(a))

# 5-6: PERMDISP (betadisper, centroid) with the permutation test, Bray and Euclidean.
for (adj in c(FALSE, TRUE)) {
  bd <- betadisper(D, factor(A), type = "centroid", bias.adjust = adj)
  pt <- permutest(bd, permutations = P)
  cases[[length(cases) + 1]] <- list(id = paste0("permdisp.bray.adj", adj), fn = "permdisp", Y = Y, dist = "bray", groups = A,
    biasAdjust = adj, B = 199, seed = 11, expect = list(distances = unname(bd$distances), meanDistance = unname(tapply(bd$distances, A, mean)),
      F = pt$tab$F[1], df1 = pt$tab$Df[1], df2 = pt$tab$Df[2], pF = anova(bd)[["Pr(>F)"]][1], p = pt$tab[["Pr(>F)"]][1]))
}

# 7-8: Mantel, Pearson and Spearman (Bray of Y against Euclidean of the covariate and a noisy copy).
E <- dist(cbind(x, x + rnorm(n, sd = 0.5)))
for (m in c("pearson", "spearman")) {
  mt <- mantel(D, E, method = m, permutations = P)
  cases[[length(cases) + 1]] <- list(id = paste0("mantel.", m), fn = "mantel", Y = Y, dist = "bray", D2 = as.matrix(E),
    method = m, B = 199, seed = 11, expect = list(statistic = mt$statistic, p = mt$signif))
}

# 9-10: Procrustes and PROTEST.
Xc <- matrix(rnorm(15 * 2), 15); Yc <- Xc %*% matrix(c(cos(1), sin(1), -sin(1), cos(1)), 2) * 2 + matrix(rnorm(30, sd = 0.4), 15)
for (sc in c(TRUE, FALSE)) {
  pr <- procrustes(Xc, Yc, scale = sc)
  cases[[length(cases) + 1]] <- list(id = paste0("procrustes.scale", sc), fn = "procrustes", X = Xc, Y = Yc, scale = sc,
    expect = list(ss = pr$ss, scale = pr$scale, rotation = pr$rotation, translation = as.numeric(pr$translation), rmse = summary(pr)$rmse))
}
ps <- procrustes(Xc, Yc, symmetric = TRUE)
P3 <- perms(15, 199, 17)
pt <- protest(Xc, Yc, permutations = P3)
cases[[length(cases) + 1]] <- list(id = "protest", fn = "protest", X = Xc, Y = Yc, B = 199, seed = 17,
  expect = list(ss = ps$ss, statistic = pt$t0, p = pt$signif))

# 11: correspondence analysis (ca::ca; vegan::cca eigenvalues; chisq.test).
N <- matrix(c(16, 22, 8, 5, 9, 31, 12, 4, 3, 10, 25, 14, 7, 6, 11, 20), 4, byrow = TRUE)
cc <- ca(N); vc <- cca(N); ch <- suppressWarnings(chisq.test(N, correct = FALSE))
cases[[length(cases) + 1]] <- list(id = "ca", fn = "ca", N = N, expect = list(singularValues = cc$sv, eigenvalues = unname(vc$CA$eig),
  totalInertia = vc$tot.chi, rowMass = cc$rowmass, colMass = cc$colmass, rowInertia = cc$rowinertia, colInertia = cc$colinertia,
  rowStandard = cc$rowcoord, colStandard = cc$colcoord, chi2 = unname(ch$statistic), p = ch$p.value))

# 12: Box's M (base R written here from Box 1949 and Rencher 7.3.2; no package).
boxm <- function(X, g) {
  lv <- unique(g); p <- ncol(X); N <- nrow(X); k <- length(lv); ni <- sapply(lv, function(l) sum(g == l))
  S <- lapply(lv, function(l) cov(X[g == l, , drop = FALSE]))
  Sp <- Reduce(`+`, Map(function(s, m) (m - 1) * s, S, ni)) / (N - k)
  M <- (N - k) * log(det(Sp)) - sum((ni - 1) * sapply(S, function(s) log(det(s))))
  c1 <- (sum(1 / (ni - 1)) - 1 / (N - k)) * (2 * p^2 + 3 * p - 1) / (6 * (p + 1) * (k - 1))
  c2 <- (p - 1) * (p + 2) / (6 * (k - 1)) * (sum(1 / (ni - 1)^2) - 1 / (N - k)^2)
  d1 <- p * (p + 1) * (k - 1) / 2
  if (c2 > c1^2) { d2 <- (d1 + 2) / (c2 - c1^2); Fv <- M / (d1 / (1 - c1 - d1 / d2)) }
  else { d2 <- (d1 + 2) / (c1^2 - c2); b <- d2 / (1 - c1 + 2 / d2); Fv <- d2 * M / (d1 * (b - M)) }
  list(M = M, chi2 = M * (1 - c1), df = d1, pchi = pchisq(M * (1 - c1), d1, lower.tail = FALSE), F = Fv, df2 = d2, pF = pf(Fv, d1, d2, lower.tail = FALSE))
}
fl <- synFlowers(); ir <- fl$X; sp <- as.character(fl$group)
cases[[length(cases) + 1]] <- list(id = "boxM.flowers", fn = "boxM", X = ir, groups = sp, expect = boxm(ir, sp))
X3 <- matrix(rnorm(31 * 2), 31); g3 <- rep(c("u", "v"), times = c(12, 19)); X3[g3 == "v", ] <- X3[g3 == "v", ] * 1.6
cases[[length(cases) + 1]] <- list(id = "boxM.small", fn = "boxM", X = X3, groups = g3, expect = boxm(X3, g3))

out <- list(made = paste("R", getRversion(), "vegan", packageVersion("vegan"), "ca", packageVersion("ca")), cases = cases)
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, matrix = "rowmajor", dataframe = "columns"), "r_distance.json")
cat("wrote", length(cases), "cases\n")
