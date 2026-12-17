# Reference numbers for split-plot marginal means with error strata (splitplot.mjs means), random
# blocks and rows/columns in balanced designs (wrappers rcbd and latinSquare, random: true), the
# Tukey and Dunnett wrappers, and missingPeriod per subject in crossover.mjs (numbers only; no
# code taken). Run from this folder: Rscript lm4-refs.R -> lm4-refs.json
# Needs: emmeans, lme4, lmerTest, pbkrtest, jsonlite (R 4.3.3, Ubuntu archive packages
# r-cran-emmeans r-cran-lme4 r-cran-car r-cran-multcomp; lmerTest and pbkrtest come with them).
suppressPackageStartupMessages({ library(emmeans); library(lme4); library(lmerTest); library(jsonlite) })
emm_options(rg.limit = 1e6, lmer.df = "kenward-roger")
r3 <- function(v) round(v, 3)
num <- function(v) unname(as.numeric(v))
tab <- function(e) { s <- summary(e); list(est = num(s$emmean), se = num(s$SE), df = num(s$df)) }
ctab <- function(cc) { s <- summary(cc, infer = c(TRUE, TRUE)); list(est = num(s$estimate), se = num(s$SE), df = num(s$df), t = num(s$t.ratio), p = num(s$p.value), lo = num(s$lower.CL), hi = num(s$upper.CL)) }
vc <- function(m) { v <- as.data.frame(VarCorr(m)); setNames(as.list(v$vcov), v$grp) }
out <- list(); data <- list()
refs2 <- fromJSON("../../../docs/research/2026-11-16 R reference values/refs-2.json", simplifyVector = FALSE)$cases
byId <- function(id) Filter(function(c) c$id == id, refs2)[[1]]$args[[1]]
asdf <- function(a) as.data.frame(lapply(a, unlist), stringsAsFactors = TRUE)

# 1. split plot G1.splitPlot.1 (block / forage main plots / N sub-plots): emmeans on aov with
#    Error() and on lmer (block and block:forage random, Kenward-Roger and Satterthwaite df)
sp <- asdf(byId("G1.splitPlot.1"))
a1 <- aov(y ~ forage * N + Error(block / forage), sp)
m1 <- lmer(y ~ forage * N + (1 | block) + (1 | block:forage), sp, REML = TRUE)
for (src in c("aov", "lmer")) {
  m <- if (src == "aov") a1 else m1
  out[[paste0("sp.", src, ".forage")]] <- tab(emmeans(m, ~ forage))
  out[[paste0("sp.", src, ".N")]] <- tab(emmeans(m, ~ N))
  out[[paste0("sp.", src, ".cell")]] <- tab(emmeans(m, ~ forage * N))
  out[[paste0("sp.", src, ".overall")]] <- tab(emmeans(m, ~ 1))
  out[[paste0("sp.", src, ".pairs.forage")]] <- ctab(pairs(emmeans(m, ~ forage), adjust = "none"))
  out[[paste0("sp.", src, ".pairs.N")]] <- ctab(pairs(emmeans(m, ~ N), adjust = "holm"))
  out[[paste0("sp.", src, ".pairs.NbyF")]] <- ctab(pairs(emmeans(m, ~ N | forage), adjust = "none"))
  out[[paste0("sp.", src, ".pairs.FbyN")]] <- ctab(pairs(emmeans(m, ~ forage | N), adjust = "none"))
}
out$sp.sat.cell <- tab(emmeans(m1, ~ forage * N, lmer.df = "satterthwaite"))
out$sp.sat.pairs.FbyN <- ctab(pairs(emmeans(m1, ~ forage | N, lmer.df = "satterthwaite"), adjust = "none"))
out$sp.vc <- vc(m1)

# 2. split-split plot (lm2-refs.R data, four strata): lmer means of A, B, C, A x B x C and
#    pairs of C within A x B
l2 <- fromJSON("lm2-refs.json")$data$split
ssp <- as.data.frame(l2, stringsAsFactors = TRUE)
m2 <- lmer(y ~ A * B * C + (1 | block) + (1 | block:A) + (1 | block:A:B), ssp)
out$ssp.vc <- vc(m2)
out$ssp.A <- tab(emmeans(m2, ~ A)); out$ssp.B <- tab(emmeans(m2, ~ B)); out$ssp.C <- tab(emmeans(m2, ~ C))
out$ssp.ABC <- tab(emmeans(m2, ~ A * B * C))
out$ssp.pairs.CbyAB <- ctab(pairs(emmeans(m2, ~ C | A * B), adjust = "none"))
out$ssp.pairs.AbyBC <- ctab(pairs(emmeans(m2, ~ A | B * C), adjust = "none"))
out$ssp.aov.ABC <- tab(emmeans(aov(y ~ A * B * C + Error(block / A / B), ssp), ~ A * B * C))

# 3. a split plot where the block variance estimate is negative (MS block < MS main-plot error):
#    aov strata and lmer differ (lmer sets the component to 0)
set.seed(4)
ng <- expand.grid(B = c("b1", "b2", "b3"), A = c("a1", "a2", "a3"), block = paste0("k", 1:4))[, 3:1]
ng$y <- r3(5 + 0.5 * as.numeric(factor(ng$A)) + 0.3 * as.numeric(factor(ng$B)) + rnorm(12, 0, 0.8)[as.numeric(interaction(ng$block, ng$A))] + rnorm(36, 0, 0.3))
a3 <- aov(y ~ A * B + Error(block / A), ng)
out$neg.strata <- lapply(summary(a3), function(s) { s <- s[[1]]; list(term = trimws(rownames(s)), df = num(s$Df), ms = num(s[["Mean Sq"]])) })
out$neg.aov.A <- tab(emmeans(a3, ~ A)); out$neg.aov.cell <- tab(emmeans(a3, ~ A * B))
m3 <- lmer(y ~ A * B + (1 | block) + (1 | block:A), ng)
out$neg.lmer.vc <- vc(m3); out$neg.lmer.A <- tab(emmeans(m3, ~ A))
data$neg <- as.list(ng)

