# Reference numbers for doe.test.mjs, from R 4.3.3 (stats lm and lm.fit, rsm, BsMD, unrepx, AlgDesign).
# Numbers only; no code from any of these packages is used by Tally. Run: Rscript doe-refs.R
suppressMessages({library(rsm); library(BsMD); library(unrepx); library(AlgDesign); library(jsonlite)})
ff <- function(k) { d <- expand.grid(rep(list(c(-1, 1)), k)); names(d) <- LETTERS[1:k]; d }
out <- list()
# 1. replicated 2^3 (16 runs, two replicates in a different order): effects with standard errors
d <- ff(3); d <- rbind(d, d[8:1, ]); y1 <- c(12.1,15.3,13.8,19.9,11.2,14.8,12.9,21.5, 21.1,12.4,14.9,11.5,20.2,13.1,15.0,12.3)
m <- lm(y1 ~ A*B*C, data = d); s <- summary(m)$coefficients[-1, ]; rn <- gsub(":", "", rownames(s))
out$rep23 <- list(design = unname(as.matrix(d)), y = y1, effect = setNames(2*s[,1], rn), se = setNames(2*s[,2], rn), t = setNames(s[,3], rn), p = setNames(s[,4], rn), df = m$df.residual, sigma = summary(m)$sigma)
# 2. unreplicated 2^3: Lenth (7 effects, df 7/3)
d <- ff(3); y2 <- c(41.2,49.9,44.1,60.3,40.8,50.6,43.5,59.7); m <- lm(y2 ~ A*B*C, data = d); eff <- 2*coef(m)[-1]
pdf(NULL); lp <- BsMD::LenthPlot(m, plt = FALSE); dev.off()
out$lenth23 <- list(design = unname(as.matrix(d)), y = y2, effect = setNames(eff, gsub(":", "", names(eff))), pse = unname(lp["PSE"]), me = unname(lp["ME"]), sme = unname(lp["SME"]), unrepxPSE = unname(unrepx::PSE(eff, method = "Lenth")))
# 3. 2^(6-2), E = ABC, F = BCD (resolution IV): alias matrix by regression, words by brute force, chains by column equality
d <- ff(4); d$E <- d$A*d$B*d$C; d$F <- d$B*d$C*d$D; y3 <- c(30.1,35.2,28.8,41.0,31.9,36.4,27.5,40.2,29.7,36.8,30.3,42.5,32.2,35.1,28.9,39.8)
X <- as.matrix(d); X1 <- cbind(1, X); nm <- names(d); pr <- combn(6, 2); al <- list()
for (j in seq_len(ncol(pr))) { a <- lm.fit(X1, X[,pr[1,j]]*X[,pr[2,j]])$coefficients; for (r in 1:7) al[[paste0(c("I", nm)[r], ".", nm[pr[1,j]], nm[pr[2,j]])]] <- round(unname(a[r]), 12) + 0 }
cnt <- sapply(1:6, function(L) sum(apply(combn(6, L), 2, function(ix) abs(sum(apply(X[, ix, drop=FALSE], 1, prod))) == 16)))
cols <- list(); for (L in 1:2) for (j in seq_len(ncol(combn(6, L)))) { ix <- combn(6, L)[, j]; cols[[paste(nm[ix], collapse = "")]] <- apply(X[, ix, drop = FALSE], 1, prod) }
chains <- list()  # for every term of order 1 or 2: every term of any order (up to 6) whose column equals plus or minus it
allcols <- list(); for (L in 1:6) for (j in seq_len(ncol(combn(6, L)))) { ix <- combn(6, L)[, j]; allcols[[paste(nm[ix], collapse = "")]] <- apply(X[, ix, drop = FALSE], 1, prod) }
for (t in names(cols)) chains[[t]] <- Filter(Negate(is.null), lapply(names(allcols), function(u) if (u != t) { s <- sum(allcols[[u]] * cols[[t]]) / 16; if (abs(s) == 1) paste0(u, if (s > 0) "+" else "-") }))
m <- lm(y3 ~ A+B+C+D+E+F, data = d); s <- summary(m)$coefficients[-1, ]
out$frac26 <- list(design = unname(X), y = y3, effect = setNames(2*s[,1], nm), se = setNames(2*s[,2], nm), p = setNames(s[,4], nm), df = m$df.residual, alias = al, wordsOfLength = cnt, chains = chains)
# 4. saddle point: rotatable CCD in 2 factors, 5 centre points; second-order and first-order fits
a <- sqrt(2); cd <- rbind(expand.grid(x1 = c(-1,1), x2 = c(-1,1)), data.frame(x1 = c(-a,a,0,0), x2 = c(0,0,-a,a)), data.frame(x1 = rep(0,5), x2 = rep(0,5)))
y4 <- c(54.2,61.0,58.9,52.3,57.6,60.8,70.2,71.5,66.4,66.9,65.8,67.1,66.2)
m <- rsm(y4 ~ SO(x1, x2), data = cbind(cd, y4)); s <- summary(m); co <- s$coefficients; cn <- s$canonical
lof <- s$lof; lab <- c("b0","b1","b2","b12","b11","b22")
out$saddle <- list(design = unname(as.matrix(cd)), y = y4, coef = setNames(co[,1], lab), se = setNames(co[,2], lab), r2 = s$r.squared, sigma = s$sigma, df = m$df.residual,
  lofF = lof["Lack of fit","F value"], lofP = lof["Lack of fit","Pr(>F)"], lofSS = lof["Lack of fit","Sum Sq"], lofDf = lof["Lack of fit","Df"], peSS = lof["Pure error","Sum Sq"], peDf = lof["Pure error","Df"],
  xs = unname(cn$xs), eigen = sort(cn$eigen$values, decreasing = TRUE), ys = unname(predict(m, newdata = as.data.frame(t(cn$xs)))))
