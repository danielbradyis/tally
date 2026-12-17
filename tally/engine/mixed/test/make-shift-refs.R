# R reference numbers for slopes on a shifted covariate (mixed-8). Data: test/shift-data.json (node test/confound-data.mjs).
# un_<shift>: y ~ x + arm + (1 + x | holder). lme4 is fitted on the centred covariate (an exact reparametrisation:
#   intercept row of the random effects u0 = u0c - m u1, b0 = b0c - m b1, REML criterion unchanged as det B = 1) and
#   every number is mapped to the shifted covariate here, in R. lme4 on the raw shifted covariate is recorded as rawCrit.
# dg_<shift>: y ~ x + arm + (1 | holder) + (0 + x | holder). Not invariant to centring, only to scaling: fitted on
#   x / s (s = root mean square of x), slope numbers mapped back (b1 = b1s / s, var = var_s / s^2). Two optimiser
#   starts each (bobyqa from lme4's default start and from theta = 0.1); the lower criterion is kept, both recorded.
# Kenward-Roger: pbkrtest vcovAdj and get_Lb_ddf on the same fit, with L mapped (intercept row (1, -m, 0, 0)).
# Run from this folder: Rscript make-shift-refs.R   -> shift-refs.json (numbers only; no R code in Tally)
suppressPackageStartupMessages({ library(lme4); library(lmerTest); library(pbkrtest); library(jsonlite) })
D <- fromJSON("shift-data.json")
ctl <- lmerControl(optimizer = "bobyqa", optCtrl = list(rhobeg = 1e-2, rhoend = 1e-12, maxfun = 1e5),
                   calc.derivs = FALSE, check.conv.singular = "ignore")
fit2 <- function(form, d) {
  a <- lmer(form, d, REML = TRUE, control = ctl)
  b <- lmer(form, d, REML = TRUE, control = ctl, start = list(theta = getME(a, "theta") * 0 + 0.1))
  list(best = if (REMLcrit(b) < REMLcrit(a)) b else a, crits = c(REMLcrit(a), REMLcrit(b)))
}
out <- list(versions = list(R = R.version.string, lme4 = as.character(packageVersion("lme4")),
  lmerTest = as.character(packageVersion("lmerTest")), pbkrtest = as.character(packageVersion("pbkrtest"))))
for (k in names(D)) {
  d <- as.data.frame(D[[k]][names(D[[k]]) != "by"]); un <- startsWith(k, "un_")
  if (un) { m <- mean(d$x); d$z <- d$x - m; f <- fit2(y ~ z + arm + (1 + z | holder), d)
    B <- diag(4); B[1, 2] <- -m   # beta_shift = B beta_centred
    Ai <- matrix(c(1, 0, -m, 1), 2)  # u_shift = Ai u_centred
  } else { s <- sqrt(mean(d$x^2)); d$z <- d$x / s; f <- fit2(y ~ z + arm + (1 | holder) + (0 + z | holder), d)
    B <- diag(4); B[2, 2] <- 1 / s }
  M <- f$best; V <- as.matrix(vcov(M)); VA <- as.matrix(vcovAdj(M)); Bi <- solve(B)
  vc <- VarCorr(M); s2 <- sigma(M)^2
  varc <- if (un) { S <- Ai %*% vc$holder[1:2, 1:2] %*% t(Ai); list(v0 = S[1, 1], v01 = S[2, 1], v1 = S[2, 2]) } else
    list(v0 = vc$holder[1, 1], v1 = vc[[2]][1, 1] / s^2)
  # L on the shifted coefficients is L Bi... for a unit row e_j on the shifted scale: e_j B on the fitted one.
  ddf <- sapply(1:4, function(j) get_Lb_ddf(M, B[j, , drop = FALSE]))
  raw <- tryCatch(as.numeric(REMLcrit(suppressWarnings(suppressMessages(lmer(if (un) y ~ x + arm + (1 + x | holder) else
    y ~ x + arm + (1 | holder) + (0 + x | holder), d, REML = TRUE, control = ctl))))), error = function(e) NA)
  out[[k]] <- list(fixef = unname(drop(B %*% fixef(M))), se = unname(sqrt(diag(B %*% V %*% t(B)))),
    seAdj = unname(sqrt(diag(B %*% VA %*% t(B)))), ddf = unname(ddf), sigma2 = s2, varcomp = varc,
    remlCrit = as.numeric(REMLcrit(M)) + if (un) 0 else 2 * log(s), crits = f$crits, rawCrit = raw)
}
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null"), "shift-refs.json")
