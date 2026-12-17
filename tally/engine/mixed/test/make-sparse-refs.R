# R reference numbers for the supernodal path on one large crossed design (numbers only; no R code is
# used by Tally). Data: crossed() of sparse-data.mjs repeated line for line (same Park-Miller generator
# and Box-Muller normals; the last bit of log or cos may differ between libms, far below 1e-6).
# Run from this folder: Rscript make-sparse-refs.R   -> sparse-refs.json
# R 4.3.3, lme4 and lmerTest from the Ubuntu 24.04 archive (versions written into the JSON).
suppressPackageStartupMessages({ library(lme4); library(lmerTest); library(jsonlite) })
crossed <- function(seed, ng, nh, rows) {
  s <- seed
  rnd <- function() { s <<- (s * 16807) %% 2147483647; s / 2147483647 }
  nrm <- function() { a <- sqrt(-2 * log(rnd())); a * cos(2 * pi * rnd()) }
  ug <- matrix(0, ng, 2); for (g in 1:ng) { ug[g, 1] <- nrm(); ug[g, 2] <- 0.4 * nrm() }
  uh <- numeric(nh); for (h in 1:nh) uh[h] <- 0.7 * nrm()
  uw <- numeric(3); for (w in 1:3) uw[w] <- 0.5 * nrm()
  y <- numeric(rows); G <- character(rows); H <- character(rows); W <- character(rows); A <- character(rows); Tt <- numeric(rows)
  for (i in 1:rows) {
    g <- floor(rnd() * ng); h <- floor(rnd() * nh); w <- floor(rnd() * 3); t <- 4 * rnd(); arm <- c("a", "b")[floor(rnd() * 2) + 1]
    G[i] <- paste0("g", g); H[i] <- paste0("h", h); W[i] <- paste0("w", w); Tt[i] <- t; A[i] <- arm
    y[i] <- 1 + 0.5 * (arm == "b") + 0.3 * t + ug[g + 1, 1] + ug[g + 1, 2] * t + uh[h + 1] + uw[w + 1] + 0.8 * nrm()
  }
  data.frame(y = y, g = G, h = H, w = W, arm = A, t = Tt)
}
ctl <- lmerControl(optimizer = "bobyqa", optCtrl = list(rhobeg = 1e-2, rhoend = 1e-12, maxfun = 1e5),
                   calc.derivs = FALSE, check.conv.singular = "ignore")
vc <- function(m) { v <- as.data.frame(VarCorr(m)); setNames(as.list(v$vcov), paste(v$grp, v$var1, sep = ".")) }
args <- list(seed = 2026, ng = 1700, nh = 60, rows = 10000)
d <- do.call(crossed, args)
m <- lmer(y ~ arm + t + (1 | g) + (1 | h), d, REML = TRUE, control = ctl)
mml <- lmer(y ~ arm + t + (1 | g) + (1 | h), d, REML = FALSE, control = ctl)
cs <- summary(m, ddf = "Satterthwaite")$coefficients
re <- ranef(m, condVar = TRUE); pg <- attr(re$g, "postVar"); ph <- attr(re$h, "postVar")
first <- paste0("g", 0:49) # BLUPs of the first 50 g levels by name, and all of h
out <- list(
  versions = list(R = as.character(getRversion()), lme4 = as.character(packageVersion("lme4")), lmerTest = as.character(packageVersion("lmerTest"))),
  args = args, n = nrow(d), levels = list(g = length(unique(d$g)), h = length(unique(d$h))), ysum = sum(d$y),
  reml = list(fixef = unname(fixef(m)), se = unname(sqrt(diag(as.matrix(vcov(m))))), varcomp = vc(m), remlCrit = as.numeric(REMLcrit(m)),
              satDf = unname(cs[, "df"]), satT = unname(cs[, "t value"]),
              ranefG = list(levels = first, value = re$g[first, 1], condSd = sqrt(pg[1, 1, match(first, rownames(re$g))])),
              ranefH = list(levels = rownames(re$h), value = re$h[, 1], condSd = sqrt(ph[1, 1, ]))),
  ml = list(fixef = unname(fixef(mml)), varcomp = vc(mml), deviance = as.numeric(deviance(mml)), aic = AIC(mml), bic = BIC(mml))
)
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE), "sparse-refs.json")
