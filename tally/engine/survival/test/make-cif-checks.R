# Remakes cif-checks.json: R cmprsk numbers (numbers only; cmprsk is GPL and is not shipped or read).
# Run from this folder: Rscript make-cif-checks.R
suppressPackageStartupMessages({ library(cmprsk); library(jsonlite) })
set.seed(20261119)
mk <- function(n, K, ncause, cens, tmax) {
  g <- sample(letters[1:K], n, TRUE)
  t <- sample(1:tmax, n, TRUE)
  s <- sample(1:ncause, n, TRUE); s[runif(n) < cens] <- 0
  list(time = t, status = s, group = g, x1 = round(rnorm(n), 2), x2 = as.numeric(runif(n) < 0.4), strata = sample(c("u", "v"), n, TRUE))
}
cases <- list(mk(40, 2, 2, 0.2, 10), mk(120, 3, 2, 0.3, 25), mk(200, 2, 3, 0.1, 15), mk(60, 4, 2, 0.4, 8), mk(25, 2, 2, 0, 30))
fmt <- function(v) unname(as.numeric(v))
# log(-log F) limits (Kalbfleisch and Prentice 2002; Pintilie 2006, ch. 4) from cuminc's est and var,
# computed here in R as a second implementation of the formula (cmprsk itself gives no limits).
ll <- function(est, var, sgn) ifelse(est > 0 & est < 1, est^exp(sgn * qnorm(0.975) * sqrt(var) / (est * log(est))), NA)
out <- lapply(seq_along(cases), function(i) {
  s <- cases[[i]]
  ci <- cuminc(s$time, s$status, s$group, cencode = 0)
  ci.s <- cuminc(s$time, s$status, s$group, s$strata, cencode = 0)
  curves <- lapply(names(ci)[names(ci) != "Tests"], function(k) { x <- ci[[k]]; list(key = k, time = fmt(x$time), est = fmt(x$est), var = fmt(x$var), lower = fmt(ll(x$est, x$var, -1)), upper = fmt(ll(x$est, x$var, 1))) })
  fg <- crr(s$time, s$status, cbind(x1 = s$x1, x2 = s$x2), failcode = 1, cencode = 0, gtol = 1e-12)
  fg2 <- crr(s$time, s$status, cbind(x1 = s$x1), failcode = 2, cencode = 0, gtol = 1e-12)
  list(data = s, curves = curves,
       gray = list(stat = fmt(ci$Tests[, "stat"]), df = fmt(ci$Tests[, "df"]), p = fmt(ci$Tests[, "pv"]), cause = rownames(ci$Tests)),
       grayStrata = list(stat = fmt(ci.s$Tests[, "stat"]), df = fmt(ci.s$Tests[, "df"]), p = fmt(ci.s$Tests[, "pv"])),
       crr = list(coef = fmt(fg$coef), var = fmt(fg$var), loglik = fg$loglik, loglik.null = fg$loglik.null),
       crr2 = list(coef = fmt(fg2$coef), var = fmt(fg2$var), loglik = fg2$loglik))
})
# The stored case G6.cif.1 refitted with a tight tolerance (the stored crr used the default gtol = 1e-6).
st <- Filter(function(c) c$id == "G6.cif.1", fromJSON("../../../docs/research/2026-11-16 R reference values/refs-glmm-surv-svy-causal.json", simplifyVector = FALSE)$cases)[[1]]$args[[1]]
tt <- unlist(st$time); ss <- unlist(st$status); gg <- unlist(st$group)
fs <- crr(tt, ss, cbind(groupB = as.numeric(gg == "B")), failcode = 1, cencode = 0, gtol = 1e-12)
# No censoring (every weight 1, no term for G): a small hand case.
nc <- crr(c(1, 2, 2, 3, 4, 5, 6, 6, 7, 8), c(1, 2, 1, 1, 2, 1, 2, 1, 1, 2), cbind(x = c(0, 1, 1, 0, 1, 0, 1, 1, 0, 0)), gtol = 1e-12)
# An untied case for lifelines (times 1..n, no ties).
u <- list(time = sample(1:80), status = sample(0:2, 80, TRUE, prob = c(0.25, 0.45, 0.3)))
cu <- cuminc(u$time, u$status, cencode = 0)
out <- list(made_by = paste(R.version.string, "cmprsk", as.character(packageVersion("cmprsk")), "(numbers only)"),
            cases = out, noCensoring = list(coef = fmt(nc$coef), se = sqrt(nc$var[1, 1])), storedTight = list(coef = fmt(fs$coef), se = sqrt(fs$var[1, 1]), loglik = fs$loglik),
            untied = list(data = u, curves = lapply(c("1 1", "1 2"), function(k) list(key = k, time = fmt(cu[[k]]$time), est = fmt(cu[[k]]$est), var = fmt(cu[[k]]$var)))))
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE), "cif-checks.json")
