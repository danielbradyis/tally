# R reference numbers for the mixed-model tests (numbers only; no R code is used by Tally).
# Run from this folder: Rscript make-r-refs.R   -> r-refs.json
# R 4.3.3, lme4 1.1-35.1, lmerTest 3.1-3, pbkrtest 0.5.2 (Ubuntu 24.04 packages).
suppressPackageStartupMessages({ library(lme4); library(lmerTest); library(pbkrtest); library(jsonlite) })
ctl <- lmerControl(optimizer = "bobyqa", optCtrl = list(rhobeg = 1e-2, rhoend = 1e-12, maxfun = 1e5),
                   calc.derivs = FALSE, check.conv.singular = "ignore")
kr <- function(full, red) { k <- KRmodcomp(full, red)$test["Ftest", ]; list(F = k$stat, ndf = k$ndf, ddf = k$ddf, scale = k$F.scaling, p = k$p.value) }
sat <- function(m, term) { a <- anova(m, ddf = "Satterthwaite", type = 3); list(F = a[term, "F value"], ndf = a[term, "NumDF"], ddf = a[term, "DenDF"], p = a[term, "Pr(>F)"]) }
vc <- function(m) { v <- as.data.frame(VarCorr(m)); setNames(as.list(v$vcov), ifelse(is.na(v$var2), paste(v$grp, v$var1, sep = "."), paste(v$grp, v$var1, v$var2, sep = "."))) }
# The criterion with dense matrices (independent of lme4), for the profile limits of a REML fit.
crit <- function(par, X, Zs, y, reml) { # par: variances of each Z block, then the residual variance
  n <- length(y); V <- diag(par[length(par)], n); for (k in seq_along(Zs)) V <- V + par[k] * tcrossprod(Zs[[k]])
  Vi <- solve(V); XVX <- t(X) %*% Vi %*% X; b <- solve(XVX, t(X) %*% Vi %*% y); r <- y - X %*% b
  as.numeric(determinant(V)$modulus + (if (reml) determinant(XVX)$modulus else 0) + t(r) %*% Vi %*% r + (n - if (reml) ncol(X) else 0) * log(2 * pi))
}
prof <- function(X, Zs, y, reml, which, hat, level = 0.95) { # limits of variance `which`; hat: all estimates
  cut <- qchisq(level, 1); np <- length(hat); free <- setdiff(seq_len(np), which)
  best <- crit(hat, X, Zs, y, reml)
  rise <- function(v) { f <- function(q) { p <- numeric(np); p[which] <- v; p[free] <- q; tryCatch(crit(p, X, Zs, y, reml), error = function(e) 1e12) }
    o <- nlminb(hat[free], f, lower = c(rep(0, length(free) - (which != np)), if (which != np) 1e-10), control = list(rel.tol = 1e-15, x.tol = 1e-12, iter.max = 2000, eval.max = 5000))
    o$objective - best - cut }
  lo <- if (rise(1e-12) <= 0) 0 else uniroot(rise, c(1e-12, hat[which]), tol = 1e-12)$root
  up <- max(hat[which], 1e-3); while (rise(up) <= 0) up <- up * 1.5
  list(lower = lo, upper = uniroot(rise, c(hat[which], up), tol = 1e-12)$root)
}
out <- list()

