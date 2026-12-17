# Reference numbers for set 5: RDA and CCA tests by term, margin and axis and scaled scores
# (vegan anova.cca, scores), MCA supplementary points (ca::mjca supcol, FactoMineR MCA quali.sup
# and ind.sup) and PERMDISP by spatial median (vegan betadisper type = "median", and a spatial
# median polished here by Newton's method). Numbers only: vegan, ca and FactoMineR are GPL, no
# code from them enters Tally. Run from this folder: Rscript make_r_mv5.R (needs R with vegan,
# ca, FactoMineR, jsonlite, and node: the permutations come from Tally's seeded generator).
suppressMessages({ library(vegan); library(ca); library(FactoMineR); library(jsonlite) })
source("synthetic_data.R")
perms <- function(n, B, seed) {
  out <- system2("node", c("perms-cli.mjs", n, B, seed), stdout = TRUE)
  do.call(rbind, lapply(strsplit(out, " "), as.integer))
}
um <- function(M) { if (!is.data.frame(M)) M <- unclass(M); M <- as.matrix(M); d <- dim(M); M <- as.numeric(M); dim(M) <- d; M }
cases <- list()
add <- function(x) cases[[length(cases) + 1]] <<- x

# 1. Constrained ordination: tests by term, margin, axis; scores with scaling 1 to 3.
mw <- synMeadow(); env <- mw$env; Y <- um(mw$Y)
set.seed(51); env$z <- round(rnorm(nrow(Y)), 3)
data <- list(A1 = env$A1, Management = as.character(env$Management), Use = as.character(env$Use), z = env$z)
P <- perms(nrow(Y), 999, 7)
tab <- function(a) list(df = a$Df, inertia = a[[2]], F = a$F, p = a[["Pr(>F)"]])
con <- function(id, fn, m, terms, conds, scale = FALSE, scores = FALSE) {
  ex <- list(terms = tab(anova(m, by = "terms", permutations = P)), margin = tab(anova(m, by = "margin", permutations = P)),
    axis = tab(anova(m, by = "axis", permutations = P)))
  if (scores) for (s in 1:3) {
    sc <- scores(m, choices = seq_along(m$CCA$eig), display = c("sp", "wa", "lc", "bp"), scaling = s)
    ex[[paste0("scaling", s)]] <- list(species = um(sc$species), sites = um(sc$sites), constraints = um(sc$constraints),
      biplot = um(sc$biplot), const = if (is.null(attr(sc, "const"))) 1 else attr(sc, "const"))
  }
  ex$u <- um(m$CCA$u)
  add(list(id = id, fn = fn, Y = Y, data = data, terms = terms, conditions = conds, scale = scale, B = 999, seed = 7, expect = ex))
}
con("rda.A1+Management", "rda", rda(Y ~ A1 + Management, env), c("A1", "Management"), list(), scores = TRUE)
con("rda.scaled.partial", "rda", rda(Y ~ A1 + Management + Condition(Use), env, scale = TRUE), c("A1", "Management"), list("Use"), TRUE, scores = TRUE)
con("cca.A1+Management", "cca", cca(Y ~ A1 + Management, env), c("A1", "Management"), list(), scores = TRUE)
con("cca.partial", "cca", cca(Y ~ A1 + Management + Condition(Use), env), c("A1", "Management"), list("Use"), scores = TRUE)
con("rda.z+Use", "rda", rda(Y ~ z + Use, env), c("z", "Use"), list())
con("cca.z+Use.partialA1", "cca", cca(Y ~ z + Use + Condition(A1), env), c("z", "Use"), list("A1"))
con("rda.A1*Management", "rda", rda(Y ~ A1 * Management, env), c("A1", "Management", "A1:Management"), list())

# 2. MCA supplementary points: survey with two made-up supplementary variables.
D <- synSurvey()
set.seed(52)
S <- ifelse(as.integer(D$A) + rnorm(871) > 3.2, "m", "f")
Age <- cut(as.integer(D$B) + as.integer(D$C) + rnorm(871, sd = 2), c(-Inf, 4.5, 7, Inf), labels = c("young", "mid", "old"))
DS <- data.frame(D, S = factor(S), Age = factor(Age))
act <- lapply(D, as.character); sup <- list(S = S, Age = as.character(Age))
for (lam in c("indicator", "Burt")) {
  mj <- mjca(DS, lambda = lam, supcol = 5:6, nd = NA)
  J <- 20; s <- (J + 1):(J + 5)
  add(list(id = paste0("mca.supcol.", lam), fn = "mcaSupCol", columns = act, sup = sup, lambda = lam,
    expect = list(levels = mj$levelnames[s], activeStandard = um(mj$colcoord[1:J, ]), supStandard = um(mj$colcoord[s, ]),
      supPrincipal = if (lam == "Burt") um(mj$colpcoord[s, ]) else NULL)))
}
fm <- MCA(DS, quali.sup = 5:6, ncp = 12, graph = FALSE)
add(list(id = "mca.supcol.factominer", fn = "mcaSupColFM", columns = act, sup = sup,
  expect = list(levels = rownames(fm$quali.sup$coord), activePrincipal = um(fm$var$coord), supPrincipal = um(fm$quali.sup$coord), sv = sqrt(fm$eig[1:12, 1]))))
