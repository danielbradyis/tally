# R reference numbers for results/survival.mjs (test/survival.test.mjs) on the synthetic data in refs-survival.json
# (written by make_refs_survival.py). MIT, Copyright (c) 2026 Daniel Brady. R survival (LGPL; numbers only, no code taken).
# Run from this folder after the Python script:  Rscript make_refs_survival.R      -> refs-survival-r.json
suppressMessages({ library(survival); library(jsonlite) })
d <- as.data.frame(fromJSON("refs-survival.json")$data)
km <- survfit(Surv(time, event) ~ group, data = d, conf.type = "log-log")
tab <- summary(km)$table; s20 <- summary(km, times = 20)$surv
lr <- survdiff(Surv(time, event) ~ group, data = d)
cx <- coxph(Surv(time, event) ~ group, data = d, ties = "efron"); ci <- exp(confint(cx))
na <- function(x) if (is.na(x)) NULL else unname(x)
out <- list(versions = list(R = R.version.string, survival = as.character(packageVersion("survival"))),
  survfit = list(median = unname(tab[, "median"]), medianLo = lapply(tab[, "0.95LCL"], na), medianHi = lapply(tab[, "0.95UCL"], na), S20 = s20),
  survdiff = list(chisq = lr$chisq, p = pchisq(lr$chisq, 1, lower.tail = FALSE)),
  coxph = list(coef = unname(coef(cx)), se = unname(sqrt(diag(vcov(cx)))), HR = unname(exp(coef(cx))), HRlo = ci[1], HRhi = ci[2]))
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", pretty = TRUE), "refs-survival-r.json")
