# Review round 1 of the wire-three job (4 Dec 2026): a second tool for the 95% CIs that had none.
# Written from the published methods, not from Tally's code:
# - adjusted means (estimated marginal means; Searle, Speed and Milliken 1980; Lenth's emmeans): lm with the groups and what
#   is allowed for, no interaction; emmeans over the groups, covariates at their mean, every level of the other factors weighted
#   equally; 95% CI = estimate +/- qt(0.975, residual df) x SE.
# - hazard ratios of the Cox model with three factors and all their interactions (survival::coxph, Efron's method for ties):
#   the hazard ratio of the treatment within one combination of the other two factors is the treatment's coefficient when those
#   two factors have that combination as their reference levels (same model, same likelihood). Its profile-likelihood 95% CI
#   (Venzon and Moolgavkar 1988): refit with that coefficient fixed at b through offset(b * x), the others free, and find the
#   two b where 2 x (maximum log-likelihood - profile log-likelihood) = qchisq(0.95, 1).
# R and its packages are GPL: run for numbers only, nothing vendored. Run from this folder: Rscript reference.R
# Output: reference.json. MIT License, Copyright (c) 2026 Daniel Brady (this script).
suppressMessages({ library(survival); library(emmeans) })
rd <- function(f) read.csv(f, check.names = FALSE, stringsAsFactors = FALSE, encoding = "UTF-8")

adj <- function(file, ctl, form, names) {
  d <- rd(file); colnames(d) <- names
  for (v in setdiff(names, c("id", "y", "start"))) d[[v]] <- factor(d[[v]])
  d$group <- relevel(d$group, ctl)
  fit <- lm(form, data = d)
  em <- summary(emmeans(fit, "group"), level = 0.95)
  list(dfResidual = df.residual(fit),
       adjustedMeans = lapply(seq_len(nrow(em)), function(i) list(name = as.character(em$group[i]), estimate = em$emmean[i], se = em$SE[i], ci = c(em$lower.CL[i], em$upper.CL[i]))))
}

cox <- function(file, ctl, target) {
  d <- rd(file); colnames(d) <- c("id", "A", "B", "C", "t", "died")
  d$e <- as.integer(d$died == "yes"); d$A <- relevel(factor(d$A), ctl)
  out <- list()
  for (b in sort(unique(d$B))) for (cc in sort(unique(d$C))) {
    d$B2 <- relevel(factor(d$B), b); d$C2 <- relevel(factor(d$C), cc)
    X <- model.matrix(~ A * B2 * C2, d)[, -1, drop = FALSE]
    j <- which(colnames(X) == paste0("A", target))
    full <- coxph(Surv(d$t, d$e) ~ X, ties = "efron")
    est <- unname(coef(full)[j]); lmax <- full$loglik[2]
    prof <- function(b0) {
      off <- b0 * X[, j]
      f <- coxph(Surv(d$t, d$e) ~ X[, -j, drop = FALSE] + offset(off), ties = "efron", control = coxph.control(iter.max = 100, eps = 1e-10))
      2 * (lmax - f$loglik[2]) - qchisq(0.95, 1)
    }
    se <- sqrt(full$var[j, j])
    lo <- uniroot(prof, c(est - 10 * se, est), tol = 1e-10)$root
    hi <- uniroot(prof, c(est, est + 10 * se), tol = 1e-10)$root
    out[[length(out) + 1]] <- list(of = c(target, ctl), at = list(B = b, C = cc), logEstimate = est, estimate = exp(est), ci = exp(c(lo, hi)))
  }
  list(hazardRatios = out)
}

res <- list(
  made = format(Sys.Date()), what = "R reference for the 95% CIs of engine-numbers.json",
  software = sprintf("%s; survival %s; emmeans %s", R.version.string, packageVersion("survival"), packageVersion("emmeans")),
  sets = list(
    "sheet-ancova" = adj("data-sheet-ancova.csv", "SW1", y ~ group + start, c("id", "group", "start", "y")),
    "sheet-additive" = adj("data-sheet-additive.csv", "C57", y ~ group + rep + inf, c("id", "group", "rep", "inf", "y")),
    "sheet-cox3" = cox("data-sheet-cox3.csv", "low sugar", "high sugar"),
    "page-ancova" = adj("data-page-ancova.csv", "A", y ~ group + start, c("id", "group", "start", "y")),
    "page-additive" = adj("data-page-additive.csv", "A", y ~ group + sex + batch + start, c("id", "group", "sex", "batch", "start", "y")),
    "page-cox3" = cox("data-page-cox3.csv", "ctl", "trt")))
# JSON by hand (no extra package): numbers to 15 significant digits
js <- function(x) {
  if (is.list(x)) {
    if (!is.null(names(x))) return(paste0("{", paste0('"', names(x), '": ', vapply(x, js, ""), collapse = ", "), "}"))
    return(paste0("[", paste0(vapply(x, js, ""), collapse = ", "), "]"))
  }
  if (is.character(x)) { s <- paste0('"', gsub('"', '\\\\"', x), '"'); return(if (length(x) > 1) paste0("[", paste(s, collapse = ", "), "]") else s) }
  s <- formatC(x, digits = 15, format = "g"); if (length(x) > 1) paste0("[", paste(s, collapse = ", "), "]") else s
}
writeLines(js(res), "reference.json")
cat(js(res), "\n")
