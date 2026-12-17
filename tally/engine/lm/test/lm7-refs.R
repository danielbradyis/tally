# Reference numbers for robust errors, type 3 tests and fixed-effect estimates on fits with
# absorbed fixed effects (absorb.mjs, lm-7). Numbers only; no code taken.
#   sandwich vcovHC (HC0 to HC3) and clubSandwich CR2 (vcovCR, coef_test Satterthwaite,
#   Wald_test HTZ) on the dummy-variable lm (absorbed must equal dummies); fixest 0.14 feols
#   vcov "hetero" (HC1) and fixef (fixef.rm = "none"); car::Anova type 3 in contr.sum coding.
# Data: the generator of lm6-panel.mjs (copied from lm6-refs.R), rebuilt here (nothing stored).
# Run from this folder: R_LIBS=/tmp/Rlib Rscript lm7-refs.R   -> writes lm7-refs.json
# Needs: fixest, sandwich, clubSandwich, car, jsonlite.
suppressPackageStartupMessages({ library(fixest); library(sandwich); library(clubSandwich); library(car); library(jsonlite) })
panel <- function(U, T, seed) {
  s <- seed
  u01 <- function() { s <<- (s * 16807) %% 2147483647; s / 2147483647 }
  nrm <- function() { a <- u01(); b <- u01(); c <- u01(); d <- u01(); a + b + c + d - 2 }
  au <- numeric(U); at <- numeric(T)
  for (u in 1:U) au[u] <- nrm()
  for (t in 1:T) at[t] <- nrm()
  N <- U * T
  unit <- character(N); time <- character(N); region <- character(N); grp <- character(N)
  x1v <- numeric(N); x2v <- numeric(N); wv <- numeric(N); yv <- numeric(N)
  k <- 0
  for (u in 0:(U - 1)) for (t in 0:(T - 1)) {
    if (u01() <= 0.15) next
    x1 <- nrm() + au[u + 1]; x2 <- nrm() + at[t + 1]; g <- floor(u01() * 20); w <- 0.5 + u01(); e <- nrm()
    k <- k + 1
    unit[k] <- paste0("u", u); time[k] <- paste0("t", t); region[k] <- paste0("r", u %% 100); grp[k] <- paste0("g", g)
    x1v[k] <- x1; x2v[k] <- x2; wv[k] <- w
    yv[k] <- 0.3 * x1 - x2 + au[u + 1] + at[t + 1] + e * (1 + abs(x1) / 2)
  }
  i <- seq_len(k)
  data.frame(unit = unit[i], time = time[i], region = region[i], grp = grp[i], x1 = x1v[i], x2 = x2v[i], w = wv[i], y = yv[i], stringsAsFactors = FALSE)
}
num <- function(v) unname(as.numeric(v))
options(contrasts = c("contr.sum", "contr.poly"))
d <- panel(40, 6, 11)
un <- as.integer(sub("u", "", d$unit))
d$g <- c("a", "b", "c")[as.integer(sub("g", "", d$grp)) %% 3 + 1]
d$h <- c("p", "q")[(seq_len(nrow(d)) - 1) %% 2 + 1]
d$cl <- paste0("R", un %% 6)
for (v in c("unit", "time", "g", "h", "cl", "grp")) d[[v]] <- factor(d[[v]])
out <- list(n = nrow(d))
hc <- function(m, w = NULL) {
  f <- if (is.null(w)) lm(m, d) else lm(m, d, weights = d$w)
  r <- list(coef = num(coef(f)[c("x1", "x2")]))
  for (ty in c("HC0", "HC1", "HC2", "HC3")) r[[ty]] <- num(sqrt(diag(vcovHC(f, type = ty))[c("x1", "x2")]))
  r
}
out$hc2way <- hc(y ~ x1 + x2 + unit + time)
out$hc2wayW <- hc(y ~ x1 + x2 + unit + time, TRUE)
out$hc3way <- hc(y ~ x1 + x2 + unit + time + grp)
fx <- feols(y ~ x1 + x2 | unit + time, d, vcov = "hetero")
out$hetero <- num(se(fx))
out$heteroW <- num(se(feols(y ~ x1 + x2 | unit + time, d, weights = ~w, vcov = "hetero")))
cr2 <- function(m, cl) {
  f <- lm(m, d)
  ct <- coef_test(f, vcov = "CR2", cluster = d[[cl]], test = "Satterthwaite", coefs = c("x1", "x2"))
  wt <- Wald_test(f, constraints = constrain_zero(c("g1", "g2")), vcov = "CR2", cluster = d[[cl]], test = "HTZ")
  list(se = num(ct$SE), df = num(ct$df_Satt), gF = num(wt$Fstat), gdf2 = num(wt$df_denom), gp = num(wt$p_val))
}
for (cl in c("unit", "time", "cl")) out[[paste0("cr2_", cl)]] <- cr2(y ~ x1 + g + x2 + unit + time, cl)
a3 <- function(m, vc = NULL) {
  f <- lm(m, d)
  A <- if (is.null(vc)) Anova(f, type = 3) else Anova(f, type = 3, vcov. = vc(f))
  terms <- c("x1", "g", "h", "g:h")
  list(F = num(A[terms, grep("^F", colnames(A))]), df = num(A[terms, "Df"]), p = num(A[terms, "Pr(>F)"]))
}
out$type3 <- a3(y ~ x1 + g * h + unit + time)
out$type3HC3 <- a3(y ~ x1 + g * h + unit + time, function(f) vcovHC(f, type = "HC3"))
fe <- function(f) { v <- fixef(f, fixef.tol = 1e-14, fixef.iter = 100000); lapply(v, function(x) list(levels = names(x), values = num(x))) }
d$unit <- as.character(d$unit); d$time <- as.character(d$time)
out$fixef2 <- fe(feols(y ~ x1 + x2 | unit + time, d, fixef.rm = "none", fixef.tol = 1e-11))
# Rows reordered (row i of ds is row ((37 i + 3) mod n) + 1 of d), so the level met first is not the first sorted one.
ds <- d[((0:(nrow(d) - 1)) * 37 + 3) %% nrow(d) + 1, ]
out$fixef2Shuffled <- fe(feols(y ~ x1 + x2 | unit + time, ds, fixef.rm = "none", fixef.tol = 1e-11))
out$fixef2W <- fe(feols(y ~ x1 + x2 | time + unit, d, weights = ~w, fixef.rm = "none", fixef.tol = 1e-11))
out$fixef1 <- fe(feols(y ~ x1 + x2 | unit, d, fixef.rm = "none", fixef.tol = 1e-11))
tn <- as.integer(sub("t", "", d$time))
dd <- d[(un < 20 & tn < 3) | (un >= 20 & tn >= 3), ]
out$fixefSplit <- fe(feols(y ~ x1 + x2 | unit + time, dd, fixef.rm = "none", fixef.tol = 1e-11))
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE), "lm7-refs.json")
