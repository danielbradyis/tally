# R references for the Cox additions in survival.mjs (NOTES-COX-2.md), read by cox2-r.test.mjs.
# Run from tally/engine/survival:  Rscript test/cox2-r.R
# R 4.3.3, survival 3.5.8, coxphf 1.13.4, jsonlite 1.8.8 (Ubuntu archive r-base-core, r-cran-survival,
# r-cran-jsonlite; coxphf from CRAN). Only R's output numbers are stored; no R code is copied.
# The data sets are simulated here from fixed seeds (our own data) and stored with the numbers.
suppressMessages({ library(survival); library(coxphf); library(jsonlite) })
out <- list(versions = list(R = R.version.string, survival = as.character(packageVersion("survival")),
                            coxphf = as.character(packageVersion("coxphf"))))

# ---- syn1: right-censored, tied integer times, two strata, 12 clusters, weights and an offset
set.seed(20261119)
n <- 80
syn1 <- data.frame(x1 = round(rnorm(n), 3), x2 = rbinom(n, 1, 0.5), st = rep(1:2, length.out = n),
                   cl = sample(1:12, n, replace = TRUE), w = sample(c(0.5, 1, 2, 3), n, replace = TRUE),
                   o = round(runif(n, -0.5, 0.5), 3))
syn1$time <- pmax(1, round(rexp(n, exp(0.6 * syn1$x1 - 0.5 * syn1$x2 + syn1$o)) * 10))
syn1$event <- rbinom(n, 1, 0.75)
# ---- syn2: (start, stop] rows, two rows for some subjects, tied stops, unweighted
set.seed(7)
m <- 50
s2 <- data.frame(id = 1:m, x = round(rnorm(m), 2), z = rbinom(m, 1, 0.4))
s2$stop <- pmax(2, round(rexp(m, exp(0.5 * s2$x)) * 8))
s2$event <- rbinom(m, 1, 0.8)
split2 <- s2$stop > 4 & (1:m) %% 2 == 0
syn2 <- rbind(transform(s2[!split2, ], start = 0),
              transform(s2[split2, ], start = 0, stop = 3, event = 0),
              transform(s2[split2, ], start = 3))
syn2 <- syn2[order(syn2$id, syn2$start), c("id", "start", "stop", "event", "x", "z")]

profile1 <- data.frame(x1 = 0.5, x2 = 1, o = 0.2)
zero1 <- data.frame(x1 = 0, x2 = 0, o = 0)
curve <- function(sf) {
  s <- summary(sf, censored = TRUE)
  lst <- list(time = sf$time, cumhaz = c(sf$cumhaz), surv = c(sf$surv), se = c(sf$std.err),
              lower = c(sf$lower), upper = c(sf$upper), n_risk = sf$n.risk, n_event = sf$n.event)
  if (!is.null(sf$strata)) lst$strata <- rep(seq_along(sf$strata), sf$strata)
  lst
}
coxOut <- function(f, data, profile, zero) {
  r <- list(coef = unname(coef(f)), se = unname(sqrt(diag(if (is.null(f$naive.var)) f$var else f$naive.var))),
            loglik = f$loglik, score = unname(f$score), wald = unname(f$wald.test),
            mart = unname(residuals(f, "martingale")), dev = unname(residuals(f, "deviance")),
            scoreres = unname(residuals(f, "score")), dfbeta = unname(residuals(f, "dfbeta")),
            dfbetas = unname(residuals(f, "dfbetas")))
  sch <- residuals(f, "schoenfeld")
  r$sch <- unname(as.matrix(sch)); r$sch_time <- as.numeric(rownames(as.matrix(sch)))
  if (!is.null(f$naive.var)) { r$robust_se <- unname(sqrt(diag(f$var))); r$rscore <- unname(f$rscore); r$robust_wald <- unname(f$wald.test) }
  cc <- concordance(f)
  r$concordance_count <- unname(if (is.matrix(cc$count)) colSums(cc$count)[1:3] else cc$count[1:3]); r$concordance <- unname(cc$concordance); r$concordance_se <- sqrt(unname(cc$var))
  sts <- if (is.null(data$st)) list(NULL) else sort(unique(data$st))
  each <- function(nd) lapply(sts, function(s) { if (!is.null(s)) nd$st <- s; curve(survfit(f, newdata = nd)) })
  r$curve <- each(profile); r$curve0 <- each(zero)
  r
}
fitsyn1 <- function(ties) coxph(Surv(time, event) ~ x1 + x2 + offset(o) + strata(st), data = syn1, weights = w, ties = ties, robust = FALSE)
out$syn1 <- list(data = syn1, profile = profile1,
  efron = coxOut(fitsyn1("efron"), syn1, profile1, zero1),
  breslow = coxOut(fitsyn1("breslow"), syn1, profile1, zero1),
  cluster = { f <- coxph(Surv(time, event) ~ x1 + x2 + offset(o) + strata(st), data = syn1, weights = w, cluster = cl);
              # R's rscore leaves the offset out (it equals the no-offset fit's), so the robust score test
              # with the offset is built from R's own score residuals at beta = 0: u' (S'S)^-1 u.
              f0 <- suppressWarnings(coxph(Surv(time, event) ~ x1 + x2 + offset(o) + strata(st), data = syn1, weights = w,
                                           init = c(0, 0), iter.max = 0))
              sres <- residuals(f0, type = "score", collapse = syn1$cl, weighted = TRUE); u <- colSums(sres)
              fw <- coxph(Surv(time, event) ~ x1 + x2 + strata(st), data = syn1, weights = w, cluster = cl)
              list(coef = unname(coef(f)), se = unname(sqrt(diag(f$naive.var))), robust_se = unname(sqrt(diag(f$var))),
                   rscore_offset_by_residuals = c(t(u) %*% solve(t(sres) %*% sres) %*% u), rscore_r = unname(f$rscore),
                   robust_wald = unname(f$wald.test), noofs_coef = unname(coef(fw)), noofs_robust_se = unname(sqrt(diag(fw$var))),
                   noofs_rscore = unname(fw$rscore)) },
  unweighted_cluster = { f <- coxph(Surv(time, event) ~ x1 + x2 + strata(st), data = syn1, cluster = cl);
              list(coef = unname(coef(f)), robust_se = unname(sqrt(diag(f$var))), rscore = unname(f$rscore)) })
