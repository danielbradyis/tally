# R references for the fam-4 result families (job fam-4, 29 Nov 2026): Kaplan-Meier with the log-rank test, Bland-Altman,
# Cohen's kappa, weighted kappa and the four-parameter logistic curve, on the data sets of tests/fam-4-cases.json.
# It reads the cases as the datasheet holds them (text cells), leaves out a unit with a missing value whole (as the
# hand-over does), and writes tests/fam-4-refs.json, which tests/fam-4-*.test.mjs compare with the engine and with every
# number the Result page and the report show.
# Run:  TALLY_ROOT=/path/to/repo Rscript tally/tests/fam-4-refs.R     (TALLY_ROOT: the folder that holds tally/; default /workspace)
# Made with R 4.3.3, survival 3.5.8, survRM2 1.0.5, vcd 1.4.12, irr 0.85, drc 4.0.0, jsonlite 1.8.8 (the versions are written into the JSON).
# MIT License, Copyright (c) 2026 Daniel Brady.
suppressPackageStartupMessages({ library(survival); library(survRM2); library(vcd); library(irr); library(drc); library(jsonlite) })
root <- Sys.getenv("TALLY_ROOT", "/workspace")
cases <- fromJSON(file.path(root, "tally", "tests", "fam-4-cases.json"), simplifyVector = FALSE)
cells <- function(case, j) vapply(case$cols[[j]]$cells, function(x) trimws(as.character(x)), "")
num <- function(x) suppressWarnings(as.numeric(x))
nul <- function(x) if (length(x) == 0 || is.na(x)) NULL else x

# ---------------- Kaplan-Meier, log-rank, Cox hazard ratio ----------------
km_ref <- function(case) {
  g <- cells(case, 2); t <- cells(case, 3); e <- cells(case, 4)
  entered <- sum(!(g == "" & t == "" & e == "")); keep <- t != "" & e != ""
  g <- factor(g[keep], levels = unlist(case$order)); t <- num(t[keep]); e <- as.integer(e[keep] == "yes")
  k <- nlevels(g); level <- 1 - 0.05 / (k - 1)
  sf <- survfit(Surv(t, e) ~ g, conf.type = "log-log"); tab <- summary(sf)$table
  sd <- survdiff(Surv(t, e) ~ g); chisq <- unname(sd$chisq); df <- k - 1
  cx <- coxph(Surv(t, e) ~ g, ties = "efron"); X <- model.matrix(~ g)[, -1, drop = FALSE]
  # profile-likelihood interval of coefficient j (Venzon and Moolgavkar): the other coefficients refitted at each value
  prof <- function(j) {
    bj <- unname(coef(cx)[j]); crit <- qchisq(level, 1)
    ll <- function(b) if (ncol(X) == 1) coxph(Surv(t, e) ~ offset(b * X[, 1]), ties = "efron")$loglik[1] else { o <- b * X[, j]; Z <- X[, -j, drop = FALSE]; coxph(Surv(t, e) ~ Z + offset(o), ties = "efron")$loglik[2] }
    f <- function(b) 2 * (cx$loglik[2] - ll(b)) - crit
    exp(c(uniroot(f, c(bj - 12, bj), tol = 1e-13)$root, uniroot(f, c(bj, bj + 12), tol = 1e-13)$root))
  }
  ci <- t(sapply(seq_len(k - 1), prof))
  zph <- cox.zph(cx, transform = "rank", global = TRUE)$table; zr <- zph[nrow(zph), ]
  # restricted mean time: the largest horizon survRM2 allows (a group whose last time is an event may be read to the last time of all)
  last <- tapply(seq_along(t), g, function(i) { m <- max(t[i]); if (all(e[i][t[i] == m] == 1)) max(t) else m })
  tau <- min(last)
  if (k == 2) { r2 <- rmst2(t, e, as.integer(g) - 1); stopifnot(isTRUE(all.equal(r2$tau, tau))) }
  # each group's own estimate and SE at the one horizon (survRM2's rmst1, the function rmst2 calls for each arm)
  rm <- lapply(levels(g), function(l) { r <- survRM2:::rmst1(t[g == l], e[g == l], tau = tau)$rmst; unname(c(r[1], r[2])) })
  z <- qnorm(1 - (1 - level) / 2)
  rmst <- lapply(2:k, function(i) { d <- rm[[i]][1] - rm[[1]][1]; se <- sqrt(rm[[i]][2]^2 + rm[[1]][2]^2); list(estimate = d, ci = d + c(-1, 1) * z * se, p = 2 * pnorm(-abs(d / se))) })
  curve <- lapply(seq_len(k), function(i) { s <- summary(sf[i]); a <- sf[i]
    list(time = s$time, survival = s$surv, lower = s$lower, upper = s$upper, atRisk = s$n.risk, censoredAt = a$time[a$n.censor > 0]) })
  list(name = case$name, entered = entered, left = entered - sum(keep), groups = levels(g), n = unname(tab[, "records"]), events = unname(tab[, "events"]),
    median = lapply(unname(tab[, "median"]), nul), medianLower = lapply(unname(tab[, "0.95LCL"]), nul), medianUpper = lapply(unname(tab[, "0.95UCL"]), nul),
    chisq = chisq, df = df, p = pchisq(chisq, df, lower.tail = FALSE), observed = unname(sd$obs), expected = unname(sd$exp),
    hr = unname(exp(coef(cx))), hrLower = ci[, 1], hrUpper = ci[, 2], level = level,
    ph = list(chisq = unname(zr["chisq"]), df = unname(zr["df"]), p = unname(zr["p"])), horizon = tau, rmst = rmst, curve = curve)
}

