# Reference numbers for results/gee.mjs (clustered) with variance 'FG' and 'KCMD'. Data: the three cases of
# refs-gee.json (two groups) and one invented three-group case made here (seed 20261124).
# Run from tally/engine/results/test:  R_LIBS=<lib> Rscript make_refs_gee_fg.R   (writes refs-gee-fg.json)
# Sources: gee::gee (fit, exchangeable, tol 1e-12); saws::saws(geeUOmega(fit), method "d5", bound b): the Fay-Graubard
# (2001) covariance and its df per coefficient; base R written from the papers on gee's fit: FG covariance,
# Mancl-DeRouen (I - S)^-1 and Kauermann-Carroll (I - S)^-1/2 on whitened residuals (S symmetric), KCMD = (KC + MD)/2,
# t on G - p. gee and saws are GPL: numbers only, no code is taken from them.
suppressPackageStartupMessages({ library(gee); library(saws); library(jsonlite) })
src <- fromJSON("refs-gee.json", simplifyVector = FALSE)
fams <- list(binomial = binomial(), poisson = poisson(), gaussian = gaussian())
one <- function(id, d, family, levels) {
  d <- d[order(d$holder), ]; d$group <- factor(d$group, levels = levels)
  invisible(capture.output(g <- gee(y ~ group, id = holder, data = d, family = fams[[family]], corstr = "exchangeable", maxiter = 100, tol = 1e-12)))
  X <- model.matrix(~ group, d); p <- ncol(X); mu <- as.vector(g$fitted.values); a <- g$working.correlation[1, 2]; b0 <- unname(coef(g))
  vf <- if (family == "binomial") mu * (1 - mu) else if (family == "poisson") mu else rep(1, length(mu))   # = dmu/deta (canonical links)
  ids <- split(seq_len(nrow(d)), d$holder); G <- length(ids)
  parts <- lapply(ids, function(r) { n <- length(r); R <- matrix(a, n, n); diag(R) <- 1
    A <- diag(sqrt(vf[r]), n); D <- diag(vf[r], n) %*% X[r, , drop = FALSE]; L <- t(chol(g$scale * A %*% R %*% A))
    list(Xw = forwardsolve(L, D), rw = forwardsolve(L, d$y[r] - mu[r])) })
  H <- Reduce(`+`, lapply(parts, function(q) crossprod(q$Xw))); Vm <- solve(H)
  meat <- function(f) Reduce(`+`, lapply(parts, function(q) { u <- f(q); u %*% t(u) }))
  adj <- function(q, pw) { S <- q$Xw %*% Vm %*% t(q$Xw); e <- eigen(diag(nrow(S)) - S, symmetric = TRUE)
    t(q$Xw) %*% (e$vectors %*% (e$values^pw * (t(e$vectors) %*% q$rw))) }
  md <- Vm %*% meat(function(q) adj(q, -1)) %*% Vm; kc <- Vm %*% meat(function(q) adj(q, -0.5)) %*% Vm; kcmd <- (kc + md) / 2
  inf <- function(cov, df) { se <- sqrt(diag(cov)); tq <- qt(0.975, df)
    list(se = se, df = df, lower = b0 - tq * se, upper = b0 + tq * se, p = 2 * pt(-abs(b0 / se), df)) }
  fg <- lapply(c(0.75, 0.1), function(bd) {
    Om <- lapply(parts, function(q) crossprod(q$Xw))
    M <- Reduce(`+`, Map(function(q, O) { h <- 1 / sqrt(1 - pmin(bd, diag(O %*% Vm))); u <- h * (t(q$Xw) %*% q$rw); u %*% t(u) }, parts, Om))
    covR <- Vm %*% M %*% Vm; sw <- saws(geeUOmega(g), method = "d5", bound = bd)
    c(list(fgBound = bd, covBaseR = unname(covR), sawsCov = unname(sw$V)), inf(sw$V, as.vector(sw$df)))
  })
  list(id = id, family = family, levels = levels, G = G, coefficients = b0, alpha = a,
       data = list(group = as.character(d$group), holder = d$holder, y = d$y),
       covMD = unname(md), covKC = unname(kc), kcmd = c(list(cov = unname(kcmd)), inf(kcmd, G - p)), fg = fg)
}
cases <- lapply(src$cases, function(c) one(c$id, data.frame(group = unlist(c$data$group), holder = unlist(c$data$holder), y = unlist(c$data$y)), c$family, c("control", "treated")))
# Three groups, measured value per animal, 5 to 7 cages per group of 2 to 6 animals, cage effect.
set.seed(20261124)
k <- c(6, 5, 7); gl <- rep(c("control", "low", "high"), k); s <- sample(2:6, sum(k), TRUE); z <- rnorm(sum(k), 0, 0.7)
t3 <- data.frame(holder = rep(seq_len(sum(k)), s), group = rep(gl, s))
t3$y <- round(5 + 0.8 * (t3$group == "low") + 1.6 * (t3$group == "high") + z[t3$holder] + rnorm(nrow(t3)), 3)
cases[[length(cases) + 1]] <- one("cages.gaussian.3groups", t3, "gaussian", c("control", "low", "high"))
writeLines(toJSON(list(made = list(R = R.version.string, gee = as.character(packageVersion("gee")), saws = as.character(packageVersion("saws")),
  jsonlite = as.character(packageVersion("jsonlite"))), cases = cases), digits = NA, auto_unbox = TRUE, pretty = FALSE), "refs-gee-fg.json")