# 1. Random slopes, unstructured: 10 subjects, 6 days, 4 rows lost.
set.seed(4101)
d1 <- expand.grid(day = 0:5, subj = paste0("s", 1:10)); bi <- rnorm(10, 0, 1.2); bs <- 0.5 * bi / 1.2 * 0.4 + rnorm(10, 0, 0.35)
d1$y <- round(10 + 0.8 * d1$day + bi[as.integer(d1$subj)] + bs[as.integer(d1$subj)] * d1$day + rnorm(60, 0, 0.6), 2)
d1 <- d1[-c(5, 17, 33, 58), ]; d1$subj <- as.character(d1$subj)
m <- lmer(y ~ day + (day | subj), d1, REML = TRUE, control = ctl); m0 <- lmer(y ~ 1 + (day | subj), d1, REML = TRUE, control = ctl)
re <- ranef(m, condVar = TRUE)$subj; pv <- attr(re, "postVar")
mml <- lmer(y ~ day + (day | subj), d1, REML = FALSE, control = ctl); mml0 <- lmer(y ~ day + (1 | subj), d1, REML = FALSE, control = ctl)
cs <- summary(m, ddf = "Satterthwaite")$coefficients
out$slopes <- list(data = as.list(d1), fixef = unname(fixef(m)), se = unname(sqrt(diag(as.matrix(vcov(m))))), seAdj = unname(sqrt(diag(as.matrix(vcovAdj(m))))),
  varcomp = vc(m), remlCrit = as.numeric(REMLcrit(m)), kr.day = kr(m, m0), sat.day = sat(m, "day"), sat.df = unname(cs[, "df"]),
  ranef = list(levels = rownames(re), int = re[[1]], slope = re[[2]], condSdInt = sqrt(pv[1, 1, ]), condSdSlope = sqrt(pv[2, 2, ])),
  ml = list(fixef = unname(fixef(mml)), varcomp = vc(mml), deviance = as.numeric(deviance(mml)), logLik = as.numeric(logLik(mml)), aic = AIC(mml), bic = BIC(mml)),
  lrt = { a <- anova(mml0, mml, refit = FALSE); list(chi2 = a$Chisq[2], df = a$Df[2], p = a$`Pr(>Chisq)`[2]) })
md <- lmer(y ~ day + (1 | subj) + (0 + day | subj), d1, REML = TRUE, control = ctl); md0 <- lmer(y ~ 1 + (1 | subj) + (0 + day | subj), d1, REML = TRUE, control = ctl)
out$slopes$diagonal <- list(fixef = unname(fixef(md)), seAdj = unname(sqrt(diag(as.matrix(vcovAdj(md))))), varcomp = vc(md), remlCrit = as.numeric(REMLcrit(md)), kr.day = kr(md, md0), sat.day = sat(md, "day"))
ci1 <- suppressWarnings(suppressMessages(confint(mml, parm = "theta_", method = "profile", quiet = TRUE)))
out$slopes$ml$ciSd <- list(names = rownames(ci1), lower = unname(ci1[, 1]), upper = unname(ci1[, 2]))
X1 <- model.matrix(~ day, d1); Z1 <- model.matrix(~ 0 + subj, d1); vd <- as.data.frame(VarCorr(md)); hatd <- vd$vcov
out$slopes$diagonal$vcovOrder <- paste(vd$grp, vd$var1); Zd <- if (vd$var1[1] == "day") list(Z1 * d1$day, Z1) else list(Z1, Z1 * d1$day)
out$slopes$diagonal$profileReml <- lapply(1:3, function(k) prof(X1, Zd, d1$y, TRUE, k, hatd))

