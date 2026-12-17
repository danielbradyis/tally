# Reference numbers for set 6: RDA and CCA scores with every vegan scaling (0 to 3, the negative
# scalings: correlation for RDA, Hill for CCA, and "symmetric"), factor centroids, and tests by
# term, margin and axis under restricted (within-stratum) permutations. Numbers only: vegan is
# GPL, no code from it enters Tally. Run from this folder: Rscript make_r_mv6.R (R with vegan and
# jsonlite, and node: the permutations come from Tally's seeded generator, by stratum).
suppressMessages({ library(vegan); library(jsonlite) })
source("synthetic_data.R")
perms <- function(n, B, seed, strata = NULL) {
  out <- system2("node", c("perms-cli.mjs", n, B, seed, if (!is.null(strata)) paste(strata, collapse = ",")), stdout = TRUE)
  do.call(rbind, lapply(strsplit(out, " "), as.integer))
}
um <- function(M) { M <- as.matrix(unclass(M)); d <- dim(M); M <- as.numeric(M); dim(M) <- d; M }
cases <- list()
add <- function(x) cases[[length(cases) + 1]] <<- x

mw <- synMeadow(); env <- mw$env; Y <- um(mw$Y)
set.seed(61); env$z <- round(rnorm(nrow(Y)), 3)
data <- list(A1 = env$A1, Management = as.character(env$Management), Use = as.character(env$Use), z = env$z)

# 1. Scores: every scaling, with centroids of the factor levels.
SC <- list(0, 1, 2, 3, -1, -2, -3, "symmetric", "sites", "species")
sco <- function(id, fn, m, terms, conds, scale = FALSE) {
  k <- length(m$CCA$eig); ex <- list()
  for (s in SC) {
    sc <- scores(m, choices = 1:k, display = c("sp", "wa", "lc", "bp", "cn"), scaling = s)
    ex[[length(ex) + 1]] <- list(scaling = s, species = um(sc$species), sites = um(sc$sites), constraints = um(sc$constraints),
      biplot = um(sc$biplot), centroids = um(sc$centroids), centroidNames = rownames(sc$centroids))
  }
  add(list(id = id, fn = fn, kind = "scores", Y = Y, data = data, terms = terms, conditions = conds, scale = scale,
    u = um(m$CCA$u), expect = ex))
}
sco("rda.A1+Management", "rda", rda(Y ~ A1 + Management, env), c("A1", "Management"), list())
sco("rda.partial.unscaled", "rda", rda(Y ~ A1 + Management + Condition(Use), env), c("A1", "Management"), list("Use"))
sco("rda.scaled.partial", "rda", rda(Y ~ A1 + Management + Condition(Use), env, scale = TRUE), c("A1", "Management"), list("Use"), TRUE)
sco("cca.A1+Management", "cca", cca(Y ~ A1 + Management, env), c("A1", "Management"), list())
sco("cca.partial", "cca", cca(Y ~ Management + z + Condition(Use), env), c("Management", "z"), list("Use"))
sco("rda.Management*Use", "rda", rda(Y ~ Management * Use, env), c("Management", "Use", "Management:Use"), list())
sco("rda.A1*Management", "rda", rda(Y ~ A1 * Management, env), c("A1", "Management", "A1:Management"), list())
sco("rda.A1+A1:Management", "rda", rda(Y ~ A1 + A1:Management, env), c("A1", "A1:Management"), list())

# 2. Tests by term, margin, axis with permutations restricted to strata (shared matrix).
tab <- function(a) list(df = a$Df, inertia = a[[2]], F = a$F, p = a[["Pr(>F)"]])
strat <- function(id, fn, m, terms, conds, strata, B = 999, seed = 11) {
  P <- perms(nrow(Y), B, seed, strata)
  stopifnot(all(apply(P, 1, function(p) all(strata[p] == strata))))
  ex <- list(terms = tab(anova(m, by = "terms", permutations = P)), margin = tab(anova(m, by = "margin", permutations = P)),
    axis = tab(anova(m, by = "axis", permutations = P)), overall = tab(anova(m, permutations = P)))
  add(list(id = id, fn = fn, kind = "strata", Y = Y, data = data, terms = terms, conditions = conds, scale = FALSE,
    strata = strata, B = B, seed = seed, expect = ex))
}
strat("rda.z+A1.strataManagement", "rda", rda(Y ~ z + A1, env), c("z", "A1"), list(), data$Management)
strat("rda.z+Management.partialUse.strataUse", "rda", rda(Y ~ z + Management + Condition(Use), env), c("z", "Management"), list("Use"), data$Use)
strat("cca.z+A1.partialUse.strataManagement", "cca", cca(Y ~ z + A1 + Condition(Use), env), c("z", "A1"), list("Use"), data$Management)

writeLines(toJSON(list(source = paste("R", getRversion(), "vegan", packageVersion("vegan")), cases = cases),
  digits = NA, auto_unbox = TRUE, null = "null", na = "null"), "r_mv6.json")
