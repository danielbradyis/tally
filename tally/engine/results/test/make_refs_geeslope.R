# Reference numbers for results/geeslope.mjs from R: gee::gee (fit, alpha, dispersion), geesmv::GEE.var.md
# (Mancl-DeRouen covariance), geepack::geeglm (coefficients and robust SE), and a base-R Mancl-DeRouen
# computation written from the paper as a second check on geesmv. Invented data, fixed seed, stored with
# the numbers in refs-geeslope.json. Numbers only: no code is taken from gee, geepack or geesmv (GPL).
# Run from tally/engine/results/test:  Rscript make_refs_geeslope.R
# geesmv is archived on CRAN: install.packages(<Archive/geesmv/geesmv_1.3.tar.gz>, repos = NULL, type = "source").
suppressPackageStartupMessages({ library(geepack); library(gee); library(geesmv); library(jsonlite) })
set.seed(20261119)

one <- function(id, d, family, gfam, levels) {
  d <- d[order(d$subject, d$time), ]           # gee, geeglm and geesmv need rows of a subject together
  d$group <- factor(d$group, levels = levels)
  fo <- y ~ group * time
  invisible(capture.output(gg <- gee(fo, id = subject, data = d, family = gfam, corstr = "exchangeable", maxiter = 100, tol = 1e-12)))
  invisible(capture.output(md <- GEE.var.md(fo, id = "subject", family = gfam, data = d, corstr = "exchangeable")))
  gp <- geeglm(fo, id = subject, data = d, family = gfam, corstr = "exchangeable", std.err = "san.se",
               control = geese.control(epsilon = 1e-12, maxit = 100))
  sp <- summary(gp)
  # Mancl and DeRouen 2001 by hand on gee::gee's fit: residuals times (I - H_ii)^-1.
  X <- model.matrix(~ group * time, d); p <- ncol(X); mu <- as.vector(gg$fitted.values); a <- gg$working.correlation[1, 2]
  vf <- if (family == "binomial") mu * (1 - mu) else mu   # canonical links: dmu/deta equals the variance function
  ids <- split(seq_len(nrow(d)), d$subject); Hs <- matrix(0, p, p)
  parts <- lapply(ids, function(r) { n <- length(r); R <- matrix(a, n, n); diag(R) <- 1
    A <- diag(sqrt(vf[r]), n); D <- diag(vf[r], n) %*% X[r, , drop = FALSE]; Vi <- solve(gg$scale * A %*% R %*% A)
    list(D = D, Vi = Vi, e = d$y[r] - mu[r]) })
  for (q in parts) Hs <- Hs + t(q$D) %*% q$Vi %*% q$D
  Hi <- solve(Hs); M <- matrix(0, p, p)
  for (q in parts) { H <- q$D %*% Hi %*% t(q$D) %*% q$Vi; e <- solve(diag(nrow(H)) - H, q$e); u <- t(q$D) %*% q$Vi %*% e; M <- M + u %*% t(u) }
  mdb <- Hi %*% M %*% Hi
  # geesmv returns only the variances (diag); the full covariance (slopes, joint test) is the base-R one, checked here.
  stopifnot(max(abs(diag(mdb) - md$cov.beta) / md$cov.beta) < 1e-6)
  G <- length(ids); df <- G - p; b <- coef(gg); V <- mdb; se <- sqrt(md$cov.beta); tq <- qt(0.975, df)
  k <- length(levels); it <- which(grepl(":time$", names(b))); tt <- which(names(b) == "time")
  # Rate (odds) ratio per unit time in each group: control = time; group j = time + group_j:time.
  slope <- lapply(seq_len(k), function(j) { L <- rep(0, p); L[tt] <- 1; if (j > 1) L[it[j - 1]] <- 1
    est <- sum(L * b); s <- sqrt(drop(t(L) %*% V %*% L)); list(logEstimate = est, se = s, lower = est - tq * s, upper = est + tq * s, p = 2 * pt(-abs(est / s), df)) })
  W <- NULL
  if (k > 2) { Lr <- matrix(0, k - 1, p); for (j in seq_len(k - 1)) Lr[j, it[j]] <- 1
    w <- drop(t(Lr %*% b) %*% solve(Lr %*% V %*% t(Lr)) %*% (Lr %*% b)); q <- k - 1
    W <- list(F = w / q, df1 = q, df2 = df, p = pf(w / q, q, df, lower.tail = FALSE)) }
  list(id = id, family = family, levels = levels, names = names(b),
       data = list(group = as.character(d$group), subject = d$subject, time = d$time, y = d$y),
       gee = list(coefficients = unname(b), alpha = a, dispersion = gg$scale),
       geesmv = list(se = unname(se), df = df,
                     interaction = list(se = unname(se[it]), lower = unname(b[it] - tq * se[it]), upper = unname(b[it] + tq * se[it]),
                                        p = unname(2 * pt(-abs(b[it] / se[it]), df))),
                     slopes = slope, wald = W),   # slopes and wald use the base-R covariance
       mdBaseR = list(se = unname(sqrt(diag(mdb))), cov = unname(mdb)),
       geepack = list(coefficients = unname(coef(gp)), robustSE = unname(sp$coefficients[, "Std.err"]),
                      alpha = unname(sp$corr$Estimate), dispersion = unname(sp$dispersion$Estimate)))
}

