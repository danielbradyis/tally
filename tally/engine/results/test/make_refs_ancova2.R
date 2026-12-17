# Reference values for ancova2 (ancova.mjs): two factors with a start value, y ~ group * by + x.
# R lm with contr.sum, car::Anova type 3; emmeans at the covariate mean (equal weights over `by`);
# Dunnett adjusted P from mvtnorm::pmvt (TVPACK, exact for two contrasts at integer df); sandwich HC3.
# Run: Rscript make_refs_ancova2.R > refs-ancova2.json   MIT, Copyright (c) 2026 Daniel Brady.
suppressPackageStartupMessages({ library(car); library(emmeans); library(sandwich); library(mvtnorm); library(jsonlite) })
options(contrasts = c("contr.sum", "contr.poly"))
emm_options(msg.interaction = FALSE)

make <- function(seed, groups, bys, n, eff, inter, logScale) {
  set.seed(seed)
  d <- expand.grid(i = seq_len(n), group = groups, by = bys, stringsAsFactors = FALSE)
  d <- d[-sample(nrow(d), 3), ]                       # unbalanced cells
  d$x <- round(runif(nrow(d), 8, 20), 2)
  gi <- match(d$group, groups) - 1; bi <- match(d$by, bys) - 1
  mu <- 3 + 0.7 * d$x + eff * gi + 0.8 * bi + inter * gi * bi
  d$y <- round(if (logScale) exp(log(mu) + rnorm(nrow(d), 0, 0.12)) else mu + rnorm(nrow(d), 0, 1.2), 3)
  d
}

# P(|T_j| < q for all j), T multivariate t: inclusion-exclusion over the 2^m corners of the joint CDF (TVPACK takes only lower = -Inf).
box <- function(q, df, R) { m <- nrow(R); s <- 0
  for (k in 0:(2^m - 1)) { sg <- ifelse(bitwAnd(k, 2^(0:(m - 1))) > 0, -1, 1)
    s <- s + prod(sg) * pmvt(lower = rep(-Inf, m), upper = sg * q, df = df, corr = R, algorithm = TVPACK(abseps = 1e-14))[1] }
  s }

ref <- function(id, d, logScale, eachLevel) {
  e <- d; if (logScale) { e$y <- log(e$y); e$x <- log(e$x) }
  e$group <- factor(e$group); e$by <- factor(e$by)
  fit <- lm(y ~ group * by + x, data = e)
  a3 <- Anova(fit, type = 3)
  tab <- lapply(c("group", "by", "group:by", "x"), function(t) list(term = t, df = a3[t, "Df"], ss = a3[t, "Sum Sq"], F = a3[t, "F value"], p = a3[t, "Pr(>F)"]))
  pInter <- a3["group:by", "Pr(>F)"]; simple <- eachLevel || pInter < 0.05
  spec <- if (simple) ~ group | by else ~ group
  em <- emmeans(fit, spec)
  ct <- contrast(em, "trt.vs.ctrl", ref = 1, adjust = "none")
  cs <- summary(ct, infer = c(TRUE, TRUE))
  V <- vcov(ct); byv <- if (simple) as.character(cs$by) else rep("", nrow(cs))
  pD <- numeric(nrow(cs)); crit <- numeric(nrow(cs))
  for (b in unique(byv)) {
    w <- which(byv == b); R <- cov2cor(V[w, w, drop = FALSE]); df <- cs$df[w[1]]
    crit[w] <- if (length(w) == 1) qt(0.975, df) else uniroot(function(q) box(q, df, R) - 0.95, c(1, 6), tol = 1e-13)$root
    for (i in w) { q <- abs(cs$t.ratio[i]); m <- length(w)
      pD[i] <- if (m == 1) cs$p.value[i] else 1 - box(q, df, R) }
  }
  sem <- summary(em)
  hc <- vcovHC(fit, type = "HC3")
  hs <- summary(contrast(emmeans(fit, spec, vcov. = hc), "trt.vs.ctrl", ref = 1, adjust = "none"), infer = c(TRUE, TRUE))
  base <- lm(y ~ group * by + x, data = e)
  sl <- function(term) { big <- update(base, as.formula(paste(". ~ . +", term))); a <- anova(base, big); list(term = term, F = a$F[2], p = a[2, "Pr(>F)"], df = c(a$Df[2], a$Res.Df[2])) }
  list(id = id, log = logScale, eachLevel = eachLevel, data = list(y = d$y, group = d$group, sex = d$by, x = d$x),
    anova = tab, residualDf = fit$df.residual, sigma = summary(fit)$sigma, simple = simple,
    slope = unname(coef(fit)["x"]), xMean = mean(e$x),
    means = lapply(seq_len(nrow(sem)), function(i) list(group = as.character(sem$group[i]), by = if (simple) as.character(sem$by[i]) else NULL,
      estimate = sem$emmean[i], se = sem$SE[i], lower = sem$lower.CL[i], upper = sem$upper.CL[i])),
    contrasts = lapply(seq_len(nrow(cs)), function(i) list(contrast = as.character(cs$contrast[i]), by = if (simple) byv[i] else NULL,
      estimate = cs$estimate[i], se = cs$SE[i], lower = cs$lower.CL[i], upper = cs$upper.CL[i], t = cs$t.ratio[i], df = cs$df[i], p = cs$p.value[i],
      pHolm = p.adjust(cs$p.value, "holm")[i], pDunnett = pD[i], critical = crit[i])),
    hc3 = lapply(seq_len(nrow(hs)), function(i) list(estimate = hs$estimate[i], se = hs$SE[i], p = hs$p.value[i], lower = hs$lower.CL[i], upper = hs$upper.CL[i])),
    slopes = list(sl("group:x"), sl("by:x")))
}

out <- list(
  generated = paste("R", getRversion(), "car", packageVersion("car"), "emmeans", packageVersion("emmeans"), "sandwich", packageVersion("sandwich"), "mvtnorm", packageVersion("mvtnorm")),
  cases = list(
    ref("main_effect_3x2", make(101, c("A", "B", "C"), c("F", "M"), 6, 1.2, 0, FALSE), FALSE, FALSE),
    ref("interaction_2x2", make(202, c("ctl", "trt"), c("F", "M"), 7, 0.5, 3.0, FALSE), FALSE, FALSE),
    ref("log_each_level_3x3", make(303, c("A", "B", "C"), c("p", "q", "r"), 5, 1.0, 0.4, TRUE), TRUE, TRUE)))
cat(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null"))
