# R references for survival part Cox-4 (NOTES-COX-2.md, "Part Cox-4"), read by cox4-r.test.mjs.
# Run from tally/engine/survival:  Rscript test/cox4-r.R
# R 4.3.3, survival 3.5.8, jsonlite (Ubuntu archive r-base-core, r-cran-survival, r-cran-jsonlite).
# Only R's output numbers are stored; no R code is copied. Data are simulated here from fixed seeds
# and stored. The Tarone-Ware loop and the percentile rule are written here from their published
# formulas (Tarone and Ware 1977; Davison and Hinkley 1997, eq. 5.8), independently of Tally's code.
suppressMessages({ library(survival); library(jsonlite) })
ctl <- coxph.control(eps = 1e-12, toler.chol = 1e-13, iter.max = 100)
out <- list(versions = list(R = R.version.string, survival = as.character(packageVersion("survival"))))

# ---- tw: stratified log-rank and Tarone-Ware, 3 groups, 3 strata, tied times
set.seed(41119)
n <- 180
tw <- data.frame(g = sample(c("p", "q", "r"), n, replace = TRUE), st = sample(c("s1", "s2", "s3"), n, replace = TRUE))
rate <- c(p = 1, q = 1.4, r = 0.8)[tw$g] * c(s1 = 1, s2 = 2, s3 = 0.6)[tw$st]
tw$time <- pmax(1, round(rexp(n, rate) * 10))
tw$event <- rbinom(n, 1, 0.75)
out$tw <- list(data = tw)
# Stratified weighted log-rank: inside each stratum, at each death time, weight w = sqrt(n at risk in
# that stratum) for Tarone-Ware, 1 for the log-rank; score sum w (d_k - d n_k / n), variance sum
# w^2 d (n - d) / (n - 1) (diag(p) - p p'), p = n_k / n; groups in order of first appearance.
wlr <- function(d, tarone) {
  lev <- unique(d$g); K <- length(lev); U <- numeric(K); V <- matrix(0, K, K)
  for (s in unique(d$st)) {
    ins <- d$st == s
    for (t in sort(unique(d$time[ins & d$event == 1]))) {
      risk <- ins & d$time >= t
      nk <- sapply(lev, function(l) sum(risk & d$g == l))
      dk <- sapply(lev, function(l) sum(ins & d$time == t & d$event == 1 & d$g == l))
      N <- sum(nk); D <- sum(dk); w <- if (tarone) sqrt(N) else 1
      U <- U + w * (dk - D * nk / N)
      if (N > 1) V <- V + w^2 * D * (N - D) / (N - 1) * (diag(nk / N, K) - outer(nk / N, nk / N))
    }
  }
  u <- U[-K]; Vr <- V[-K, -K, drop = FALSE]; chisq <- drop(t(u) %*% solve(Vr, u))
  list(chisq = chisq, df = K - 1, p = pchisq(chisq, K - 1, lower.tail = FALSE), U = U, V = V)
}
two <- subset(tw, g != "r")
sd3 <- survdiff(Surv(time, event) ~ g + strata(st), tw)
sd2 <- survdiff(Surv(time, event) ~ g + strata(st), two)
out$tw$loop <- list(lr3 = wlr(tw, FALSE), tw3 = wlr(tw, TRUE), lr2 = wlr(two, FALSE), tw2 = wlr(two, TRUE))
# the loop reproduces survdiff's stratified log-rank: the check that it is a valid reference
out$tw$survdiff <- list(lr3 = sd3$chisq, lr2 = sd2$chisq)
stopifnot(abs(out$tw$loop$lr3$chisq - sd3$chisq) < 1e-9, abs(out$tw$loop$lr2$chisq - sd2$chisq) < 1e-9)
# unstratified Tarone-Ware from the same loop (one stratum), already checked against lifelines in Cox-3
tw1 <- tw; tw1$st <- "all"; out$tw$loop$tw3all <- wlr(tw1, TRUE)

