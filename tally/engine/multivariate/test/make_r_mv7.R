# R reference numbers for tally/engine/multivariate, set 7 (19 November 2026): column scale and the rank rule.
# Run: Rscript make_r_mv7.R (writes r_mv7.json). R and its packages are run here only to compute reference numbers;
# no R code is copied into Tally. Versions: R 4.3.3; car and MASS from the Ubuntu archive (printed into the JSON).
.libPaths(c(Sys.getenv("R_LIBS", "/tmp/Rlib"), .libPaths()))
suppressMessages({ library(car); library(MASS); library(jsonlite) })
set.seed(20261120)
r4 <- function(x) round(x, 4)
cases <- list()
add <- function(id, fn, args, expect, tol, source) cases[[length(cases) + 1]] <<- list(id = id, fn = fn, args = args, expect = expect, tol = tol, source = source)
num <- function(x) unname(as.numeric(x))

# ---- Repeated measures with a between covariate on a far scale: car::Anova with idata and idesign ----
rmCase <- function(id, df, resp, idata, idesign, between, type, source, argsDf = df) {
  options(contrasts = c("contr.sum", "contr.poly"))
  rhs <- paste(between, collapse = "+")
  fit <- lm(as.formula(paste("cbind(", paste(resp, collapse = ","), ") ~", rhs)), data = df)
  a <- Anova(fit, idata = idata, idesign = idesign, type = type)
  multi <- list()
  for (term in a$terms) {
    H <- a$SSP[[term]]; E <- a$SSPE[[term]]
    eig <- Re(eigen(qr.coef(qr(as.matrix(E)), as.matrix(H)), only.values = TRUE)$values)
    q <- a$df[term]; v <- a$error.df
    st <- function(f) { x <- f(eig, q, v); list(value = num(x[1]), F = num(x[2]), df1 = num(x[3]), df2 = num(x[4]), p = pf(x[2], x[3], x[4], lower.tail = FALSE)) }
    multi[[term]] <- list(wilks = st(car:::Wilks), pillai = st(car:::Pillai), hotellingLawley = st(car:::HL), roy = st(car:::Roy))
  }
  u <- summary(a, multivariate = FALSE)$univariate.tests
  uni <- lapply(rownames(u), function(r) list(SS = num(u[r, "Sum Sq"]), df1 = num(u[r, "num Df"]), SSE = num(u[r, "Error SS"]), df2 = num(u[r, "den Df"]), F = num(u[r, "F value"]), p = num(u[r, "Pr(>F)"])))
  names(uni) <- rownames(u)
  data <- lapply(argsDf[, c(between, resp), drop = FALSE], function(v) if (is.factor(v)) as.character(v) else v)
  add(id, "repeatedMeasures", list(data = data, design = list(responses = resp, within = lapply(idata, as.character), between = list(terms = as.list(between))), type = type),
      list(multivariate = multi, univariate = uni), 1e-10, source)
}
g <- factor(rep(c("a", "b", "c"), c(8, 10, 7))); n <- length(g)
z0 <- r4(rnorm(n))
Y <- mvrnorm(n, c(0, 0.4, 0.5), 0.4 + diag(0.6, 3)) + outer(as.integer(g) * 0.3 + 0.5 * z0, c(1, 1.3, 0.8))
Y <- r4(Y)
idata <- data.frame(time = factor(1:3))
# The factor's sum-coded columns have norm about sqrt(n) (about 5); z0 has norm about 5 too, so z0 * s gives a
# column-norm ratio of about s.
for (s in c(1e-10, 1e-7, 1e-3, 1e3, 1e7, 1e10)) for (type in c(2, 3)) {
  df <- data.frame(g = g, z = z0 * s, t1 = Y[, 1], t2 = Y[, 2], t3 = Y[, 3])
  id <- sprintf("rm.scale.%g.type%d", s, type)
  ok <- tryCatch({ rmCase(id, df, c("t1", "t2", "t3"), idata, ~time, c("g", "z"), type, sprintf("car::Anova type %d, 3 unequal groups and a covariate scaled by %g, 3 times", type, s)); TRUE },
                 error = function(e) { message(id, ": ", conditionMessage(e)); FALSE })
  if (ok) next
  # car fails at this scale (it solves X'X directly). Every statistic is invariant to the scale of a column (the
  # column space is unchanged), so the reference is car on the unscaled covariate, with the scaled data as input.
  rmCase(id, transform(df, z = z0), c("t1", "t2", "t3"), idata, ~time, c("g", "z"), type,
         sprintf("car::Anova type %d fails with z scaled by %g (solve of X'X); reference from z unscaled (invariant), input scaled", type, s), argsDf = df)
}
# Exact aliasing: a second covariate equal to 1e7 times the first. R refuses (car: aliased coefficients).
df <- data.frame(g = g, z = z0, z2 = z0 * 1e7, t1 = Y[, 1], t2 = Y[, 2], t3 = Y[, 3])
msg <- tryCatch({ rmCase("x", df, c("t1", "t2", "t3"), idata, ~time, c("g", "z", "z2"), 3, ""); "no error" }, error = function(e) conditionMessage(e))
add("rm.aliased", "repeatedAliased", list(data = lapply(df, function(v) if (is.factor(v)) as.character(v) else v)), list(rMessage = msg), 0, "car::Anova refuses: z2 = 1e7 z")

