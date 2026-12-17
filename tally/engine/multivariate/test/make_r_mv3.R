# Reference numbers for constrained.mjs (vegan rda, cca, anova.cca), mca.mjs (ca::mjca) and
# pls.mjs (pls::plsr). Numbers only: vegan, ca and pls are GPL, no code from them enters Tally.
# Run from this folder: Rscript make_r_mv3.R  (needs R with vegan, ca, pls, jsonlite, and node:
# the permutations come from Tally's seeded generator, perms-cli.mjs, handed to vegan).
suppressMessages({ library(vegan); library(ca); library(pls); library(jsonlite) })
source("synthetic_data.R")  # synthetic stand-ins for dune, dune.env, wg93, gasoline, oliveoil (licence: NOTES.md)
perms <- function(n, B, seed) {
  out <- system2("node", c("perms-cli.mjs", n, B, seed), stdout = TRUE)
  do.call(rbind, lapply(strsplit(out, " "), as.integer))
}
um <- function(M) { if (!is.data.frame(M)) M <- unclass(M); M <- as.matrix(M); d <- dim(M); M <- as.numeric(M); dim(M) <- d; M }
cases <- list()
mw <- synMeadow(); dune.env <- mw$env
Y <- um(mw$Y); env <- list(A1 = dune.env$A1, Management = as.character(dune.env$Management), Use = as.character(dune.env$Use))
set.seed(5); env$z <- round(rnorm(nrow(Y)), 3); dune.env$z <- env$z
P <- perms(nrow(Y), 999, 7)
ord <- function(id, fn, m, terms, conds, scale = FALSE) {
  a <- anova(m, permutations = P)
  list(id = id, fn = fn, Y = Y, data = env, terms = terms, conditions = conds, scale = scale, B = 999, seed = 7,
    expect = list(total = m$tot.chi, partial = if (is.null(m$pCCA)) 0 else m$pCCA$tot.chi, constrained = m$CCA$tot.chi,
      unconstrained = m$CA$tot.chi, eig = unname(m$CCA$eig), resEig = unname(m$CA$eig), u = um(m$CCA$u), v = um(m$CCA$v),
      wa = um(m$CCA$wa), biplot1 = unname(m$CCA$biplot[1, ]), df = a$Df[1], dfRes = a$Df[2], F = a$F[1], p = a[["Pr(>F)"]][1]))
}
cases[[1]] <- ord("rda.A1+Management", "rda", rda(Y ~ A1 + Management, dune.env), c("A1", "Management"), list())
cases[[2]] <- ord("rda.scaled.partial", "rda", rda(Y ~ A1 + Management + Condition(Use), dune.env, scale = TRUE), c("A1", "Management"), list("Use"), TRUE)
cases[[3]] <- ord("cca.A1+Management", "cca", cca(Y ~ A1 + Management, dune.env), c("A1", "Management"), list())
cases[[4]] <- ord("cca.partial", "cca", cca(Y ~ A1 + Management + Condition(Use), dune.env), c("A1", "Management"), list("Use"))
# Weak constraint (a random covariate), so that P is not at its floor.
cases[[5]] <- ord("rda.z.partial", "rda", rda(Y ~ z + Condition(Management), dune.env), c("z"), list("Management"))
cases[[6]] <- ord("cca.z.partial", "cca", cca(Y ~ z + Condition(Management), dune.env), c("z"), list("Management"))
cases[[7]] <- ord("cca.z", "cca", cca(Y ~ z, dune.env), c("z"), list())
cases[[8]] <- ord("cca.z+A1.partialA1", "cca", cca(Y ~ z + Condition(A1), dune.env), c("z"), list("A1"))
# MCA: a synthetic survey like ca's wg93 (871 answers, four questions, five levels each) and a made-up set with unequal levels.
wg93 <- synSurvey()
set.seed(20261119)
syn <- data.frame(a = sample(c("x", "y", "z"), 40, TRUE), b = sample(c("p", "q"), 40, TRUE), c = sample(c("k", "l", "m", "n"), 40, TRUE))
for (d in list(list(id = "survey", D = wg93[, 1:4]), list(id = "synthetic", D = syn))) for (lam in c("indicator", "Burt", "adjusted")) {
  D <- d$D; for (j in seq_along(D)) D[[j]] <- factor(as.character(D[[j]]))
  mj <- mjca(D, lambda = lam, nd = NA)
  k <- length(mj$sv)
  cases[[length(cases) + 1]] <- list(id = paste0("mca.", d$id, ".", lam), fn = "mca", lambda = lam,
    columns = lapply(D, as.character), expect = list(sv = mj$sv, inertiaT = mj$inertia.t, inertiaE = mj$inertia.e,
    colmass = mj$colmass, colinertia = mj$colinertia, colcoord = um(mj$colcoord)[, seq_len(k), drop = FALSE],
    rowcoord = if (lam == "indicator") um(mj$rowcoord)[, seq_len(k), drop = FALSE] else NULL))
}
# PLS: synthetic spectra like gasoline (60 by 101, octane-like) and a tasting set like oliveoil (PLS2, 16 by 5 to 6 responses).
sp <- synSpectra(); ta <- synTasting()
pl <- function(id, X, Yr, ncomp, scale, segs) {
  m <- plsr(Yr ~ X, ncomp = ncomp, scale = scale, validation = "CV", segments = segs, method = "oscorespls")
  R <- RMSEP(m, estimate = "all")$val
  list(id = id, fn = "pls", X = um(X), Y = um(Yr), ncomp = ncomp, scale = scale, segments = lapply(segs, function(s) s - 1L),
    expect = list(coef = lapply(seq_len(ncomp), function(a) um(coef(m, ncomp = a)[, , 1])),
      intercept = lapply(seq_len(ncomp), function(a) unname(coef(m, ncomp = a, intercept = TRUE)[1, , 1])),
      scores = um(scores(m)), loadings = um(loadings(m)), weights = um(m$loading.weights), Yloadings = um(m$Yloadings),
      explvar = unname(explvar(m)), train = um(R["train", , ]), CV = um(R["CV", , ]), adjCV = um(R["adjCV", , ]),
      onesigma = if (ncol(Yr) == 1) selectNcomp(m, method = "onesigma") else NULL))
}
cases[[length(cases) + 1]] <- pl("pls.spectra", sp$X, matrix(sp$y), 6, FALSE, split(1:60, rep(1:10, each = 6)))
set.seed(7); sg <- split(sample(16), rep(1:4, 4))
cases[[length(cases) + 1]] <- pl("pls.tasting.scaled", ta$X, ta$Y, 3, TRUE, sg)
writeLines(toJSON(list(R = R.version.string, vegan = as.character(packageVersion("vegan")), ca = as.character(packageVersion("ca")),
  pls = as.character(packageVersion("pls")), cases = cases), digits = NA, auto_unbox = TRUE, matrix = "rowmajor", null = "null"), "r_mv3.json")