# ---------------- Bland-Altman ----------------
ba_ref <- function(case) {
  a <- cells(case, 2); b <- cells(case, 3); miss <- function(v) v == "" | v %in% c("NA", "N/A", "#N/A", "NaN", "-", ".")
  entered <- sum(!(a == "" & b == "")); keep <- !miss(a) & !miss(b); a <- num(a[keep]); b <- num(b[keep])
  one <- function(a, b) { d <- b - a; n <- length(d); md <- mean(d); s <- sd(d); k <- qnorm(0.975); w <- s / sqrt(n); nc <- k * sqrt(n); tt <- t.test(d)
    list(n = n, bias = md, biasCi = as.numeric(tt$conf.int), sd = s, t = unname(tt$statistic), df = unname(tt$parameter), p = tt$p.value, lower = md - k * s, upper = md + k * s,
      # exact interval of each limit (noncentral t)
      lowerCi = md - w * qt(c(0.975, 0.025), n - 1, ncp = nc), upperCi = md + w * qt(c(0.025, 0.975), n - 1, ncp = nc)) }
  r <- one(a, b); d <- b - a; m <- (a + b) / 2; fit <- lm(d ~ m); cf <- summary(fit)$coefficients
  r$means <- c(mean(a), mean(b)); r$sds <- c(sd(a), sd(b))
  r$slope <- list(estimate = unname(cf[2, 1]), ci = as.numeric(confint(fit)[2, ]), p = unname(cf[2, 4]))
  r$shapiro <- if (length(d) >= 12) { sw <- shapiro.test(d); list(w = unname(sw$statistic), p = sw$p.value) } else NULL   # the engine judges the shape from 12 pairs
  if (all(a > 0) && all(b > 0)) { l <- one(log(a), log(b)); r$log <- list(ratio = exp(l$bias), ratioCi = exp(l$biasCi), lower = exp(l$lower), upper = exp(l$upper)) }
  c(list(name = case$name, entered = entered, left = entered - sum(keep)), r)
}

