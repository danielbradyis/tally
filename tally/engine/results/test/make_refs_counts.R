# Reference values for results/counts.mjs (nbtwoway). Run from this folder: Rscript make_refs_counts.R
# R 4.3.3, MASS 7.3-60.0.1 (GPL; run as a reference only, no code copied), emmeans 1.10.0, jsonlite.
# Writes refs-counts.json: the data sets and, for each, MASS::glm.nb + anova(m0, m1) (interaction LR),
# emmeans rate ratios (Wald, conditional SE), and profile-likelihood intervals with theta re-estimated at
# every point, computed here by uniroot on refits of glm.nb with the coefficient held by an offset.
# Quasi-Poisson sensitivity: anova(test = "F") and the same profile by formula (t cutoff, full-model dispersion).
suppressMessages({ library(MASS); library(emmeans); library(jsonlite) })
# Quasi-Poisson dispersion by the Pearson formula at the final fit. summary.glm's value comes from the working
# residuals of the last IRLS step and differs in the 7th digit on set 1 (checked with exact rational arithmetic:
# 140.485238910768 / 30 = 4.68284129702560, as residuals(type = "pearson") and the engine give).
pdisp <- function(m) sum(residuals(m, type = "pearson")^2) / df.residual(m)
emm_options(opt.digits = FALSE)

mk <- function(name, A, B, y, expo = NULL, eachLevel = FALSE) list(name = name, A = A, B = B, y = y, exposure = expo, eachLevel = eachLevel)
set.seed(20261119)
sets <- list()
# 1. 3 x 2, interaction (dose 2 rises only in B = "y"), theta about 5, 6 per cell.
A <- rep(c("ctl", "d1", "d2"), each = 12); B <- rep(rep(c("x", "y"), each = 6), 3)
mu <- c(ctl = 10, d1 = 14, d2 = 11)[A] * ifelse(A == "d2" & B == "y", 4, 1) * ifelse(B == "y", 1.2, 1)
sets[[1]] <- mk("interaction", A, B, rnbinom(36, size = 5, mu = mu))
# 2. 3 x 3, additive, 5 per cell, theta about 2: averaged effect.
A <- rep(c("ctl", "low", "high"), each = 15); B <- rep(rep(c("p", "q", "r"), each = 5), 3)
mu <- c(ctl = 6, low = 8, high = 12)[A] * c(p = 1, q = 1.5, r = 0.8)[B]
sets[[2]] <- mk("additive", A, B, rnbinom(45, size = 2, mu = mu))
# 3. 2 x 2 with exposure (days observed), unequal cells.
A <- c(rep("wt", 11), rep("mut", 13)); B <- c(rep("m", 5), rep("f", 6), rep("m", 7), rep("f", 6))
expo <- round(runif(24, 2, 10), 1)
mu <- expo * c(wt = 1.5, mut = 2.5)[A] * c(m = 1, f = 1.3)[B]
sets[[3]] <- mk("exposure", A, B, rnbinom(24, size = 4, mu = mu), expo)
# 4. Underdispersed counts (binomial draws): theta has no finite maximum, Poisson is fitted.
A <- rep(c("a", "b"), each = 12); B <- rep(rep(c("u", "v"), each = 6), 2)
sets[[4]] <- mk("poisson_fallback", A, B, rbinom(24, 20, ifelse(A == "b", 0.6, 0.4)))
# 5. Same data as 2, eachLevel asked.
sets[[5]] <- sets[[2]]; sets[[5]]$name <- "additive_each"; sets[[5]]$eachLevel <- TRUE

recode <- function(d, ctl, r) {
  lvA <- c(ctl, setdiff(sort(unique(d$A)), ctl)); lvB <- sort(unique(d$B)); X <- list(); an <- c()
  for (k in seq_along(lvA[-1])) { nm <- paste0("a", k - 1); X[[nm]] <- as.numeric(d$A == lvA[k + 1]); an <- c(an, nm) }
  others <- if (is.null(r)) lvB[-length(lvB)] else setdiff(lvB, r); last <- lvB[length(lvB)]
  for (s in seq_along(others)) {
    bn <- paste0("b", s - 1); X[[bn]] <- ifelse(d$B == others[s], 1, if (is.null(r)) ifelse(d$B == last, -1, 0) else 0)
    for (a in an) X[[paste0(a, bn)]] <- X[[a]] * X[[bn]]
  }
  list(X = as.data.frame(X), an = an, lvA = lvA)
}
fitter <- function(fam) function(y, X, off) {
  f <- if (ncol(X)) as.formula(paste("y ~", paste(names(X), collapse = "+"))) else y ~ 1
  dd <- cbind(data.frame(y = y, off = off), X)
  if (fam == "nb") glm.nb(f, data = dd, offset = off, control = glm.control(maxit = 200, epsilon = 1e-12))
  else glm(f, data = dd, offset = off, family = if (fam == "poisson") poisson() else quasipoisson(), control = glm.control(maxit = 200, epsilon = 1e-12))
}
# Profile interval and LR (or F) P for coefficient `cn`, theta re-estimated in every refit.
prof <- function(fam, y, X, off, cn) {
  fit <- fitter(fam); full <- fit(y, X, off); b <- coef(full)[[cn]]; se <- sqrt(diag(vcov(full)))[[cn]]
  disp <- if (fam == "qp") pdisp(full) else 1; Xr <- X[, setdiff(names(X), cn), drop = FALSE]
  m2ll <- function(m) if (fam == "nb") -2 * as.numeric(logLik(m)) else deviance(m)
  stat <- function(v) { m <- fit(y, Xr, off + v * X[[cn]]); (m2ll(m) - m2ll(full)) / disp }
  crit <- if (fam == "qp") qt(0.975, df.residual(full)) else qnorm(0.975)
  root <- function(v) sign(v - b) * sqrt(max(stat(v), 0)) - 0
  edge <- function(dir) { v <- b; repeat { w <- v + dir * 0.5 * se; if (stat(w) > crit^2) return(c(v, w)); v <- w } }
  e1 <- edge(-1); e2 <- edge(1)
  lo <- uniroot(function(v) root(v) + crit, sort(e1), tol = 1e-11)$root
  hi <- uniroot(function(v) root(v) - crit, sort(e2), tol = 1e-11)$root
  s0 <- stat(0); p <- if (fam == "qp") pf(s0, 1, df.residual(full), lower.tail = FALSE) else pchisq(s0, 1, lower.tail = FALSE)
  list(estimate = b, se = se, lower = lo, upper = hi, stat = s0, p = p)
}

