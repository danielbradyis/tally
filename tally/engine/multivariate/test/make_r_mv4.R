# R reference numbers for tally/engine/multivariate, set 4 (19 November 2026). Run: Rscript make_r_mv4.R (writes r_mv4.json).
# R is GPL, and so are car, MASS, vegan and qcc: run here only to compute reference numbers; no R code is copied into Tally.
# Versions: R 4.3.3; car 3.1.2; MASS 7.3.60.0.1; qcc 2.7 (from CRAN into a private library); vegan 2.6.4; jsonlite 1.8.8.
.libPaths(c("/root/Rlib", .libPaths()))
suppressMessages({ library(car); library(MASS); library(qcc); library(jsonlite) })
source("synthetic_data.R")  # synthetic stand-ins for OBrienKaiser, iris, USArrests, eurodist, boiler (licence: NOTES.md)
set.seed(20261119)
r4 <- function(x) round(x, 4)
cases <- list()
add <- function(id, fn, args, expect, tol, source) cases[[length(cases) + 1]] <<- list(id = id, fn = fn, args = args, expect = expect, tol = tol, source = source)
num <- function(x) unname(as.numeric(x))

# ---- Repeated-measures MANOVA: car::Anova with idata and idesign ----
rmCase <- function(id, df, resp, idata, idesign, between, type, source) {
  options(contrasts = c("contr.sum", "contr.poly"))
  for (v in names(df)) if (is.factor(df[[v]])) contrasts(df[[v]]) <- NULL
  rhs <- if (length(between)) paste(between, collapse = "+") else "1"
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
  s <- summary(a, multivariate = FALSE)
  u <- s$univariate.tests
  uni <- lapply(rownames(u), function(r) list(SS = num(u[r, "Sum Sq"]), df1 = num(u[r, "num Df"]), SSE = num(u[r, "Error SS"]), df2 = num(u[r, "den Df"]), F = num(u[r, "F value"]), p = num(u[r, "Pr(>F)"])))
  names(uni) <- rownames(u)
  adj <- s$pval.adjustments; corr <- list()
  if (!is.null(adj) && length(adj)) for (r in rownames(adj)) corr[[r]] <- list(gg = num(adj[r, "GG eps"]), ggP = num(adj[r, "Pr(>F[GG])"]), hf = num(adj[r, "HF eps"]), hfP = num(adj[r, "Pr(>F[HF])"]))
  sph <- s$sphericity.tests; sp <- list()
  # stats::mauchly.test (used by car) puts 3 p in the second-order term, p the number of responses before
  # the contrasts; Anderson (2003) 10.7 has 3 q (q the contrasts). pAnderson: the same test written from Anderson in base R.
  anderson <- function(W, q, v) {
    rho <- 1 - (2 * q^2 + q + 2) / (6 * q * v); z <- -v * rho * log(W); f <- q * (q + 1) / 2 - 1
    w2 <- (q + 2) * (q - 1) * (q - 2) * (2 * q^3 + 6 * q^2 + 3 * q + 2) / (288 * (v * q * rho)^2)
    p1 <- pchisq(z, f, lower.tail = FALSE); p1 + w2 * (pchisq(z, f + 4, lower.tail = FALSE) - p1)
  }
  if (!is.null(sph) && length(sph)) for (r in rownames(sph)) sp[[r]] <- list(W = num(sph[r, 1]), p = num(sph[r, 2]), q = ncol(a$P[[r]]), pAnderson = anderson(num(sph[r, 1]), ncol(a$P[[r]]), a$error.df))
  data <- lapply(df[, c(between[!grepl(":", between)], resp), drop = FALSE], function(v) if (is.factor(v)) as.character(v) else v)
  within <- lapply(idata, as.character)
  add(id, "repeatedMeasures", list(data = data, design = list(responses = resp, within = within, between = list(terms = as.list(between))), type = type),
      list(multivariate = multi, univariate = uni, corrections = corr, sphericity = sp), 1e-8, source)
}
d <- synTrial()
resp <- names(d)[3:17]
idata <- data.frame(phase = factor(rep(c("pretest", "posttest", "followup"), each = 5), levels = c("pretest", "posttest", "followup")), hour = factor(rep(1:5, 3)))
rmCase("rm.trial.type2", d, resp, idata, ~phase * hour, c("treatment", "gender", "treatment:gender"), 2, "car::Anova type II, synthetic trial shaped like OBrienKaiser, 2 x 3 between, 3 x 5 within")
rmCase("rm.trial.type3", d, resp, idata, ~phase * hour, c("treatment", "gender", "treatment:gender"), 3, "car::Anova type III (contr.sum), synthetic trial, 2 x 3 between, 3 x 5 within")
# simulated: 3 unequal groups, one within factor with 4 levels, compound-symmetric-ish errors
g <- factor(rep(c("a", "b", "c"), c(7, 9, 6))); n <- length(g)
S4 <- 0.5 + diag(0.5, 4); S4[1, 4] <- S4[4, 1] <- 0.2
Y <- mvrnorm(n, c(0, 0.3, 0.5, 0.6), S4) + outer(as.integer(g) * 0.4, c(1, 1.2, 1.1, 0.9))
sim <- data.frame(g = g, t1 = r4(Y[, 1]), t2 = r4(Y[, 2]), t3 = r4(Y[, 3]), t4 = r4(Y[, 4]))
rmCase("rm.sim.oneway.type2", sim, c("t1", "t2", "t3", "t4"), data.frame(time = factor(1:4)), ~time, "g", 2, "car::Anova type II, simulated, 3 unequal groups, 4 times")
rmCase("rm.sim.oneway.type3", sim, c("t1", "t2", "t3", "t4"), data.frame(time = factor(1:4)), ~time, "g", 3, "car::Anova type III, simulated, 3 unequal groups, 4 times")
# one sample, no between terms (profile flatness); errors near sphericity so HF epsilon exceeds 1
Y <- mvrnorm(12, c(1, 1.4, 1.5), diag(3) + 0.3)
one <- data.frame(a = r4(Y[, 1]), b = r4(Y[, 2]), c = r4(Y[, 3]))
rmCase("rm.sim.onesample", one, c("a", "b", "c"), data.frame(cond = factor(c("x", "y", "z"))), ~cond, character(0), 2, "car::Anova, one sample, 3 conditions, no between terms")