fi <- MCA(D, ind.sup = 1:12, ncp = 12, graph = FALSE)
add(list(id = "mca.suprows.factominer", fn = "mcaSupRows", columns = act, supRows = 1:12,
  expect = list(activePrincipal = um(fi$var$coord), supPrincipal = um(fi$ind.sup$coord), sv = sqrt(fi$eig[1:12, 1]))))

# 3. PERMDISP by spatial median: Bray-Curtis (negative eigenvalues) and Euclidean.
set.seed(53)
n <- 30; A <- rep(c("a", "b", "c"), times = c(12, 10, 8))
Yc <- matrix(rpois(n * 6, lambda = rep(c(3, 6, 9), times = c(12, 10, 8)) * rep(c(1, 1.5, 0.7, 1, 2, 0.5), each = n)), n) + 1L
Xe <- matrix(round(rnorm(n * 3, sd = rep(c(1, 1.6, 0.8), times = c(12, 10, 8))), 3), n)
Pd <- perms(n, 999, 11)
# Spatial median polished by Newton's method on the sum of distances (an algorithm unlike Tally's
# Weiszfeld iteration), from vegan's BFGS answer.
smed <- function(X) {
  if (ncol(X) == 0) return(numeric(0))
  y <- optim(apply(X, 2, median), function(y) sum(sqrt(rowSums(sweep(X, 2, y)^2))), method = "BFGS", control = list(reltol = 1e-14, maxit = 1000))$par
  for (it in 1:50) {
    R <- sweep(X, 2, y); d <- sqrt(rowSums(R^2)); U <- R / d
    g <- -colSums(U); H <- Reduce(`+`, lapply(seq_len(nrow(X)), function(i) (diag(ncol(X)) - tcrossprod(U[i, ])) / d[i]))
    step <- solve(H, g); y <- y - step
    if (sqrt(sum(step^2)) < 1e-15 * max(1, sqrt(sum(y^2)))) break
  }
  y
}
for (cfg in list(list("bray", vegdist(Yc, "bray"), FALSE), list("bray", vegdist(Yc, "bray"), TRUE), list("euclidean", dist(Xe), FALSE))) {
  Dm <- cfg[[2]]
  bd <- betadisper(Dm, factor(A), type = "median", bias.adjust = cfg[[3]])
  pt <- permutest(bd, permutations = Pd)
  V <- bd$vectors; pos <- bd$eig > 0
  z2 <- numeric(n)
  for (g in unique(A)) {
    i <- A == g
    mp <- smed(V[i, pos, drop = FALSE]); mn <- smed(V[i, !pos, drop = FALSE])
    z2[i] <- rowSums(sweep(V[i, pos, drop = FALSE], 2, mp)^2) - if (any(!pos)) rowSums(sweep(V[i, !pos, drop = FALSE], 2, mn)^2) else 0
  }
  z <- sqrt(pmax(z2, 0)); if (cfg[[3]]) z <- z * sqrt(as.numeric(table(A)[A]) / (as.numeric(table(A)[A]) - 1))
  fz <- anova(lm(z ~ factor(A)))
  add(list(id = paste0("permdisp.median.", cfg[[1]], ".adj", cfg[[3]]), fn = "permdisp", Y = if (cfg[[1]] == "bray") Yc else Xe,
    dist = cfg[[1]], groups = A, biasAdjust = cfg[[3]], B = 999, seed = 11,
    expect = list(negativeAxes = sum(!pos), distances = z, F = fz$F[1], pF = fz[["Pr(>F)"]][1],
      vegan = list(distances = unname(bd$distances), F = pt$tab$F[1], p = pt$tab[["Pr(>F)"]][1]))))
}

writeLines(toJSON(list(generated = paste("R", getRversion(), "vegan", packageVersion("vegan"), "ca", packageVersion("ca"),
  "FactoMineR", packageVersion("FactoMineR")), cases = cases), digits = NA, auto_unbox = TRUE, null = "null"), "r_mv5.json")