# 4. random blocks: G1.rcbd.1 (each treatment once per block) and a block design with two
#    replicates of each treatment per block; Latin square G1.latinSquare.1, rows and columns random
rc <- asdf(byId("G1.rcbd.1"))
m4 <- lmer(y ~ trt + (1 | block), rc)
out$rcbd.vc <- vc(m4); out$rcbd.trt <- tab(emmeans(m4, ~ trt)); out$rcbd.pairs <- ctab(pairs(emmeans(m4, ~ trt), adjust = "none"))
out$rcbd.F <- as.list(anova(m4, ddf = "Kenward-Roger")[1, c("F value", "DenDF", "Pr(>F)")])
out$rcbd.aov.trt <- tab(emmeans(aov(y ~ trt + Error(block), rc), ~ trt))
set.seed(5)
g2 <- expand.grid(rep = 1:2, trt = c("T1", "T2", "T3"), block = paste0("b", 1:4))[, 3:1]
g2$y <- r3(10 + rnorm(4)[as.numeric(g2$block)] + c(0, 0.6, 1.1)[as.numeric(g2$trt)] + rnorm(24, 0, 0.5))
m5 <- lmer(y ~ trt + (1 | block), g2)
out$grcbd.vc <- vc(m5); out$grcbd.trt <- tab(emmeans(m5, ~ trt)); out$grcbd.pairs <- ctab(pairs(emmeans(m5, ~ trt), adjust = "none"))
out$grcbd.F <- as.list(anova(m5, ddf = "Kenward-Roger")[1, c("F value", "DenDF", "Pr(>F)")])
data$grcbd <- as.list(g2[, c("block", "trt", "y")])
ls <- asdf(byId("G1.latinSquare.1"))
m6 <- lmer(y ~ trt + (1 | row) + (1 | col), ls)
out$latin.vc <- vc(m6); out$latin.trt <- tab(emmeans(m6, ~ trt)); out$latin.pairs <- ctab(pairs(emmeans(m6, ~ trt), adjust = "none"))
out$latin.trt.sat <- tab(emmeans(m6, ~ trt, lmer.df = "satterthwaite"))

# 5. Tukey on a two-way factorial (pairs of B within A, and of A), exact studentised range
set.seed(6)
f2 <- expand.grid(rep = 1:3, B = c("b1", "b2", "b3", "b4"), A = c("a1", "a2"))[, 3:1]
f2 <- f2[-c(2, 13, 14), ] # unequal n
f2$y <- r3(3 + 0.4 * as.numeric(factor(f2$B)) * as.numeric(factor(f2$A)) + rnorm(nrow(f2), 0, 0.5))
m7 <- lm(y ~ A * B, f2)
out$tukey.BbyA <- ctab(pairs(emmeans(m7, ~ B | A), adjust = "tukey"))
out$tukey.B <- ctab(pairs(emmeans(m7, ~ B), adjust = "tukey"))
data$f2 <- as.list(f2[, c("A", "B", "y")])

# 6. crossover: missingPeriod per subject on the lm3-refs.R Williams data (s09 and s18: no
#    treatment in the lost period; s14: given, value lost, so carry-over from its sequence)
cx <- as.data.frame(fromJSON("lm3-refs.json")$data$cx, stringsAsFactors = FALSE)
plan <- unique(cx[, c("sequence", "period", "treatment")])
cx$prev <- mapply(function(s, q, p) {
  if (p == 1) return("none")
  got <- cx$treatment[cx$subject == s & cx$period == p - 1]
  if (length(got)) return(got)
  if (s %in% c("s09", "s18")) return("none")
  plan$treatment[plan$sequence == q & plan$period == p - 1]
}, cx$subject, cx$sequence, cx$period)
cx$ly <- log(cx$y); cx$carryB <- as.numeric(cx$prev == "B"); cx$carryC <- as.numeric(cx$prev == "C")
cx$subject <- factor(cx$subject); cx$period <- factor(cx$period); cx$treatment <- factor(cx$treatment)
m8 <- lm(ly ~ subject + period + treatment + carryB + carryC, cx)
out$cxmix.trt <- ctab(contrast(emmeans(m8, ~ treatment), "trt.vs.ctrl", adjust = "none"))
cs <- summary(m8)$coefficients
out$cxmix.carry <- list(est = num(cs[c("carryB", "carryC"), 1]), se = num(cs[c("carryB", "carryC"), 2]))
out$cxmix.carryF <- anova(lm(ly ~ subject + period + treatment, cx), m8)$F[2]

res <- list(meta = list(R = R.version.string, emmeans = as.character(packageVersion("emmeans")), lme4 = as.character(packageVersion("lme4")),
  lmerTest = as.character(packageVersion("lmerTest")), pbkrtest = as.character(packageVersion("pbkrtest")),
  note = "Grids and contrasts in emmeans order; lmer by REML, df Kenward-Roger unless named sat (Satterthwaite)."),
  data = data, cases = out)
write(toJSON(res, digits = NA, auto_unbox = TRUE, na = "null"), "lm4-refs.json")