# ---------------- kappa and weighted kappa ----------------
# kappa, its standard error at the estimate and under no agreement beyond chance (Fleiss, Cohen and Everitt 1969), from the table and the agreement weights
fce <- function(tab, w) {
  p <- tab / sum(tab); pr <- rowSums(p); pc <- colSums(p); po <- sum(w * p); pe <- sum(w * outer(pr, pc)); n <- sum(tab); kap <- (po - pe) / (1 - pe)
  wr <- as.vector(w %*% pc); wc <- as.vector(t(w) %*% pr); W <- outer(wr, wc, "+")
  se <- sqrt((sum(p * (w - W * (1 - kap))^2) - (kap - pe * (1 - kap))^2) / (n * (1 - pe)^2))
  se0 <- sqrt((sum(outer(pr, pc) * (w - W)^2) - pe^2) / (n * (1 - pe)^2))
  list(kappa = kap, se = se, ci = kap + c(-1, 1) * qnorm(0.975) * se, z = kap / se0, p = 2 * pnorm(-abs(kap / se0)), observed = po, expected = pe)
}
kappa_ref <- function(case, weighted) {
  a <- cells(case, 2); b <- cells(case, 3); entered <- sum(!(a == "" & b == "")); keep <- a != "" & b != ""; a <- a[keep]; b <- b[keep]
  ord <- case$roles[[2]]$order
  lev <- if (!weighted) sort(unique(c(a, b)), method = "radix") else if (!is.null(ord)) unlist(ord) else as.character(seq(min(num(c(a, b))), max(num(c(a, b)))))
  tab <- table(factor(a, lev), factor(b, lev)); k <- length(lev); sc <- seq_len(k); span <- k - 1
  wt <- function(kind) if (kind == "none") diag(k) else if (kind == "linear") 1 - abs(outer(sc, sc, "-")) / span else 1 - (outer(sc, sc, "-") / span)^2
  main <- fce(unclass(tab), wt(if (weighted) "linear" else "none"))
  out <- list(name = case$name, entered = entered, left = entered - sum(keep), n = sum(tab), levels = lev, counts = lapply(seq_len(k), function(i) as.integer(tab[i, ])), same = sum(diag(tab)))
  if (any(rowSums(tab) == sum(tab)) || any(colSums(tab) == sum(tab))) return(c(out, list(kappa = 0, observed = main$observed, expected = main$expected, computable = FALSE)))
  # the same numbers from the packages: vcd::Kappa (kappa and its standard error) and, where every category was used, irr::kappa2 (kappa, z and P)
  V <- Kappa(tab, weights = "Equal-Spacing"); v <- if (weighted) V$Weighted else V$Unweighted
  stopifnot(isTRUE(all.equal(unname(v[["value"]]), main$kappa)), isTRUE(all.equal(unname(v[["ASE"]]), main$se)))
  if (all(rowSums(tab) + colSums(tab) > 0)) { I <- kappa2(data.frame(as.integer(factor(a, lev)), as.integer(factor(b, lev))), weight = if (weighted) "equal" else "unweighted")   # the place of each category in the scale: irr orders text by the alphabet
    stopifnot(isTRUE(all.equal(I$value, main$kappa)), isTRUE(all.equal(I$statistic, main$z)), isTRUE(all.equal(I$p.value, main$p))) }
  out <- c(out, main, list(computable = TRUE))
  if (weighted) { q <- fce(unclass(tab), wt("quadratic")); VQ <- Kappa(tab, weights = "Fleiss-Cohen")$Weighted
    stopifnot(isTRUE(all.equal(unname(VQ[["value"]]), q$kappa)), isTRUE(all.equal(unname(VQ[["ASE"]]), q$se)))
    out$quadratic <- list(kappa = q$kappa, ci = q$ci, p = q$p) }
  out
}

