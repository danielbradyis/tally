# Reference numbers for the default of growth (results/mixed.mjs): the slope per subject fitted without being asked for.
# Run from tally/engine/results/test:   Rscript make_refs_growth_slopes.R   -> refs-growth-slopes.json
# R 4.3.3, lme4 1.1-35.1, pbkrtest 0.5.2, emmeans 1.10.0, jsonlite 1.8.8 (Ubuntu 24.04 apt). Numbers only, no code taken.
# Cases: A and C of refs-mixed.json (A: a start value, five lost readings; plain; on logs. C: subject variance at zero, so
# the slope fit is singular and is kept), and D: invented, seeded data with uneven times, unequal groups and dropout.
suppressMessages({ library(lme4); library(pbkrtest); library(emmeans); library(jsonlite) })
emm_options(lmer.df = "kenward-roger")
lctl <- lmerControl(optimizer = "bobyqa", optCtrl = list(rhobeg = 0.2, rhoend = 1e-12, maxfun = 1e5), check.conv.singular = "ignore")
refs <- function(d, ctl, cov = FALSE, log = FALSE) {
  d <- d[!is.na(d$y), ]; d$yy <- if (log) base::log(d$y) else d$y
  d$g <- relevel(factor(d$g), ref = ctl); d$t <- factor(d$t, levels = sort(unique(d$t))); d$tn <- as.numeric(as.character(d$t))
  one <- function(slope) {
    m <- lmer(as.formula(paste("yy ~ g * t", if (cov) "+ start" else "", if (slope) "+ (1 + tn | s)" else "+ (1 | s)")), data = d, REML = TRUE, control = lctl)
    b <- names(fixef(m)); ii <- grep(":", b); L <- matrix(0, length(ii), length(b)); for (k in seq_along(ii)) L[k, ii[k]] <- 1
    k <- KRmodcomp(m, L)$test["Ftest", ]
    em <- emmeans(m, ~ g | t); es <- as.data.frame(summary(em, infer = TRUE))
    ct <- as.data.frame(summary(contrast(em, "trt.vs.ctrl", ref = 1, adjust = "none"), infer = TRUE)); ct$pHolm <- p.adjust(ct$p.value, "holm")
    vc <- as.data.frame(VarCorr(m))
    list(singular = isSingular(m), sigma2 = sigma(m)^2, vc = setNames(as.list(vc$vcov), paste(vc$var1, vc$var2, sep = ".")), logLik = as.numeric(logLik(m)),
      interaction = list(F = k$stat, ndf = k$ndf, ddf = k$ddf, p = k$p.value),
      emm = list(g = as.character(es$g), t = as.character(es$t), est = es$emmean, se = es$SE, df = es$df, lo = es$lower.CL, hi = es$upper.CL),
      con = list(contrast = as.character(ct$contrast), t = as.character(ct$t), est = ct$estimate, se = ct$SE, df = ct$df, lo = ct$lower.CL, hi = ct$upper.CL, p = ct$p.value, pHolm = ct$pHolm))
  }
  list(slope = one(TRUE), intercept = one(FALSE))
}
M <- fromJSON("refs-mixed.json", simplifyVector = TRUE)
frame <- function(x) { d <- as.data.frame(lapply(x, function(v) if (is.list(v)) sapply(v, function(q) if (is.null(q)) NA else q) else v), stringsAsFactors = FALSE); d$y <- as.numeric(d$y); d }
A <- frame(M$A$data); C <- frame(M$C$data)
set.seed(20261119); tt <- c(0, 1, 2, 4, 8); n <- c(7, 11)
D <- do.call(rbind, lapply(1:2, function(j) do.call(rbind, lapply(seq_len(n[j]), function(i) {
  last <- sample(3:5, 1, prob = c(0.15, 0.15, 0.7)); u <- rnorm(1, 0, 0.8); b <- rnorm(1, 0, 0.25)
  data.frame(s = paste0("r", j, "_", i), g = c("ctl", "trt")[j], t = tt[1:last], y = round(12 + u + (0.6 + b + 0.15 * (j == 2)) * tt[1:last] + rnorm(last, 0, 0.9), 4)) }))))
out <- list(made = "make_refs_growth_slopes.R", versions = list(R = R.version.string, lme4 = as.character(packageVersion("lme4")), pbkrtest = as.character(packageVersion("pbkrtest")), emmeans = as.character(packageVersion("emmeans"))),
  A = refs(A, "chow", cov = TRUE), Aplain = refs(A, "chow"), Alog = refs(A, "chow", log = TRUE), C = refs(C, levels(factor(C$g))[1]),
  D = c(list(data = as.list(D)), refs(D, "ctl")))
writeLines(toJSON(out, digits = 15, auto_unbox = TRUE, na = "null"), "refs-growth-slopes.json")
for (k in c("A", "Aplain", "Alog", "C", "D")) cat(k, "singular", out[[k]]$slope$singular, "F", out[[k]]$slope$interaction$F, "ddf", out[[k]]$slope$interaction$ddf, "p", out[[k]]$slope$interaction$p, " | intercept p", out[[k]]$intercept$interaction$p, "\n")