fo <- cd[c(1:4, 9:13), ]; yfo <- y4[c(1:4, 9:13)]; m <- rsm(yfo ~ FO(x1, x2), data = cbind(fo, yfo)); s <- summary(m); lof <- s$lof
out$firstOrder <- list(design = unname(as.matrix(fo)), y = yfo, coef = setNames(s$coefficients[,1], c("b0","b1","b2")), se = setNames(s$coefficients[,2], c("b0","b1","b2")), lofF = lof["Lack of fit","F value"], lofP = lof["Lack of fit","Pr(>F)"], lofDf = lof["Lack of fit","Df"], peDf = lof["Pure error","Df"],
  steepest = unname(s$sa), r2 = s$r.squared)
# 5. criteria: 3 factors, 15 runs on the 3^3 grid, interaction model (1 + 3 + 3 = 7 parameters)
cand <- expand.grid(a = c(-1,0,1), b = c(-1,0,1), c = c(-1,0,1)); set.seed(1); dd <- cand[c(1,3,7,9,19,21,25,27, 5,11,15,17,23, 14, 14), ]
f <- ~ a + b + c + a:b + a:c + b:c; ev <- AlgDesign::eval.design(f, dd, X = cand); Xm <- model.matrix(f, dd); Xc <- model.matrix(f, cand); n <- nrow(Xm); p <- ncol(Xm)
v <- n * rowSums((Xc %*% chol2inv(chol(crossprod(Xm)))) * Xc)
out$criteria <- list(design = unname(as.matrix(dd)), candidates = unname(as.matrix(cand)), logDet = determinant(crossprod(Xm), logarithm = TRUE)$modulus[1], d = ev$determinant, a = ev$A, i = ev$I, g = p / max(v), p = p)
out <- rapply(out, function(v) if (!is.null(names(v)) && length(v) > 0) as.list(v) else v, how = "replace")
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE), "doe-refs.json")
cat(R.version.string, "rsm", as.character(packageVersion("rsm")), "BsMD", as.character(packageVersion("BsMD")), "unrepx", as.character(packageVersion("unrepx")), "AlgDesign", as.character(packageVersion("AlgDesign")), "\n")
