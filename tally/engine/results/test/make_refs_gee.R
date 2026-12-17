# Reference numbers for results/gee.mjs (clustered) from R geepack::geeglm and gee::gee.
# Invented data, made here with a fixed seed and stored with the numbers in refs-gee.json.
# Run from tally/engine/results/test:  Rscript make_refs_gee.R
# Versions are written into the JSON. Numbers only: no code is taken from geepack or gee (GPL).
suppressPackageStartupMessages({ library(geepack); library(gee); library(jsonlite) })
set.seed(20261119)
one <- function(id, d, family, gfam) {
  d <- d[order(d$holder), ]                    # geeglm needs rows of a holder together
  d$group <- factor(d$group, levels = c("control", "treated"))
  gp <- geeglm(y ~ group, id = holder, data = d, family = gfam, corstr = "exchangeable", std.err = "san.se")
  sp <- summary(gp)
  invisible(capture.output(gg <- gee(y ~ group, id = holder, data = d, family = gfam, corstr = "exchangeable", maxiter = 100, tol = 1e-12)))
  # Mancl and DeRouen 2001 by hand in base R, on gee::gee's fit: residuals times (I - H_ii)^-1.
  X <- model.matrix(~ group, d); mu <- as.vector(gg$fitted.values); a <- gg$working.correlation[1, 2]
  vf <- if (family == "binomial") mu * (1 - mu) else if (family == "poisson") mu else rep(1, length(mu))   # variance function; dmu/deta equals it for these canonical links
  ids <- split(seq_len(nrow(d)), d$holder); Hs <- matrix(0, 2, 2)
  parts <- lapply(ids, function(r) { n <- length(r); R <- matrix(a, n, n); diag(R) <- 1
    A <- diag(sqrt(vf[r]), n); D <- diag(vf[r], n) %*% X[r, , drop = FALSE]; Vi <- solve(gg$scale * A %*% R %*% A)
    list(D = D, Vi = Vi, e = d$y[r] - mu[r]) })
  for (q in parts) Hs <- Hs + t(q$D) %*% q$Vi %*% q$D
  Hi <- solve(Hs); M <- matrix(0, 2, 2)
  for (q in parts) { H <- q$D %*% Hi %*% t(q$D) %*% q$Vi; e <- solve(diag(nrow(H)) - H, q$e); u <- t(q$D) %*% q$Vi %*% e; M <- M + u %*% t(u) }
  md <- Hi %*% M %*% Hi; G <- length(ids); dfm <- G - 2; se <- sqrt(diag(md))
  list(id = id, family = family,
       mdBaseR = list(se = unname(se), df = dfm, lower = unname(coef(gg) - qt(0.975, dfm) * se), upper = unname(coef(gg) + qt(0.975, dfm) * se),
                      p = unname(2 * pt(-abs(coef(gg) / se), dfm))),
       data = list(group = as.character(d$group), holder = d$holder, y = d$y),
       geepack = list(coefficients = unname(coef(gp)), robustSE = unname(sp$coefficients[, "Std.err"]),
                      alpha = unname(sp$corr$Estimate), dispersion = unname(sp$dispersion$Estimate)),
       gee = list(coefficients = unname(coef(gg)), robustSE = unname(sqrt(diag(gg$robust.variance))),
                  naiveSE = unname(sqrt(diag(gg$naive.variance))), alpha = gg$working.correlation[1, 2], dispersion = gg$scale))
}
# Case 1: flies in vials, dead (1) or alive (0); 8 vials per group, 6 to 14 flies, vial effect on the logit.
v <- 16; n <- sample(6:14, v, TRUE); g <- rep(c("control", "treated"), each = v / 2); u <- rnorm(v, 0, 0.6)
b <- data.frame(holder = rep(seq_len(v), n), group = rep(g, n))
b$y <- rbinom(nrow(b), 1, plogis(-0.8 + 0.9 * (b$group == "treated") + u[b$holder]))
# Case 2: mice in cages, count of events; 6 cages per group, 3 to 6 mice, cage effect on the log rate.
k <- 12; m <- sample(3:6, k, TRUE); h <- rep(c("control", "treated"), each = k / 2); w <- rnorm(k, 0, 0.4)
p <- data.frame(holder = rep(seq_len(k), m), group = rep(h, m))
p$y <- rpois(nrow(p), exp(1.2 - 0.5 * (p$group == "treated") + w[p$holder]))
# Case 3: a measured value per animal in shared cages; 7 cages per group, 2 to 7 animals, cage effect.
q <- 14; s <- sample(2:7, q, TRUE); gq <- rep(c("control", "treated"), each = q / 2); z <- rnorm(q, 0, 0.8)
r <- data.frame(holder = rep(seq_len(q), s), group = rep(gq, s))
r$y <- round(10 + 1.1 * (r$group == "treated") + z[r$holder] + rnorm(nrow(r)), 3)
out <- list(made = list(R = R.version.string, geepack = as.character(packageVersion("geepack")), gee = as.character(packageVersion("gee")), jsonlite = as.character(packageVersion("jsonlite"))),
            cases = list(one("vials.binary", b, "binomial", binomial()), one("cages.poisson", p, "poisson", poisson()), one("cages.gaussian", r, "gaussian", gaussian())))
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, pretty = FALSE), "refs-gee.json")
