# Reference values for timeweighted.mjs, arl.mjs, gauge.mjs. R 4.3.3; spc and qcc (GPL: numbers only), lme4.
# Run: R_LIBS=<lib with spc, qcc> Rscript make_refs_tw.R > refs-tw.json
suppressMessages({ library(spc); library(qcc); library(lme4); library(jsonlite) })
out <- list()
# individuals: synthetic, 20 in control (mean 10, sd 1) then 10 shifted by one sd, from a fixed seed (no book data)
set.seed(20261120)
x <- round(c(rnorm(20, 10, 1), rnorm(10, 11, 1)), 2)
set.seed(20261119)
g <- matrix(round(rnorm(20 * 4, 50, 2) + rep(c(rep(0, 12), rep(1.5, 8)), each = 4), 2), ncol = 4, byrow = TRUE)
for (case in list(list(name = "indiv", d = x, center = 10, sd = 1), list(name = "sub", d = g, center = 50, sd = 2))) {
  for (hs in c(0, 2.5)) {
    q <- qcc::cusum(case$d, center = case$center, std.dev = case$sd, decision.interval = 5, se.shift = 1, head.start = hs, plot = FALSE)
    out[[paste0("cusum_", case$name, "_hs", hs)]] <- list(data = case$d, center = case$center, sd = case$sd, headstart = hs,
      pos = as.numeric(q$pos), neg = as.numeric(q$neg))
  }
  for (p in list(c(0.2, 3), c(0.1, 2.7))) {
    q <- qcc::ewma(case$d, center = case$center, std.dev = case$sd, lambda = p[1], nsigmas = p[2], plot = FALSE)
    out[[paste0("ewma_", case$name, "_", p[1])]] <- list(data = case$d, center = case$center, sd = case$sd, lambda = p[1], L = p[2],
      y = as.numeric(q$y), lcl = as.numeric(q$limits[, 1]), ucl = as.numeric(q$limits[, 2]))
  }
}
# first upper signal of the individuals CUSUM (k 0.5, h 5): index, run length N+ and new-mean estimate mu0 + sd (k + C+/N+)
q <- qcc::cusum(x, center = 10, std.dev = 1, decision.interval = 5, se.shift = 1, plot = FALSE); pos <- as.numeric(q$pos)
i <- which(pos > 5)[1]; z0 <- max(c(0, which(pos[seq_len(i)] == 0))); nplus <- i - z0
out$cusum_indiv_signal <- if (is.na(i)) NULL else list(index = i - 1, n = nplus, mean = 10 + 1 * (0.5 + pos[i] / nplus))
out$ewma_arl_design <- list(list(lambda = 0.1, L = 2.814, arl = xewma.arl(0.1, 2.814, 0, sided = "two")),
                            list(lambda = 0.25, L = 3, arl = xewma.arl(0.25, 3, 0, sided = "two")))
ca <- list()
for (k in c(0.25, 0.5, 1)) for (h in c(3, 4, 5)) for (mu in c(0, 0.5, 1, 2)) for (hs in c(0, h / 2))
  ca[[length(ca) + 1]] <- list(k = k, h = h, shift = mu, headstart = hs,
    one = xcusum.arl(k, h, mu, hs = hs, sided = "one"), two = xcusum.arl(k, h, mu, hs = hs, sided = "two"))
out$cusum_arl <- ca
ea <- list()
for (l in c(0.05, 0.1, 0.2, 0.25, 0.5)) for (L in c(2.7, 3)) for (mu in c(0, 0.5, 1, 2))
  ea[[length(ea) + 1]] <- list(lambda = l, L = L, shift = mu, arl = xewma.arl(l, L, mu, sided = "two", limits = "fix"))
out$ewma_arl <- ea
# start off the target: spc's hs is in units of the asymptotic sd, sqrt(lambda/(2 - lambda))
eh <- list()
for (l in c(0.1, 0.25)) for (hs in c(-1, 0.3, 1.5)) for (mu in c(0, 1))
  eh[[length(eh) + 1]] <- list(lambda = l, L = 2.7, shift = mu, hs = hs, start = hs * sqrt(l / (2 - l)), arl = xewma.arl(l, 2.7, mu, hs = hs, sided = "two"))
out$ewma_arl_start <- eh
gauge <- function(seed, sdInt, sdOp) {
  set.seed(seed); p <- 10; o <- 3; r <- 3
  pe <- rnorm(p, 0, 2); oe <- rnorm(o, 0, sdOp); ie <- matrix(rnorm(p * o, 0, sdInt), p)
  d <- expand.grid(rep = 1:r, operator = paste0("O", 1:o), part = paste0("P", 1:p))
  d$value <- round(10 + pe[as.integer(d$part)] + oe[as.integer(d$operator)] + ie[cbind(as.integer(d$part), as.integer(d$operator))] + rnorm(nrow(d), 0, 0.5), 3)
  a <- summary(aov(value ~ part * operator, data = d))[[1]]
  a2 <- summary(aov(value ~ part + operator, data = d))[[1]]
  m <- lmer(value ~ 1 + (1 | part) + (1 | operator) + (1 | part:operator), data = d, REML = TRUE)
  vc <- as.data.frame(VarCorr(m)); m2 <- lmer(value ~ 1 + (1 | part) + (1 | operator), data = d, REML = TRUE); vc2 <- as.data.frame(VarCorr(m2))
  list(parts = as.character(d$part), operators = as.character(d$operator), values = d$value,
       full = list(df = a$Df, ss = a$`Sum Sq`, ms = a$`Mean Sq`, aovF = a$`F value`, aovP = a$`Pr(>F)`,
                   randomP = c(pf(a$`Mean Sq`[1] / a$`Mean Sq`[3], a$Df[1], a$Df[3], lower.tail = FALSE),
                               pf(a$`Mean Sq`[2] / a$`Mean Sq`[3], a$Df[2], a$Df[3], lower.tail = FALSE))),
       reduced = list(df = a2$Df, ss = a2$`Sum Sq`, ms = a2$`Mean Sq`, F = a2$`F value`, P = a2$`Pr(>F)`),
       reml_full = setNames(as.list(vc$vcov), vc$grp), reml_reduced = setNames(as.list(vc2$vcov), vc2$grp),
       singular_full = isSingular(m), singular_reduced = isSingular(m2))
}
out$gauge_int <- gauge(11, 0.8, 0.6)
out$gauge_noint <- gauge(12, 0, 0.6)
# negative operator component: first seed from 13 whose operator mean square is below the interaction mean square
seed <- 13; repeat { gn <- gauge(seed, 0.4, 0); if (gn$full$ms[2] < gn$full$ms[3]) break; seed <- seed + 1 }
gn$seed <- seed; out$gauge_neg <- gn
cat(toJSON(list(source = "make_refs_tw.R", R = R.version.string, spc = as.character(packageVersion("spc")),
  qcc = as.character(packageVersion("qcc")), lme4 = as.character(packageVersion("lme4")), cases = out), digits = NA, auto_unbox = TRUE))