refs <- lapply(sets, function(d) {
  off <- if (is.null(d$exposure)) rep(0, length(d$y)) else log(d$exposure)
  ctl <- sort(unique(d$A))[1]
  dd <- data.frame(y = d$y, A = factor(d$A, levels = c(ctl, setdiff(sort(unique(d$A)), ctl))), B = factor(d$B), off = off)
  m1 <- tryCatch(glm.nb(y ~ A * B + offset(off), data = dd, control = glm.control(maxit = 200, epsilon = 1e-12)), warning = function(w) NULL)
  fam <- if (is.null(m1) || m1$theta > 1e6) "poisson" else "nb"
  if (fam == "poisson") m1 <- glm(y ~ A * B + offset(off), data = dd, family = poisson())
  m0 <- if (fam == "nb") glm.nb(y ~ A + B + offset(off), data = dd, control = glm.control(maxit = 200, epsilon = 1e-12)) else glm(y ~ A + B + offset(off), data = dd, family = poisson())
  if (fam == "nb") { av <- anova(m0, m1); lr <- av[2, "LR stat."]; lrp <- av[2, "Pr(Chi)"] }
  else { av <- anova(m0, m1, test = "Chisq"); lr <- av[2, "Deviance"]; lrp <- av[2, "Pr(>Chi)"] }
  present <- lrp < 0.05; simple <- present || d$eachLevel
  em <- if (simple) emmeans(m1, ~ A | B, offset = 0) else emmeans(m1, ~ A, offset = 0)
  ct <- summary(contrast(em, "trt.vs.ctrl", ref = 1, adjust = "none"), infer = TRUE)
  rows <- lapply(seq_len(nrow(ct)), function(i) {
    r <- if (simple) as.character(ct$B[i]) else NULL
    rc <- recode(d, ctl, r); k <- match(sub(" - .*", "", as.character(ct$contrast[i])), rc$lvA[-1])
    pr <- prof(fam, d$y, rc$X, off, rc$an[k])
    list(target = rc$lvA[k + 1], at = r, logEstimate = ct$estimate[i], se = ct$SE[i], z = ct$z.ratio[i],
         waldLower = ct$asymp.LCL[i], waldUpper = ct$asymp.UCL[i], profLogEstimate = pr$estimate, profSe = pr$se,
         profLower = pr$lower, profUpper = pr$upper, lr = pr$stat, p = pr$p)
  })
  ph <- p.adjust(sapply(rows, `[[`, "p"), "holm"); for (i in seq_along(rows)) rows[[i]]$pHolm <- ph[i]
  q1 <- glm(y ~ A * B + offset(off), data = dd, family = quasipoisson(), control = glm.control(maxit = 200, epsilon = 1e-12)); q0 <- glm(y ~ A + B + offset(off), data = dd, family = quasipoisson(), control = glm.control(maxit = 200, epsilon = 1e-12))
  qa <- anova(q0, q1, test = "F", dispersion = pdisp(q1))
  qrows <- lapply(if (simple) sort(unique(d$B)) else list(NULL), function(r) {
    rc <- recode(d, ctl, r); lapply(seq_along(rc$an), function(k) { pr <- prof("qp", d$y, rc$X, off, rc$an[k])
      list(target = rc$lvA[k + 1], at = r, logEstimate = pr$estimate, se = pr$se, lower = pr$lower, upper = pr$upper, F = pr$stat, p = pr$p) }) })
  pz <- glm(y ~ A * B + offset(off), data = dd, family = poisson(), control = glm.control(maxit = 200, epsilon = 1e-12))
  list(name = d$name, data = list(A = d$A, B = d$B, y = d$y, exposure = d$exposure), eachLevel = d$eachLevel, family = fam,
       theta = if (fam == "nb") m1$theta else NULL, seTheta = if (fam == "nb") m1$SE.theta else NULL,
       logLik = as.numeric(logLik(m1)), interaction = list(lr = lr, df = 2 * 0 + (nlevels(dd$A) - 1) * (nlevels(dd$B) - 1), p = lrp),
       simple = simple, contrasts = rows,
       quasi = list(dispersion = pdisp(q1), F = qa[2, "F"], df1 = qa[2, "Df"], df2 = qa[2, "Resid. Df"], p = qa[2, "Pr(>F)"], contrasts = do.call(c, qrows)),
       pearsonRatio = sum(residuals(pz, type = "pearson")^2) / df.residual(pz))
})
writeLines(toJSON(list(source = paste("R", getRversion(), "MASS", packageVersion("MASS"), "emmeans", packageVersion("emmeans")), sets = refs),
                  auto_unbox = TRUE, digits = NA, null = "null", pretty = TRUE), "refs-counts.json")
