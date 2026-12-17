# R reference numbers for the identification check (mixed-7). Data: test/confound-data.json (written by
# node test/confound-data.mjs). For each confounded design: what lme4 / lmerTest / pbkrtest do (messages,
# theta from two optimiser starts, Kenward-Roger adjusted SEs). For each control: estimates, SEs,
# variances, REML criterion, Kenward-Roger adjusted SEs and df per coefficient (pbkrtest), to compare at 1e-6.
# Run from this folder: Rscript make-confound-refs.R   -> confound-refs.json (numbers only; no R code in Tally)
suppressPackageStartupMessages({ library(lme4); library(lmerTest); library(pbkrtest); library(jsonlite) })
D <- fromJSON("confound-data.json")
ctl <- function(start = NULL) lmerControl(optimizer = "bobyqa", optCtrl = list(rhobeg = 1e-2, rhoend = 1e-12, maxfun = 1e5),
                   calc.derivs = FALSE, check.conv.singular = "ignore")
forms <- list(
  nestedArm = y ~ arm + (1 | holder), crossedSite = y ~ site + (1 | holder) + (1 | site),
  slopeAliased = y ~ x + holder + holder:x + (0 + x | holder), sameAsFixedTwoTerms = y ~ arm + x + (1 | holder) + (1 | holder:arm),
  nestedStray = y ~ arm + (1 | holder), splitPlot = y ~ arm + x + (1 | holder),
  crossedPlate = y ~ site + x + (1 | holder) + (1 | plate), slopeControl = y ~ x + arm + (1 + x | holder),
  slopeShift = y ~ x + arm + (1 + x | holder), diagShift = y ~ x + arm + (1 | holder) + (0 + x | holder))
confounded <- c("nestedArm", "crossedSite", "slopeAliased", "sameAsFixedTwoTerms")
vc <- function(m) { v <- as.data.frame(VarCorr(m)); setNames(as.list(v$vcov), paste(v$grp, v$var1, v$var2, sep = ".")) }
fitMsgs <- function(expr) { w <- character(0); m <- withCallingHandlers(tryCatch(expr, error = function(e) e),
  warning = function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleWarning") },
  message = function(x) { w <<- c(w, conditionMessage(x)); invokeRestart("muffleMessage") }); list(m = m, msgs = w) }
out <- list(versions = list(R = R.version.string, lme4 = as.character(packageVersion("lme4")),
  lmerTest = as.character(packageVersion("lmerTest")), pbkrtest = as.character(packageVersion("pbkrtest"))))
for (k in names(forms)) {
  d <- as.data.frame(D[[k]])
  a <- fitMsgs(lmer(forms[[k]], d, REML = TRUE, control = ctl()))
  if (inherits(a$m, "error")) { out[[k]] <- list(error = conditionMessage(a$m), msgs = a$msgs); next }
  m <- a$m
  kr <- tryCatch({ V <- as.matrix(vcovAdj(m)); L <- diag(length(fixef(m)))
    list(seAdj = unname(sqrt(pmax(diag(V), 0))), maxAdj = max(abs(V)),
         ddf = sapply(seq_along(fixef(m)), function(j) get_Lb_ddf(m, L[j, , drop = FALSE]))) },
    error = function(e) list(error = conditionMessage(e)))
  r <- list(msgs = a$msgs, singular = isSingular(m), theta = unname(getME(m, "theta")), fixef = unname(fixef(m)),
    names = names(fixef(m)), se = unname(sqrt(diag(as.matrix(vcov(m))))), varcomp = vc(m),
    remlCrit = as.numeric(REMLcrit(m)), kr = kr, dropped = attr(getME(m, "X"), "col.dropped"))
  if (k %in% confounded) { # the same fit from another start: the flat direction moves
    m2 <- suppressWarnings(suppressMessages(lmer(forms[[k]], d, REML = TRUE, control = ctl(), start = list(theta = getME(m, "theta") * 0 + 3))))
    r$theta2 <- unname(getME(m2, "theta")); r$remlCrit2 <- as.numeric(REMLcrit(m2)); r$se2 <- unname(sqrt(diag(as.matrix(vcov(m2)))))
  }
  out[[k]] <- r
}
# Independent Gram of the identification check (dense n-by-n, model.matrix): H_ii / tr(D_i D_i) per parameter.
gram <- function(d, fixed, slope) { X <- model.matrix(fixed, d); n <- nrow(d); M <- diag(n) - X %*% solve(crossprod(X), t(X))
  Z1 <- model.matrix(~ 0 + factor(holder), d); Ds <- list(Z1 %*% t(Z1))
  if (slope) { Z2 <- Z1 * d$x; Ds <- c(Ds, list(Z1 %*% t(Z2) + Z2 %*% t(Z1), Z2 %*% t(Z2))) }
  sapply(Ds, function(D) sum(diag(M %*% D %*% M %*% D)) / sum(D * D)) }
out$gram <- list(slopeControl = gram(as.data.frame(D$slopeControl), ~ x + arm, TRUE), nestedStray = gram(as.data.frame(D$nestedStray), ~ arm, FALSE))
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null"), "confound-refs.json")