# ---------------- four-parameter logistic curve (drc LL.4) ----------------
fp_ref <- function(case) {
  x <- cells(case, 2); y <- cells(case, 3); entered <- sum(!(x == "" & y == "")); keep <- x != "" & y != ""; x <- num(x[keep]); y <- num(y[keep])
  # drc's fit stops at its optimiser's default tolerance (within a fiftieth of a standard error here), so it is the start and a cross-check; the reference is the
  # least-squares fit of the same curve by R's nls (Gauss-Newton, central differences) run on to convergence from drc's estimates
  ll4 <- function(x, b, c, d, e) c + (d - c) / (1 + exp(ifelse(x == 0, if (b < 0) Inf else -Inf, b * (log(pmax(x, 1e-300)) - log(e)))))
  refine <- function(start, three) { ctl <- nls.control(tol = 1e-7, maxiter = 500, nDcentral = TRUE)
    if (three) nls(y ~ ll4(x, b, 0, d, e), start = start, control = ctl) else nls(y ~ ll4(x, b, c, d, e), start = start, control = ctl) }
  d4 <- drm(y ~ x, fct = LL.4()); f4 <- refine(as.list(setNames(unname(coef(d4)), c("b", "c", "d", "e"))), FALSE)
  cf <- unname(coef(f4)); se <- unname(summary(f4)$coefficients[, "Std. Error"]); df <- df.residual(f4); rss <- sum(residuals(f4)^2)
  stopifnot(all(abs(cf - unname(coef(d4))) <= 0.02 * se), rss <= sum(residuals(d4)^2) * (1 + 1e-12))
  # the residual sum of squares with the EC50 held at e0 (the plateaus are a linear fit once the slope is given; the slope by a one-way search)
  shape <- function(b, e0) ifelse(x == 0, if (b < 0) 0 else 1, 1 / (1 + exp(b * (log(pmax(x, 1e-300)) - log(e0)))))
  rss_at <- function(e0, bhat, three) { g <- function(b) { u <- shape(b, e0); sum(residuals(if (three) lm(y ~ 0 + u) else lm(y ~ u))^2) }
    lo <- if (bhat < 0) bhat * 30 else bhat / 30; hi <- if (bhat < 0) bhat / 30 else bhat * 30
    grid <- exp(seq(log(abs(lo)), log(abs(hi)), length.out = 400)) * sign(bhat); v <- sapply(grid, g); i <- which.min(v)
    optimize(g, range(grid[max(1, i - 1)], grid[min(length(grid), i + 1)]), tol = 1e-13)$objective }
  # profile-likelihood (F) interval of the EC50
  prof <- function(ehat, bhat, rss, df, three) { crit <- rss * (1 + qf(0.95, 1, df) / df); f <- function(le) rss_at(exp(le), bhat, three) - crit
    end <- function(dir) { step <- 0.05; at <- log(ehat); while (f(at + dir * step) < 0 && step < 40) step <- step * 1.5
      if (f(at + dir * step) < 0) return(NA); exp(uniroot(f, sort(c(at, at + dir * step)), tol = 1e-13)$root) }
    c(end(-1), end(1)) }
  ci <- prof(cf[4], cf[1], rss, df, FALSE)
  cat_fit <- lm(y ~ factor(x)); rssA <- sum(residuals(cat_fit)^2); dfA <- df.residual(cat_fit)
  lof <- if (dfA > 0 && df - dfA > 0 && rssA > 0) { Fv <- ((rss - rssA) / (df - dfA)) / (rssA / dfA); list(f = Fv, df = c(df - dfA, dfA), p = pf(Fv, df - dfA, dfA, lower.tail = FALSE)) } else NULL
  d3 <- drm(y ~ x, fct = LL.3()); f3 <- refine(as.list(setNames(unname(coef(d3)), c("b", "d", "e"))), TRUE); c3 <- unname(coef(f3)); ci3 <- prof(c3[3], c3[1], sum(residuals(f3)^2), df.residual(f3), TRUE)
  stopifnot(all(abs(c3 - unname(coef(d3))) <= 0.02 * unname(summary(f3)$coefficients[, "Std. Error"])))
  doses <- sort(unique(x))
  list(name = case$name, entered = entered, left = entered - sum(keep), n = length(y), drc = unname(coef(d4)), b = cf[1], c = cf[2], d = cf[3], ec50 = cf[4], se = list(b = se[1], c = se[2], d = se[3], e = se[4]),
    ec50Ci = ci, sigma = sqrt(rss / df), df = df, rss = rss, lackOfFit = lof, ll3 = list(ec50 = c3[3], ec50Ci = ci3),
    doses = lapply(doses, function(d) list(dose = d, n = sum(x == d), mean = mean(y[x == d]), sd = if (sum(x == d) > 1) sd(y[x == d]) else NULL)))
}

out <- list(made = list(r = R.version.string, packages = sapply(c("survival", "survRM2", "vcd", "irr", "drc", "jsonlite"), function(p) as.character(packageVersion(p)))),
  kaplanmeier = lapply(cases$kaplanmeier, km_ref), blandaltman = lapply(cases$blandaltman, ba_ref),
  kappa = lapply(cases$kappa, kappa_ref, weighted = FALSE), wkappa = lapply(cases$wkappa, kappa_ref, weighted = TRUE), fourpl = lapply(cases$fourpl, fp_ref))
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null", pretty = 1), file.path(root, "tally", "tests", "fam-4-refs.json"))
cat("wrote fam-4-refs.json\n")
