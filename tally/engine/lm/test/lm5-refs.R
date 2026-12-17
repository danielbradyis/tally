# Reference numbers for multiway (two-way and three-way) cluster-robust covariance in robust.mjs,
# from R (numbers only; no code taken from any package). Synthetic data from fixed seeds.
# Run from this folder: R_LIBS=/tmp/Rlib Rscript lm5-refs.R   -> writes lm5-refs.json
# Needs: sandwich, fixest, lmtest, jsonlite.
suppressPackageStartupMessages({ library(sandwich); library(fixest); library(lmtest); library(jsonlite) })
set.seed(20261119)
r3 <- function(v) round(v, 3)
num <- function(v) unname(as.numeric(v))

# m1: firm x year panel, unbalanced (rows dropped at random), firm and year shocks.
nf <- 14; nt <- 9
p <- expand.grid(firm = paste0("f", 1:nf), year = 2000 + 1:nt, stringsAsFactors = FALSE)
p <- p[runif(nrow(p)) > 0.2, ]
uf <- rnorm(nf)[match(p$firm, paste0("f", 1:nf))]; ut <- rnorm(nt, sd = 0.7)[p$year - 2000]
p$x1 <- r3(rnorm(nrow(p)) + 0.5 * uf); p$x2 <- r3(runif(nrow(p)) + 0.3 * ut)
p$g <- sample(c("a", "b", "c"), nrow(p), replace = TRUE)
p$y <- r3(1 + 0.6 * p$x1 - 0.8 * p$x2 + (p$g == "b") + uf + ut + rnorm(nrow(p)))
p$year <- as.character(p$year)
d1 <- p

# m2: few clusters on one side (6 regions) crossed with 8 sectors; 3-way with a 4-level wave.
n2 <- 150
d2 <- data.frame(region = sample(paste0("r", 1:6), n2, TRUE), sector = sample(paste0("s", 1:8), n2, TRUE),
                 wave = sample(paste0("w", 1:4), n2, TRUE), stringsAsFactors = FALSE)
d2$x <- r3(rnorm(n2)); d2$z <- r3(rnorm(n2))
d2$y <- r3(2 + d2$x - 0.5 * d2$z + rnorm(6)[match(d2$region, paste0("r", 1:6))] + rnorm(8)[match(d2$sector, paste0("s", 1:8))] + rnorm(n2) * (1 + abs(d2$x)))

# m3: a design where V1 + V2 - V12 is not positive semi-definite (searched over seeds; the
# seed found is stored). Small: 5 x 5 crossed groups, one observation per cell on average.
find_npsd <- function() {
  for (s in 1:5000) {
    set.seed(s)
    n <- 25; a <- sample(paste0("a", 1:5), n, TRUE); b <- sample(paste0("b", 1:5), n, TRUE)
    x <- r3(rnorm(n)); z <- r3(rnorm(n)); y <- r3(x + rnorm(n))
    d <- data.frame(y, x, z, a, b, stringsAsFactors = FALSE)
    m <- lm(y ~ x + z, d)
    V <- vcovCL(m, cluster = ~ a + b, type = "HC1")
    if (min(eigen(V, symmetric = TRUE)$values) < -1e-6 * max(abs(diag(V)))) return(list(seed = s, d = d))
  }
  stop("no seed")
}
np <- find_npsd(); d3 <- np$d

# m4: unit and time fixed effects (dummies), clusters unit and time: the TA-G9-2 convention.
nu <- 12; nT <- 7
d4 <- expand.grid(unit = paste0("u", 1:nu), time = paste0("t", 1:nT), stringsAsFactors = FALSE)
set.seed(4)
d4 <- d4[runif(nrow(d4)) > 0.15, ]
au <- rnorm(nu)[match(d4$unit, paste0("u", 1:nu))]; at <- rnorm(nT)[match(d4$time, paste0("t", 1:nT))]
d4$x1 <- r3(rnorm(nrow(d4)) + au); d4$x2 <- r3(rnorm(nrow(d4)) + at)
d4$y <- r3(0.3 * d4$x1 - 1.1 * d4$x2 + au + at + rnorm(nrow(d4)) * (1 + 0.5 * abs(d4$x1)))

data_list <- function(d) lapply(d, function(v) if (is.numeric(v)) num(v) else as.character(v))

sw <- function(m, f, ...) num(vcovCL(m, cluster = f, ...))
cases <- list()

