# R check of the few-cluster rule of results/icluster.mjs (QUESTIONS.md 19 November 2026, "icluster few vials: CR2").
# Run on 19 November 2026 (R 4.3.3, clubSandwich 0.5.10; branch claude/tally-engine-r-checks-2). It writes refs-icluster-cr2-r.json,
# to be compared with refs-icluster-cr2.json (NumPy) and the engine at 1e-8.
# GEE part (results: QUESTIONS.md 19 November 2026, "r-checks-2: icluster CR2 against clubSandwich"): glm binomial cloglog with offset on the rows rebuilt from R's edges (as make_refs_icluster.R), then
# clubSandwich::vcovCR(type = "CR2", cluster = vial) and coef_test(test = "Satterthwaite") for each contrast
# (interaction, treatment within each line, line within each treatment) via linear_contrast / Wald_test with one row.
# clubSandwich's glm method does NOT equal the engine's rule: it takes another (equally unbiased) root; see the whitened-rows note below.
# Design df: lm of any outcome on the fly columns (intercept, within, treatment, interaction), CR2,
# Satterthwaite df of each contrast (the df do not depend on the outcome).
# Weibull part: no package computes CR2 for survreg; the NumPy reference (make_refs_icluster_cr2.py) is the check.
# Run from tally/engine/results/test:  Rscript make_refs_icluster_cr2.R
suppressPackageStartupMessages({ library(clubSandwich); library(jsonlite) })
REF <- fromJSON("refs-icluster.json", simplifyVector = FALSE)
rowsOf <- function(L, R, e) {
  out <- NULL
  for (i in seq_along(L)) for (j in 2:length(e)) {
    a <- e[j - 1]; b <- e[j]
    if (L[i] > a) out <- rbind(out, c(i, j - 1, 0, log(min(b, L[i]) - a)))
    if (!is.na(R[i]) && R[i] <= b) { out <- rbind(out, c(i, j - 1, 1, log(R[i] - L[i]))); break }
    if (is.na(R[i]) && L[i] <= b) break
  }
  data.frame(row = out[, 1], bin = out[, 2], y = out[, 3], off = out[, 4])
}
cases <- lapply(REF$cases, function(c) {
  d <- c$data; L <- unlist(d$lastAlive); R <- sapply(d$foundDead, function(v) if (is.null(v)) NA else v)
  w <- as.integer(unlist(d$within) == "mut"); t <- as.integer(unlist(d$treatment) == "yeast"); vial <- unlist(d$cluster)
  pp <- rowsOf(L, R, unlist(c$edges)); pp$w <- w[pp$row]; pp$t <- t[pp$row]; pp$vial <- vial[pp$row]
  K <- length(unlist(c$edges)) - 1
  # start values and tolerance as make_refs_icluster.R (without them glm diverges on one_bin_8vials), then a Fisher
  # scoring polish and a refit started at the polished estimate, so clubSandwich sees the converged fit
  fo <- if (K > 1) y ~ factor(bin) + w * t + offset(off) else y ~ w * t + offset(off)
  st <- c(log(sum(pp$y) / sum(exp(pp$off))), rep(0, K - 1 + 3))
  ctl <- glm.control(epsilon = 1e-14, maxit = 100)
  f <- glm(fo, family = binomial("cloglog"), data = pp, start = st, control = ctl)
  X <- model.matrix(f); b <- coef(f)
  for (it in 1:50) {
    eta <- drop(X %*% b) + pp$off; mu <- 1 - exp(-exp(eta)); dmu <- exp(eta - exp(eta)); v <- mu * (1 - mu)
    step <- solve(crossprod(X * (dmu / sqrt(v))), colSums(X * ((pp$y - mu) / v * dmu))); b <- b + step
    if (max(abs(step)) < 1e-13) break }
  f <- glm(fo, family = binomial("cloglog"), data = pp, start = unname(b), control = ctl)
  V <- vcovCR(f, cluster = pp$vial, type = "CR2")
  p <- length(coef(f)); iw <- p - 2; it <- p - 1; iwt <- p
  C <- function(idx) { v <- rep(0, p); v[idx] <- 1; matrix(v, 1) }
  con <- list(interaction = C(iwt), simple0 = C(it), simple1 = C(c(it, iwt)), line0 = C(iw), line1 = C(c(iw, iwt)))
  gee <- lapply(con, function(Cm) {
    lc <- linear_contrast(f, vcov = V, contrasts = Cm, test = "Satterthwaite")
    list(coef = lc$Est, se = lc$SE, df = lc$df)
  })
  # The same contrasts from clubSandwich's lm method on the working-weighted (whitened) rows: z = sqrt(w) X b + sqrt(w) e
  # regressed on sqrt(w) X, whose residuals are the weighted working residuals. Its CR2 is A_g = (I - H_gg)^(-1/2) in
  # that space (the engine's and the NumPy rule). clubSandwich's glm method above instead puts the symmetric root on
  # Theta^(1/2)(I - H_gg)Theta Theta^(1/2) with Theta = V(mu) (Pustejovsky and Tipton 2018, eq. 6): both meet the
  # Bell-McCaffrey unbiasedness condition, they differ when V(mu) varies within a vial (QUESTIONS.md, r-checks-2).
  Xm <- model.matrix(f); ww <- weights(f, "working"); Xs <- Xm * sqrt(ww); es <- residuals(f, "working") * sqrt(ww)
  zz <- drop(Xs %*% coef(f)) + es
  h <- lm(zz ~ Xs - 1); Vw <- vcovCR(h, cluster = pp$vial, type = "CR2")
  white <- lapply(con, function(Cm) {
    lc <- linear_contrast(h, vcov = Vw, contrasts = Cm, test = "Satterthwaite")
    list(coef = lc$Est, se = lc$SE, df = lc$df)
  })
  # design df: lm on the fly columns (outcome irrelevant for the df; a fixed pseudo-random one avoids a zero fit)
  fl <- data.frame(w = w, t = t, wt = w * t, vial = vial, yy = sin(seq_along(w)))
  g <- lm(yy ~ w + t + wt, data = fl); Vd <- vcovCR(g, cluster = fl$vial, type = "CR2")
  dcon <- list(interaction = c(0, 0, 0, 1), simple0 = c(0, 0, 1, 0), simple1 = c(0, 0, 1, 1), line0 = c(0, 1, 0, 0), line1 = c(0, 1, 0, 1))
  ddf <- lapply(dcon, function(v) linear_contrast(g, vcov = Vd, contrasts = matrix(v, 1), test = "Satterthwaite")$df)
  list(id = c$id, coefficients = unname(coef(f)), cr2Cov = unname(as.matrix(V)), gee = gee,
       whitenedCoefficients = unname(coef(h)), whitenedCr2Cov = unname(as.matrix(Vw)), whitened = white, designDf = ddf)
})
writeLines(toJSON(list(made = "Rscript make_refs_icluster_cr2.R", R = R.version.string, clubSandwich = as.character(packageVersion("clubSandwich")), cases = cases),
                  auto_unbox = TRUE, digits = NA, pretty = TRUE), "refs-icluster-cr2-r.json")
