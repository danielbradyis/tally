# Reference numbers for the vialfrailty test above 200 clusters (survival2.test.mjs). MIT, Copyright (c) 2026 Daniel Brady.
# R 4.3.3, survival 3.5.8, jsonlite (Ubuntu archive). Synthetic data, seed 20261119; data stored with the numbers.
# 250 vials of 3 flies, gamma frailty variance 0.6, two groups. Theta: the maximum of R's integrated likelihood over
# fixed-theta fits at tight tolerances (optimize, tol 1e-10), as for frailtySim in make_refs_survival2.R.
# se: full information (sparse = FALSE); seSparse: R's default sparse fit's printed se at the same theta.
# Run from this folder: Rscript make_refs_vialfrailty_large.R
suppressMessages({ library(survival); library(jsonlite) })
set.seed(20261119)
G <- 250; v <- rep(1:G, each = 3); z <- rgamma(G, shape = 1 / 0.6, scale = 0.6)[v]; grp <- rep(c(0, 1), length.out = 3 * G)
t <- round(rexp(3 * G, 0.02 * z * exp(0.5 * grp)), 1); cen <- round(runif(3 * G, 20, 120), 1)
time <- pmax(0.1, pmin(t, cen)); ev <- as.integer(t <= cen)
d <- data.frame(time, ev, grp, vial = paste0("V", v))
ctl <- coxph.control(iter.max = 200, eps = 1e-12, toler.chol = 1e-13, outer.max = 50)
fixed <- function(th, sparse) suppressWarnings(coxph(Surv(time, ev) ~ grp + frailty(vial, theta = th, sparse = sparse), d, control = ctl))
th <- optimize(function(t) fixed(t, FALSE)$history[[1]]$c.loglik, c(0.05, 2), maximum = TRUE, tol = 1e-10)$maximum
fd <- fixed(th, FALSE); fs <- fixed(th, TRUE)
s0 <- coxph(Surv(time, ev) ~ grp, d, ties = "efron"); il <- fd$history[[1]]$c.loglik; stat <- 2 * (il - s0$loglik[2])
out <- list(data = d, clusters = G, theta = th, coef = unname(coef(fd)[1]), se = unname(sqrt(fd$var[1, 1])),
  coefSparse = unname(coef(fs)[1]), seSparse = unname(sqrt(fs$var[1, 1])), il = il, stat = stat, p = 0.5 * pchisq(stat, 1, lower.tail = FALSE),
  events = sum(ev), r = R.version.string, survival = as.character(packageVersion("survival")))
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, dataframe = "rows"), "refs-vialfrailty-large.json")
cat(th, out$coef, out$se, out$coefSparse, out$seSparse, il, sum(ev), "\n")