# ---- QDA and cross-validated classification: MASS ----
classCase <- function(id, X, grp, new, priors, source) {
  pr <- if (is.null(priors)) list() else list(prior = priors)
  q <- do.call(qda, c(list(X, grp), pr)); qp <- predict(q, new)
  qcv <- do.call(qda, c(list(X, grp, CV = TRUE), pr))
  lcv <- do.call(lda, c(list(X, grp, CV = TRUE), pr))
  add(id, "classify", list(X = unname(X), groups = as.character(grp), new = unname(new), priors = if (is.null(priors)) NULL else as.list(setNames(priors, levels(grp)))),
      list(qda = list(posterior = unname(qp$posterior), classes = as.character(qp$class)),
           qdaCV = list(posterior = unname(qcv$posterior), classes = as.character(qcv$class)),
           ldaCV = list(posterior = unname(lcv$posterior), classes = as.character(lcv$class))), 1e-9, source)
}
fl <- synFlowers(); ir <- fl$X
classCase("class.flowers", ir, fl$group, ir[c(1, 51, 101, 71, 134), ] + 0.05, NULL, "MASS qda and lda (CV = TRUE), synthetic flowers shaped like iris; new rows are five rows plus 0.05")
g <- factor(rep(c("p", "q", "r"), c(14, 11, 16)))
X <- rbind(mvrnorm(14, c(0, 0), matrix(c(1, .3, .3, 1), 2)), mvrnorm(11, c(1.2, .4), matrix(c(2, -.5, -.5, .6), 2)), mvrnorm(16, c(.3, 1.5), matrix(c(.5, .1, .1, 1.5), 2)))
X <- r4(X)
classCase("class.sim.priors", X, g, r4(matrix(c(0, 0, 1, 1, .5, 1.5, 2, -1), ncol = 2, byrow = TRUE)), c(.2, .5, .3), "MASS qda and lda (CV = TRUE), simulated 3 groups with given priors")