# --- sandwich: lm fits ---
m1 <- lm(y ~ x1 + x2 + g, d1)
cases$m1 <- list(data = data_list(d1), terms = c("x1", "x2", "g"), clusters = c("firm", "year"),
  coef = num(coef(m1)), names = names(coef(m1)),
  CR1 = sw(m1, ~ firm + year, type = "HC1"),
  CR1.multi0 = sw(m1, ~ firm + year, type = "HC1", multi0 = TRUE),
  CR0 = sw(m1, ~ firm + year, type = "HC0", cadjust = FALSE),
  HC0cadj = sw(m1, ~ firm + year, type = "HC0", cadjust = TRUE),
  CR1.one.firm = sw(m1, ~ firm, type = "HC1"),
  G = c(length(unique(d1$firm)), length(unique(d1$year)), length(unique(paste(d1$firm, d1$year)))))
V <- vcovCL(m1, cluster = ~ firm + year, type = "HC1"); Gm <- min(cases$m1$G[1:2])
ct <- coeftest(m1, vcov. = V, df = Gm - 1)
cases$m1$t <- num(ct[, 3]); cases$m1$p <- num(ct[, 4])
ci <- coefci(m1, vcov. = V, df = Gm - 1, level = 0.9); cases$m1$lower90 <- num(ci[, 1]); cases$m1$upper90 <- num(ci[, 2])
# Wald of the g term (2 rows) by F(q, min G - 1), and of x1 = x2
L <- rbind(c(0, 0, 0, 1, 0), c(0, 0, 0, 0, 1)); b <- coef(m1)
W <- drop(t(L %*% b) %*% solve(L %*% V %*% t(L)) %*% (L %*% b))
cases$m1$wald.g <- list(W = W, F = W / 2, df2 = Gm - 1, p = pf(W / 2, 2, Gm - 1, lower.tail = FALSE))
# fixest on the same lm (no fixed effects), default ssc (cluster.df = "min") and "conventional"
f1 <- feols(y ~ x1 + x2 + g, d1, cluster = ~ firm + year)
cases$m1$fixest.min <- num(vcov(f1))
cases$m1$fixest.min.p <- num(pvalue(f1)); cases$m1$fixest.min.t <- num(tstat(f1))
cases$m1$fixest.conv <- num(vcov(f1, cluster = ~ firm + year, ssc = ssc(cluster.df = "conventional")))
ci <- confint(f1, level = 0.95); cases$m1$fixest.lower <- num(ci[, 1]); cases$m1$fixest.upper <- num(ci[, 2])

m2 <- lm(y ~ x + z, d2)
cases$m2 <- list(data = data_list(d2), terms = c("x", "z"), clusters = c("region", "sector"),
  coef = num(coef(m2)), names = names(coef(m2)),
  CR1 = sw(m2, ~ region + sector, type = "HC1"),
  CR1.multi0 = sw(m2, ~ region + sector, type = "HC1", multi0 = TRUE),
  CR0 = sw(m2, ~ region + sector, type = "HC0", cadjust = FALSE),
  CR1.3way = sw(m2, ~ region + sector + wave, type = "HC1"),
  CR1.3way.multi0 = sw(m2, ~ region + sector + wave, type = "HC1", multi0 = TRUE),
  CR0.3way = sw(m2, ~ region + sector + wave, type = "HC0", cadjust = FALSE))
f2 <- feols(y ~ x + z, d2, cluster = ~ region + sector)
cases$m2$fixest.min <- num(vcov(f2)); cases$m2$fixest.min.p <- num(pvalue(f2))

m3 <- lm(y ~ x + z, d3)
V3 <- vcovCL(m3, cluster = ~ a + b, type = "HC1")
cases$m3 <- list(data = data_list(d3), seed = np$seed, terms = c("x", "z"), clusters = c("a", "b"),
  coef = num(coef(m3)), names = names(coef(m3)),
  CR1 = num(V3), CR1.eigen = num(eigen(V3, symmetric = TRUE)$values),
  CR1.fix = sw(m3, ~ a + b, type = "HC1", fix = TRUE))

# --- fixest: unit and time fixed effects (TA-G9-2) ---
f4 <- feols(y ~ x1 + x2 | unit + time, d4, cluster = ~ unit + time, fixef.tol = 1e-11)
m4 <- lm(y ~ x1 + x2 + unit + time, d4)
cases$m4 <- list(data = data_list(d4), terms = c("x1", "x2", "unit", "time"), clusters = c("unit", "time"),
  fixedEffects = c("unit", "time"),
  coef = num(coef(f4)), names = names(coef(f4)),
  nested = num(vcov(f4)),                                                     # default: fixef.K = "nested", cluster.df = "min"
  nested.p = num(pvalue(f4)), nested.t = num(tstat(f4)),
  nested.conv = num(vcov(f4, cluster = ~ unit + time, ssc = ssc(cluster.df = "conventional"))),
  full = num(vcov(f4, cluster = ~ unit + time, ssc = ssc(fixef.K = "full"))),
  full.conv = num(vcov(f4, cluster = ~ unit + time, ssc = ssc(fixef.K = "full", cluster.df = "conventional"))),
  sandwich.CR1 = num(vcovCL(m4, cluster = ~ unit + time, type = "HC1")[c("x1", "x2"), c("x1", "x2")]),
  one.unit.nested = num(vcov(f4, cluster = ~ unit)),
  one.unit.full = num(vcov(f4, cluster = ~ unit, ssc = ssc(fixef.K = "full"))))