# ---- cp: counting-process data, several rows per subject, robust variance by subject (id)
set.seed(41120)
ns <- 70
rows <- list()
for (i in seq_len(ns)) {
  z <- rbinom(1, 1, 0.5); w <- sample(1:3, 1); end <- max(1, round(rexp(1, 0.08 * exp(0.6 * z)))); ev <- rbinom(1, 1, 0.8)
  k <- sample(1:4, 1); cuts <- sort(unique(c(0, sample(seq_len(max(1, end - 1)), min(k - 1, max(0, end - 1))), end)))
  for (j in seq_len(length(cuts) - 1))
    rows[[length(rows) + 1]] <- data.frame(id = i, start = cuts[j], stop = cuts[j + 1], event = if (j == length(cuts) - 1) ev else 0,
                                           z = z, x = round(rnorm(1, 0.3 * z, 1), 2), w = w)
}
cp <- do.call(rbind, rows)
out$cp <- list(data = cp)
cpFit <- function(ties, weighted, how) {
  f <- if (how == "cluster") Surv(start, stop, event) ~ x + z + cluster(id) else Surv(start, stop, event) ~ x + z
  a <- list(f, data = cp, ties = ties, control = ctl)
  if (how == "id") a$id <- cp$id
  if (how != "cluster") a$robust <- TRUE
  if (weighted) a$weights <- cp$w
  m <- do.call(coxph, a)
  list(coef = unname(coef(m)), se = unname(sqrt(diag(m$var))), var = unname(m$var), naive = unname(sqrt(diag(m$naive.var))),
       rscore = unname(m$rscore), wald = unname(m$wald.test))
}
for (ties in c("efron", "breslow")) for (weighted in c(FALSE, TRUE)) {
  key <- paste(ties, if (weighted) "w" else "u", sep = "_")
  a <- cpFit(ties, weighted, "cluster"); b <- cpFit(ties, weighted, "id")
  stopifnot(max(abs(a$var - b$var)) < 1e-12)   # coxph(id =, robust = TRUE) equals cluster(id)
  out$cp$fits[[key]] <- a
}
# coxph(robust = TRUE) on (start, stop] rows with neither cluster nor id is refused by R
out$cp$rowsRefused <- inherits(try(coxph(Surv(start, stop, event) ~ x + z, cp, robust = TRUE), silent = TRUE), "try-error")

# ---- mr: ratio of medians, stratified bootstrap (resample within each group), percentile limits
perc <- function(t, a) {
  t <- sort(t); B <- length(t); rk <- (B + 1) * a; k <- floor(rk)
  if (k < 1) return(t[1]); if (k >= B) return(t[B]); if (k == rk) return(t[k])
  if (t[k] == t[k + 1]) return(t[k])
  t[k] + (qnorm(a) - qnorm(k / (B + 1))) / (qnorm((k + 1) / (B + 1)) - qnorm(k / (B + 1))) * (t[k + 1] - t[k])
}
med <- function(d) unname(summary(survfit(Surv(time, event) ~ 1, d))$table["median"])
mrSet <- function(seed, n1, n2, cens, B) {
  set.seed(seed)
  d <- data.frame(group = rep(c("A", "B"), c(n1, n2)))
  d$time <- round(rexp(n1 + n2, ifelse(d$group == "A", 0.1, 0.16)) * 10, 1) + 0.1
  cr <- round(rexp(n1 + n2, cens) * 10, 1) + 0.1
  d$event <- as.integer(d$time <= cr); d$time <- pmin(d$time, cr)
  ia <- which(d$group == "A"); ib <- which(d$group == "B")
  idx <- lapply(seq_len(B), function(b) c(ia[sample.int(n1, n1, TRUE)], ib[sample.int(n2, n2, TRUE)]))
  m <- t(sapply(idx, function(ix) { s <- d[ix, ]; c(med(s[s$group == "A", ]), med(s[s$group == "B", ])) }))
  # median not reached counts as beyond follow-up (Inf); Inf / Inf has no value
  r <- ifelse(is.na(m[, 1]) & is.na(m[, 2]), NaN, ifelse(is.na(m[, 1]), Inf, ifelse(is.na(m[, 2]), 0, m[, 1] / m[, 2])))
  ok <- !any(is.nan(r))
  list(data = d, resamples = lapply(idx, function(ix) ix - 1L), medA = m[, 1], medB = m[, 2],
       ratio = med(d[ia, ]) / med(d[ib, ]), nUndefined = sum(is.nan(r)), nInfinite = sum(is.infinite(r)), nZero = sum(r == 0, na.rm = TRUE),
       lower = if (ok) perc(r, 0.025) else NULL, upper = if (ok) perc(r, 0.975) else NULL,
       lower90 = if (ok) perc(r, 0.05) else NULL, upper90 = if (ok) perc(r, 0.95) else NULL)
}
out$mr <- list(light = mrSet(41121, 40, 45, 0.02, 1000), open = mrSet(41124, 18, 20, 0.07, 1000), heavy = mrSet(41122, 18, 20, 0.12, 1000))

cat(toJSON(out, digits = NA, auto_unbox = TRUE, matrix = "rowmajor", na = "null"), file = "test/cox4-r.json")