# ---- Clustering: stats::hclust (single, complete, average, ward.D2); cophenetic distances ----
Xc <- r4(matrix(rnorm(15 * 3), 15))
D <- as.matrix(dist(Xc))
for (m in c("single", "complete", "average", "ward.D2")) {
  h <- hclust(dist(Xc), method = m)
  add(paste0("hclust.", m), "hclust", list(D = unname(D), method = if (m == "ward.D2") "ward" else m),
      list(heights = sort(h$height), cophenetic = unname(as.matrix(cophenetic(h))), cut3 = unname(cutree(h, 3))), 1e-10, paste("stats::hclust", m, "on Euclidean distances of 15 simulated points"))
}

# ---- prcomp and cmdscale ----
U <- synRates()
for (sc in c(FALSE, TRUE)) {
  pc <- prcomp(U, scale. = sc)
  add(paste0("prcomp.rates.", if (sc) "scaled" else "cov"), "pca", list(X = unname(U), scale = sc),
      list(sdev = num(pc$sdev), rotation = unname(abs(pc$rotation)), x = unname(abs(pc$x))), 1e-10, paste("stats::prcomp, synthetic rates shaped like USArrests, scale. =", sc))
}
roads <- synRoads(); E <- as.matrix(roads)
cm <- cmdscale(roads, k = 2, eig = TRUE)
stopifnot(min(cm$eig) < -1e6)
add("cmdscale.roads", "cmdscale", list(D = unname(E), k = 2), list(points = unname(abs(cm$points)), eig = num(cm$eig), gof = num(cm$GOF)), 1e-9, "stats::cmdscale(roads, k = 2, eig = TRUE): synthetic road distances like eurodist, non-Euclidean, negative eigenvalues")

# ---- Hotelling T-squared chart: qcc::mqcc ----
b <- synBoiler()
for (alpha in c(0.0027, 1 - (1 - 0.0027)^8)) {
  q <- mqcc(b[1:20, ], type = "T2.single", plot = FALSE, newdata = b[21:25, ], confidence.level = 1 - alpha)
  add(paste0("chart.temps.individual.", signif(alpha, 3)), "hotellingChart", list(X = unname(b[1:20, ]), newData = unname(b[21:25, ]), size = 1, alpha = alpha),
      list(T2 = num(q$statistics), ucl1 = num(q$limits[1, 2]), T2new = num(q$newstats), ucl2 = num(qcc:::limits.T2.single(20, 1, 8, 1 - alpha)$prediction[1, 2])), 1e-9, "qcc::mqcc T2.single (Phase II limit from qcc's limits.T2.single, as mqcc 2.7 does not return pred.limits), synthetic temperatures shaped like boiler, rows 1-20 Phase I, 21-25 Phase II")
}
m <- 20; n <- 4
Xs <- r4(mvrnorm(m * n, c(10, 20, 5), matrix(c(1, .5, .2, .5, 2, .3, .2, .3, .5), 3)))
Xs[61:64, 1] <- Xs[61:64, 1] + 2   # subgroup 16 shifted
Xn <- r4(mvrnorm(5 * n, c(10.5, 20, 5), matrix(c(1, .5, .2, .5, 2, .3, .2, .3, .5), 3)))
asList <- function(M) lapply(1:ncol(M), function(j) matrix(M[, j], ncol = n, byrow = TRUE))
q <- mqcc(asList(Xs), type = "T2", plot = FALSE, newdata = asList(Xn), confidence.level = 0.9973)
add("chart.sim.subgroups", "hotellingChart", list(X = unname(Xs), newData = unname(Xn), size = n, alpha = 0.0027),
    list(T2 = num(q$statistics), ucl1 = num(q$limits[1, 2]), T2new = num(q$newstats), ucl2 = num(qcc:::limits.T2(m, n, 3, 0.9973)$prediction[1, 2])), 1e-9, "qcc::mqcc T2 (Phase II limit from qcc's limits.T2), simulated 20 subgroups of 4, p = 3, Phase II 5 subgroups")

writeLines(toJSON(list(cases = cases), digits = NA, auto_unbox = TRUE, null = "null"), "r_mv4.json")
cat(length(cases), "cases\n")