ci <- confint(f4); cases$m4$nested.lower <- num(ci[, 1]); cases$m4$nested.upper <- num(ci[, 2])

# m4 with zu constant within unit (collinear with the unit fixed effect; fixest drops it).
set.seed(41)
d4$zu <- r3(rnorm(nu))[match(d4$unit, paste0("u", 1:nu))]
f4z <- feols(y ~ zu + x1 + x2 | unit + time, d4, cluster = ~ unit + time, fixef.tol = 1e-11)
cases$m4$zu <- d4$zu
cases$m4$zu.names <- names(coef(f4z)); cases$m4$zu.nested <- num(vcov(f4z))
# m4 with a 3-level factor g that is not a fixed effect (review round 2).
d4$g <- paste0("g", seq_len(nrow(d4)) %% 3)
f4g <- feols(y ~ x1 + x2 + g | unit + time, d4, cluster = ~ unit + time, fixef.tol = 1e-11)
cases$m4$g <- d4$g; cases$m4$g.names <- names(coef(f4g)); cases$m4$g.coef <- num(coef(f4g)); cases$m4$g.nested <- num(vcov(f4g))
# m5: unit fixed effects nested in a coarser cluster (region, 4 units each) crossed with time;
# 12 regions so that P is given.
set.seed(5)
nu5 <- 48; nT5 <- 5
d5 <- expand.grid(unit = paste0("u", 1:nu5), time = paste0("t", 1:nT5), stringsAsFactors = FALSE)
d5 <- d5[runif(nrow(d5)) > 0.1, ]
d5$region <- paste0("r", (as.integer(sub("u", "", d5$unit)) - 1) %/% 4 + 1)
au5 <- rnorm(nu5)[as.integer(sub("u", "", d5$unit))]; ar5 <- rnorm(12)[as.integer(sub("r", "", d5$region))]
d5$x1 <- r3(rnorm(nrow(d5)) + au5); d5$y <- r3(0.5 * d5$x1 + au5 + ar5 + rnorm(nrow(d5)))
d5$w <- r3(runif(nrow(d5), 0.5, 2))
f5 <- feols(y ~ x1 | unit + time, d5, cluster = ~ region + time, fixef.tol = 1e-11)
f5w <- feols(y ~ x1 | unit + time, d5, cluster = ~ region + time, weights = ~ w, fixef.tol = 1e-11)
cases$m5 <- list(data = data_list(d5), terms = c("x1", "unit", "time"), clusters = c("region", "time"), fixedEffects = c("unit", "time"),
  coef = num(coef(f5)), nested = num(vcov(f5)), nested.p = num(pvalue(f5)),
  full = num(vcov(f5, cluster = ~ region + time, ssc = ssc(fixef.K = "full"))),
  w.coef = num(coef(f5w)), w.nested = num(vcov(f5w)))

# G9.fixedEffects.1 (the project's stored synthetic case): unit fixed effects, CR1 by unit (TA-G9-2).
g9 <- fromJSON("../../../docs/research/2026-11-followup/reference-values.json", simplifyVector = FALSE)$cases
g9 <- Filter(function(c) identical(c$id, "G9.fixedEffects.1"), g9)[[1]]$args[[1]]
g9 <- data.frame(unit = unlist(g9$unit), period = unlist(g9$period), x1 = unlist(g9$x1), x2 = unlist(g9$x2), y = unlist(g9$y), stringsAsFactors = FALSE)
f9 <- feols(y ~ x1 + x2 | unit, g9, cluster = ~ unit, fixef.tol = 1e-11)
ci <- confint(f9)
cases$g9 <- list(coef = num(coef(f9)), nested = num(vcov(f9)), nested.se = num(se(f9)), nested.t = num(tstat(f9)), nested.p = num(pvalue(f9)),
  nested.lower = num(ci[, 1]), nested.upper = num(ci[, 2]), t.df = fitstat(f9, "g")[[1]] - 1,
  full.se = num(se(vcov(f9, cluster = ~ unit, ssc = ssc(fixef.K = "full")))))

meta <- list(R = R.version.string, sandwich = as.character(packageVersion("sandwich")),
  fixest = as.character(packageVersion("fixest")), lmtest = as.character(packageVersion("lmtest")),
  note = "matrices stored column by column (R order)")
writeLines(toJSON(list(meta = meta, cases = cases), digits = NA, auto_unbox = TRUE), "lm5-refs.json")