# ---- QDA on columns of very different scale: MASS::qda (predict, CV = TRUE) ----
classCase <- function(id, X, grp, new, priors, source) {
  pr <- if (is.null(priors)) list() else list(prior = priors)
  q <- do.call(qda, c(list(X, grp), pr)); qp <- predict(q, new)
  qcv <- do.call(qda, c(list(X, grp, CV = TRUE), pr))
  add(id, "qda", list(X = unname(X), groups = as.character(grp), new = unname(new), priors = if (is.null(priors)) NULL else as.list(setNames(priors, levels(grp)))),
      list(qda = list(posterior = unname(qp$posterior), classes = as.character(qp$class)),
           qdaCV = list(posterior = unname(qcv$posterior), classes = as.character(qcv$class))), 1e-10, source)
}
gq <- factor(rep(c("p", "q", "r"), c(15, 12, 14)))
X0 <- rbind(mvrnorm(15, c(0, 0, 0), matrix(c(1, .3, .1, .3, 1, .2, .1, .2, 1), 3)),
            mvrnorm(12, c(1, .5, -.4), matrix(c(2, -.5, 0, -.5, .7, .1, 0, .1, .9), 3)),
            mvrnorm(14, c(.3, 1.4, .6), matrix(c(.5, .1, .2, .1, 1.5, -.3, .2, -.3, 1.1), 3)))
X0 <- r4(X0)
new0 <- r4(matrix(c(0, 0, 0, 1, 1, 0, .5, 1.5, .5, 2, -1, 1), ncol = 3, byrow = TRUE))
for (sc in list(c(1, 1e3, 1), c(1e-5, 1, 1e5), c(1, 1e7, 1e-3), c(1e10, 1, 1))) {
  S <- diag(sc)
  classCase(paste0("qda.scale.", paste(sprintf("%g", sc), collapse = "_")), X0 %*% S, gq, new0 %*% S, if (sc[1] == 1e10) c(.2, .5, .3) else NULL,
            sprintf("MASS qda (CV = TRUE), 3 simulated groups, columns scaled by %s", paste(sprintf("%g", sc), collapse = ", ")))
}
# Exact aliasing within one group: column 3 = 1e8 times column 1 in group q. R refuses (rank deficiency in group q).
Xa <- X0; Xa[gq == "q", 3] <- Xa[gq == "q", 1] * 1e8
msg <- tryCatch({ qda(Xa, gq); "no error" }, error = function(e) conditionMessage(e))
add("qda.aliased", "qdaAliased", list(X = unname(Xa), groups = as.character(gq)), list(rMessage = msg), 0, "MASS qda refuses: in group q, column 3 = 1e8 column 1")

meta <- list(R = R.version.string, car = as.character(packageVersion("car")), MASS = as.character(packageVersion("MASS")), seed = 20261120)
writeLines(toJSON(list(meta = meta, cases = cases), digits = NA, auto_unbox = TRUE, null = "null"), "r_mv7.json")