# 2. Crossed subjects and items, a three-level condition between items, 5 rows lost.
set.seed(4102)
d2 <- expand.grid(item = paste0("i", 1:9), subj = paste0("p", 1:8)); d2$cond <- c("a", "b", "c")[(as.integer(d2$item) - 1) %% 3 + 1]
d2$y <- round(5 + c(a = 0, b = 0.7, c = 1.1)[d2$cond] + rnorm(8, 0, 0.8)[as.integer(d2$subj)] + rnorm(9, 0, 0.5)[as.integer(d2$item)] + rnorm(72, 0, 0.7), 2)
d2 <- d2[-c(3, 20, 41, 42, 66), ]; d2$item <- as.character(d2$item); d2$subj <- as.character(d2$subj)
m <- lmer(y ~ cond + (1 | subj) + (1 | item), d2, REML = TRUE, control = ctl); m0 <- lmer(y ~ 1 + (1 | subj) + (1 | item), d2, REML = TRUE, control = ctl)
cs <- summary(m, ddf = "Satterthwaite")$coefficients; ck <- summary(m, ddf = "Kenward-Roger")$coefficients
X <- model.matrix(~ cond, d2); Zs <- list(model.matrix(~ 0 + subj, d2), model.matrix(~ 0 + item, d2)); v <- as.data.frame(VarCorr(m))
hat <- c(v$vcov[v$grp == "subj"], v$vcov[v$grp == "item"], v$vcov[v$grp == "Residual"])
mml <- lmer(y ~ cond + (1 | subj) + (1 | item), d2, REML = FALSE, control = ctl)
ci <- suppressWarnings(suppressMessages(confint(mml, parm = "theta_", method = "profile", quiet = TRUE)))
vm <- as.data.frame(VarCorr(mml)); hatml <- c(vm$vcov[vm$grp == "subj"], vm$vcov[vm$grp == "item"], vm$vcov[vm$grp == "Residual"])
# Fai-Cornelius depends on the basis of the hypothesis: contestMD with the two coefficient rows (and pbkrtest
# SATmodcomp) is the reference; lmerTest's anova table uses another basis and is recorded for information.
L <- rbind(c(0, 1, 0), c(0, 0, 1)); cm <- contestMD(m, L)
satMD <- list(F = cm$`F value`, ndf = cm$NumDF, ddf = cm$DenDF, p = cm$`Pr(>F)`, pbkrtest.ddf = SATmodcomp(m, m0)$test$ddf, anovaTypeIII.ddf = sat(m, "cond")$ddf)
out$crossed <- list(data = as.list(d2), satMD = satMD,
  profileMl = list(subj = prof(X, Zs, d2$y, FALSE, 1, hatml), item = prof(X, Zs, d2$y, FALSE, 2, hatml), residual = prof(X, Zs, d2$y, FALSE, 3, hatml)), fixef = unname(fixef(m)), se = unname(sqrt(diag(as.matrix(vcov(m))))), seAdj = unname(sqrt(diag(as.matrix(vcovAdj(m))))),
  varcomp = vc(m), remlCrit = as.numeric(REMLcrit(m)), kr.cond = kr(m, m0), sat.cond = sat(m, "cond"), sat.df = unname(cs[, "df"]), kr.df = unname(ck[, "df"]), kr.t = unname(ck[, "t value"]),
  profileReml = list(subj = prof(X, Zs, d2$y, TRUE, 1, hat), item = prof(X, Zs, d2$y, TRUE, 2, hat), residual = prof(X, Zs, d2$y, TRUE, 3, hat)),
  ml = list(varcomp = vc(mml), deviance = as.numeric(deviance(mml)), ciSd = list(names = rownames(ci), lower = unname(ci[, 1]), upper = unname(ci[, 2]))))

# 3. Three levels: classes in schools, treatment by school, unequal class sizes.
set.seed(4103)
cl <- data.frame(school = rep(paste0("k", 1:8), each = 3), class = paste0("c", 1:24)); cl$trt <- ifelse(as.integer(sub("k", "", cl$school)) %% 2 == 0, "new", "usual")
size <- c(4, 6, 3, 5, 4, 7, 3, 5, 6, 4, 5, 3, 6, 4, 5, 7, 3, 4, 6, 5, 4, 3, 5, 6); d3 <- cl[rep(1:24, size), ]
d3$y <- round(50 + 2.5 * (d3$trt == "new") + rnorm(8, 0, 2)[as.integer(sub("k", "", d3$school))] + rnorm(24, 0, 1.5)[as.integer(sub("c", "", d3$class))] + rnorm(nrow(d3), 0, 3), 1)
m <- lmer(y ~ trt + (1 | school) + (1 | school:class), d3, REML = TRUE, control = ctl); m0 <- lmer(y ~ 1 + (1 | school) + (1 | school:class), d3, REML = TRUE, control = ctl)
out$threeLevel <- list(data = as.list(d3), fixef = unname(fixef(m)), se = unname(sqrt(diag(as.matrix(vcov(m))))), seAdj = unname(sqrt(diag(as.matrix(vcovAdj(m))))),
  varcomp = vc(m), remlCrit = as.numeric(REMLcrit(m)), kr.trt = kr(m, m0), sat.trt = sat(m, "trt"), singular = isSingular(m))

out$versions <- list(R = R.version.string, lme4 = as.character(packageVersion("lme4")), lmerTest = as.character(packageVersion("lmerTest")), pbkrtest = as.character(packageVersion("pbkrtest")))
writeLines(toJSON(out, digits = 15, auto_unbox = TRUE, pretty = FALSE), "r-refs.json")
