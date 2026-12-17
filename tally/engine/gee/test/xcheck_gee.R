# Cross-check numbers for engine/gee: AR(1) and unstructured working correlations, the sandwich covariances and the
# joint Wald test (gee.wald). geepack has no AR(1) or unstructured estimator matching the engine's moment rule
# (N - p style corrections), so the working correlation is held at the engine's value (refs.json, itself checked
# against NumPy and statsmodels) with corstr = "fixed", and the estimated alphas of geepack and gee are stored as
# information. Given the correlation: coefficients, dispersion, naive and Liang-Zeger covariances from geepack::geeglm
# and gee::gee, and the Mancl-DeRouen covariance by hand in base R (as results/test/make_refs_gee.R); Wald W from those.
# Run: Rscript xcheck_gee.R (writes xcheck-gee.json beside it). R, geepack and gee are GPL; numbers only, no code copied.
suppressMessages({ library(geepack); library(gee); library(jsonlite) })
here <- dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)))
refs <- fromJSON(file.path(here, "refs.json"), simplifyVector = FALSE)$cases
want <- c("gauss.ar1.fixed", "pois.ar1.fixed", "gauss.ar1", "binom.ar1", "pois.ar1.unequal", "gauss.unstr", "pois.unstr.gaps")
out <- list()
for (cs in Filter(function(z) z$id %in% want, refs)) {
  m <- cs$model; d <- as.data.frame(lapply(cs$data, unlist)); message(cs$id)
  d$w <- d$time - min(d$time) + 1; d <- d[order(match(d$id, unique(d$id)), d$w), ]
  terms <- sapply(m$terms, function(t) paste(unlist(t), collapse = ":"))
  fo <- as.formula(paste("y ~", paste(terms, collapse = " + "), if (!is.null(m$offset)) "+ offset(logEffort)" else ""))
  fam <- switch(m$family, gaussian = gaussian(), binomial = binomial(), poisson = poisson())
  Tn <- max(d$w)
  al <- if (!is.null(m$alpha)) m$alpha else cs$expect$alpha
  Rm <- if (m$correlation == "ar1") outer(1:Tn, 1:Tn, function(j, k) unlist(al)^abs(j - k)) else matrix(unlist(al), Tn, Tn, byrow = TRUE)[1:Tn, 1:Tn]
  fixphi <- identical(m$dispersion, "fixed")
  zc <- fixed2Zcor(Rm, id = d$id, waves = d$w)
  # geepack's corstr = "fixed" aborts R (segfault) when clusters miss positions, so it runs only on contiguous clusters
  contiguous <- all(tapply(d$w, d$id, function(v) all(v == seq_along(v))))
  gp <- if (!contiguous) NULL else geeglm(fo, id = id, waves = w, data = d, family = fam, corstr = "fixed", zcor = zc, std.err = "san.se", scale.fix = fixphi,
               control = geese.control(epsilon = 1e-12, maxit = 200))
  # gee::gee takes the top-left block of R for each cluster, so it too is used only where every cluster runs 1, 2, ..., m
  gg <- if (contiguous) { invisible(capture.output(r <- gee(fo, id = id, data = d, family = fam, corstr = "fixed", R = Rm, scale.fix = fixphi,
               scale.value = 1, maxiter = 200, tol = 1e-12))); r } else NULL
  # Base R by hand: the Liang-Zeger estimating equation with R fixed, solved by Fisher scoring from glm's start
  # (each cluster uses the rows and columns of R at its own positions), dispersion sum e^2 / (N - p) (the engine's
  # rule; it does not change the coefficients), then the naive, Liang-Zeger and Mancl-DeRouen covariances.
  X <- model.matrix(fo, d); off <- if (!is.null(m$offset)) d$logEffort else 0
  N <- nrow(d); p <- ncol(X); ids <- split(seq_len(N), factor(d$id, levels = unique(d$id))); G <- length(ids)
  state <- function(b) { eta <- as.vector(X %*% b) + off; mu <- fam$linkinv(eta); vf <- fam$variance(mu); dm <- fam$mu.eta(eta)
    phi <- if (fixphi) 1 else sum((d$y - mu)^2 / vf) / (N - p)
    parts <- lapply(ids, function(r) { A <- diag(sqrt(vf[r]), length(r)); Rr <- Rm[d$w[r], d$w[r], drop = FALSE]
      list(D = diag(dm[r], length(r)) %*% X[r, , drop = FALSE], Vi = solve(phi * A %*% Rr %*% A), e = d$y[r] - mu[r]) })
    Hs <- Reduce(`+`, lapply(parts, function(q) t(q$D) %*% q$Vi %*% q$D))
    list(phi = phi, parts = parts, Hi = solve(Hs), U = Reduce(`+`, lapply(parts, function(q) t(q$D) %*% q$Vi %*% q$e))) }
  b <- coef(glm(fo, data = d, family = fam))
  for (it in 1:200) { st <- state(b); step <- as.vector(st$Hi %*% st$U); b <- b + step; if (max(abs(step) / sqrt(diag(st$Hi))) < 1e-13) break }
  st <- state(b); parts <- st$parts; Hi <- st$Hi; phi <- st$phi
  meat <- function(md) Reduce(`+`, lapply(parts, function(q) { e <- q$e
    if (md) { H <- q$D %*% Hi %*% t(q$D) %*% q$Vi; e <- solve(diag(nrow(H)) - H, e) }
    u <- t(q$D) %*% q$Vi %*% e; u %*% t(u) }))
  covMD <- Hi %*% meat(TRUE) %*% Hi; covLZ <- Hi %*% meat(FALSE) %*% Hi
  L <- diag(p)[-1, , drop = FALSE]; q <- nrow(L)
  W <- function(V) as.numeric(t(L %*% b) %*% solve(L %*% V %*% t(L)) %*% (L %*% b))
  wMD <- W(covMD); wLZ <- W(covLZ * G / (G - 1))
  # estimated alphas of the R packages, information only (their estimators differ from the engine's)
  ar <- if (m$correlation == "ar1" && contiguous) tryCatch(unname(summary(geeglm(fo, id = id, waves = w, data = d, family = fam, corstr = "ar1", scale.fix = fixphi))$corr$Estimate), error = function(e) NA) else NA
  out[[length(out) + 1]] <- list(id = cs$id, G = G, p = p, alphaEngine = al,
    geepack = if (is.null(gp)) NULL else list(coefficients = unname(coef(gp)), dispersion = unname(summary(gp)$dispersion$Estimate), covLZ = unname(gp$geese$vbeta),
                   covNaive = unname(gp$geese$vbeta.naiv), alphaAr1Estimated = ar),
    gee = if (is.null(gg)) NULL else list(coefficients = unname(coef(gg)), scale = gg$scale, robust = unname(gg$robust.variance), naive = unname(gg$naive.variance)),
    baseR = list(coefficients = unname(b), iterations = it, covNaive = unname(Hi), covMD = unname(covMD), covLZ = unname(covLZ), dispersion = phi,
                 waldMD = list(rows = unname(L), W = wMD, F = wMD / q, df1 = q, df2 = G - p, p = pf(wMD / q, q, G - p, lower.tail = FALSE)),
                 waldLZ = list(W = wLZ, F = wLZ / q, df1 = q, df2 = G - 1, p = pf(wLZ / q, q, G - 1, lower.tail = FALSE))))
}
writeLines(toJSON(list(meta = list(r = R.version.string, geepack = as.character(packageVersion("geepack")), gee = as.character(packageVersion("gee")), made = "2026-11-19"),
  cases = out), auto_unbox = TRUE, digits = NA, na = "null", pretty = TRUE, matrix = "rowmajor"), file.path(here, "xcheck-gee.json"))