# Subjects measured at times 0..T-1, some readings missing; subject effect on the linear predictor.
panel <- function(per, levels, T, sdU, keep) {
  s <- length(levels) * per; g <- rep(levels, each = per); u <- rnorm(s, 0, sdU)
  d <- expand.grid(time = 0:(T - 1), subject = seq_len(s)); d$group <- g[d$subject]; d$u <- u[d$subject]
  d[runif(nrow(d)) <= keep, ]
}
# Case 1: yes/no, two groups, 10 subjects each, 6 times; the treated group's odds rise faster.
b1 <- panel(10, c("control", "treated"), 6, 0.5, 0.9)
b1$y <- rbinom(nrow(b1), 1, plogis(-1 + 0.1 * b1$time + 0.25 * b1$time * (b1$group == "treated") + b1$u))
# Case 2: counts, two groups, 8 subjects each, 5 times, overdispersed by the subject effect.
c2 <- panel(8, c("control", "treated"), 5, 0.4, 0.85)
c2$y <- rpois(nrow(c2), exp(1 + 0.05 * c2$time - 0.15 * c2$time * (c2$group == "treated") + c2$u))
# Case 3: yes/no, three groups, 7 subjects each, 5 times (Holm, joint Wald).
b3 <- panel(7, c("control", "low", "high"), 5, 0.6, 0.95)
b3$y <- rbinom(nrow(b3), 1, plogis(-0.5 + 0.05 * b3$time + ifelse(b3$group == "high", 0.4, ifelse(b3$group == "low", 0.15, 0)) * b3$time + b3$u))
# Case 4: counts, two groups, 4 subjects each (G - p = 4: the few-subjects warning), 6 times.
c4 <- panel(4, c("control", "treated"), 6, 0.3, 1)
c4$y <- rpois(nrow(c4), exp(0.8 + 0.1 * c4$time + 0.1 * c4$time * (c4$group == "treated") + c4$u))

out <- list(made = "2026-11-19", r = R.version.string,
            versions = list(gee = as.character(packageVersion("gee")), geepack = as.character(packageVersion("geepack")),
                            geesmv = as.character(packageVersion("geesmv"))),
            cases = list(one("binary_two_groups", b1, "binomial", binomial, c("control", "treated")),
                         one("count_two_groups", c2, "poisson", poisson, c("control", "treated")),
                         one("binary_three_groups", b3, "binomial", binomial, c("control", "low", "high")),
                         one("count_few_subjects", c4, "poisson", poisson, c("control", "treated"))))
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE), "refs-geeslope.json")