# profile limits with weights and offset: x1 * b moved into offset(), x2 refitted, uniroot
f1 <- fitsyn1("efron"); cut <- qchisq(0.95, 1)
prof <- function(b) coxph(Surv(time, event) ~ x2 + offset(o + b * x1) + strata(st), data = syn1, weights = w)$loglik[2]
g <- function(b) 2 * (f1$loglik[2] - prof(b)) - cut
b1 <- coef(f1)[1]; h <- 1.96 * sqrt(f1$var[1, 1])
out$syn1$profile_x1 <- c(uniroot(g, c(b1 - 4 * h, b1), tol = 1e-13)$root, uniroot(g, c(b1, b1 + 4 * h), tol = 1e-13)$root)

profile2 <- data.frame(x = -0.3, z = 1)
out$syn2 <- list(data = syn2, profile = profile2,
  efron = coxOut(coxph(Surv(start, stop, event) ~ x + z, data = syn2), syn2, profile2, data.frame(x = 0, z = 0)),
  cluster = { f <- coxph(Surv(start, stop, event) ~ x + z, data = syn2, cluster = id);
              list(robust_se = unname(sqrt(diag(f$var))), rscore = unname(f$rscore)) })

# ---- Firth: monotone likelihood (no deaths in group z = 1 before the last death) and a 2-column case
set.seed(11)
k <- 40
f3 <- data.frame(time = round(rexp(k) * 10, 1) + 0.1, x = round(rnorm(k), 2), z = rep(0:1, each = k / 2))
f3$event <- ifelse(f3$z == 1, 0, rbinom(k, 1, 0.8))
f3$time[f3$z == 1] <- f3$time[f3$z == 1] + 5
firthOut <- function(form, data) {
  f <- coxphf(form, data = data, pl = TRUE, maxit = 500, epsilon = 1e-12, gconv = 1e-12, maxstep = 0.5)
  w <- coxphf(form, data = data, pl = FALSE, maxit = 500, epsilon = 1e-12, gconv = 1e-12)
  list(coef = unname(f$coefficients), var = unname(f$var), loglik = unname(f$loglik), lower = unname(f$ci.lower),
       upper = unname(f$ci.upper), prob = unname(f$prob), wald_prob = unname(w$prob), iter = f$iter)
}
out$firth <- list(data = f3,
  z = firthOut(Surv(time, event) ~ z, f3),
  xz = firthOut(Surv(time, event) ~ x + z, f3),
  x_only = firthOut(Surv(time, event) ~ x, f3),
  coxph_z = tryCatch({ f <- suppressWarnings(coxph(Surv(time, event) ~ z, data = f3, ties = "breslow")); unname(coef(f)) }, error = function(e) NA))
# ---- a profile refit that fails: found by a seeded search in the engine; at the first trial value of
# the upper search for x0 (estimate + 1.96 SE) R's refit of x1 with x0 * b as offset does not converge either
fr <- data.frame(time = c(5, 6, 8, 4, 10, 18), event = c(0, 1, 0, 1, 1, 1), x0 = c(-1.92, 0, 114.65, -1.51, 0, -0.02),
                 x1 = c(137.78, 0, 17.2, 11.1, -98.26, -11.3))
ff <- coxph(Surv(time, event) ~ x0 + x1, data = fr); bup <- coef(ff)[1] + qnorm(0.975) * sqrt(ff$var[1, 1])
out$failed_refit <- list(data = fr, coef = unname(coef(ff)), b = unname(bup),
  r_refit = tryCatch({ coxph(Surv(time, event) ~ x1 + offset(bup * x0), data = fr); "converged" },
                     warning = function(w) conditionMessage(w), error = function(e) conditionMessage(e)))
# ---- Kaplan-Meier medians at an exact S = 0.5 stretch (R: midpoint when the curve drops later)
kmq <- function(t, e, g = rep(1, length(t))) {
  f <- survfit(Surv(t, e) ~ g, conf.type = "log-log")
  tab <- summary(f)$table; if (is.null(dim(tab))) tab <- t(tab)
  list(time = t, event = e, group = g, median = unname(tab[, "median"]), lcl = unname(tab[, "0.95LCL"]), ucl = unname(tab[, "0.95UCL"]))
}
set.seed(42)
gg <- rep(1:4, each = 12)
tt <- sample(1:15, 48, replace = TRUE); ee <- rbinom(48, 1, 0.85)
out$km_median <- list(kmq(1:10, rep(1, 10)), kmq(c(1, 2, 3, 4), c(1, 1, 0, 1)), kmq(c(1, 2, 3, 4), c(1, 1, 0, 0)),
                      kmq(c(2, 2, 5, 5, 7, 9), c(1, 1, 1, 0, 1, 1)), kmq(tt, ee, gg))
cat(toJSON(out, digits = NA, auto_unbox = TRUE, matrix = "rowmajor"), file = "test/cox2-r.json")
