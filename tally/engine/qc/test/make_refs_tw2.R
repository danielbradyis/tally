# Reference values for qc part 4: Phase II CUSUM/EWMA (qcc newdata), one-sided and exact-limit EWMA ARL (spc),
# run-rule ARL (independent R chains for single rules and simulation for the full sets), gauge R&R REML (lme4) and
# nested ANOVA (aov). R 4.3.3; qcc, spc (GPL: numbers only), lme4.
# Run: R_LIBS=<lib with spc, qcc> Rscript make_refs_tw2.R > refs-tw2.json   (about 3 minutes)
suppressMessages({ library(spc); library(qcc); library(lme4); library(jsonlite) })
out <- list()
set.seed(20261120)
p1 <- matrix(round(rnorm(20 * 5, 74, 0.01), 4), ncol = 5, byrow = TRUE)
p2 <- matrix(round(rnorm(15 * 5, 74.006, 0.01), 4), ncol = 5, byrow = TRUE)
i1 <- round(rnorm(25, 10, 1), 2); i2 <- round(rnorm(20, 10.8, 1), 2)
for (cs in list(list(name = "sub", a = p1, b = p2), list(name = "indiv", a = i1, b = i2))) {
  q <- qcc::cusum(cs$a, newdata = cs$b, decision.interval = 5, se.shift = 1, plot = FALSE)
  e <- qcc::ewma(cs$a, newdata = cs$b, lambda = 0.2, nsigmas = 3, plot = FALSE)
  qf <- qcc::cusum(cs$b, center = q$center, std.dev = q$std.dev, decision.interval = 5, se.shift = 1, plot = FALSE)
  ef <- qcc::ewma(cs$b, center = e$center, std.dev = e$std.dev, lambda = 0.2, nsigmas = 3, plot = FALSE)
  out[[paste0("phase2_", cs$name)]] <- list(phase1 = cs$a, newdata = cs$b, center = q$center, sd = q$std.dev,
    carry = list(pos = as.numeric(q$pos), neg = as.numeric(q$neg), y = as.numeric(e$y), lcl = as.numeric(e$limits[, 1]), ucl = as.numeric(e$limits[, 2])),
    fresh = list(pos = as.numeric(qf$pos), neg = as.numeric(qf$neg), y = as.numeric(ef$y), lcl = as.numeric(ef$limits[, 1]), ucl = as.numeric(ef$limits[, 2])))
}
# one-sided EWMA ARL: spc's cE, zr and hs are in units of the asymptotic sd sqrt(l/(2 - l)); the engine's reflect and
# start are in point-sd units, so reflect = zr sqrt(l/(2 - l))
eo <- list()
for (l in c(0.05, 0.1, 0.2, 0.5)) for (cE in c(2.5, 3)) for (zr in c(0, -0.5, -2)) for (mu in c(0, 0.5, 1, 2))
  eo[[length(eo) + 1]] <- list(lambda = l, L = cE, shift = mu, reflect = zr * sqrt(l / (2 - l)), arl = xewma.arl(l, cE, mu, zr = zr, sided = "one", r = 100))
for (l in c(0.1, 0.25)) for (hs in c(0.5, 1.5)) for (mu in c(0, 1))
  eo[[length(eo) + 1]] <- list(lambda = l, L = 2.8, shift = mu, reflect = 0, start = hs * sqrt(l / (2 - l)), arl = xewma.arl(l, 2.8, mu, hs = hs, sided = "one", r = 100))
out$ewma_one_arl <- eo
ev <- list()
for (l in c(0.05, 0.1, 0.2, 0.5)) for (L in c(2.7, 3)) for (mu in c(0, 0.5, 1, 2))
  ev[[length(ev) + 1]] <- list(lambda = l, L = L, shift = mu, arl = xewma.arl(l, L, mu, sided = "two", limits = "vacl", r = 60))
out$ewma_vacl_arl <- ev
# run rules, single rules with rule 1: an independent chain per rule, written separately from the engine.
# P1: classes of a point; signal also when |z| > 3.
cls <- function(mu, cut) c(plus = pnorm(3 - mu) - pnorm(cut - mu), minus = pnorm(-cut - mu) - pnorm(-3 - mu))
kofm <- function(mu, cut, k, m) { # k of m beyond cut, same side; state = last m-1 classes (0 none, 1 plus, 2 minus)
  pr <- cls(mu, cut); p0 <- 1 - sum(pr) - (1 - pnorm(3 - mu)) - pnorm(-3 - mu)
  pz <- c(p0, pr[["plus"]], pr[["minus"]])
  states <- list(integer(0)); key <- function(s) paste(s, collapse = ""); idx <- list(); idx[[key(integer(0))]] <- 1
  trans <- list(); i <- 1
  while (i <= length(states)) {
    s <- states[[i]]; row <- numeric(0)
    for (c in 0:2) {
      h <- c(s, c)
      if (c > 0 && sum(tail(h, m) == c) >= k) next
      nh <- tail(h, m - 1); kk <- key(nh)
      if (is.null(idx[[kk]])) { states[[length(states) + 1]] <- nh; idx[[kk]] <- length(states) }
      row <- rbind(row, c(idx[[kk]], pz[c + 1]))
    }
    trans[[i]] <- row; i <- i + 1
  }
  n <- length(states); R <- matrix(0, n, n)
  for (j in 1:n) for (t in seq_len(nrow(trans[[j]]))) R[j, trans[[j]][t, 1]] <- R[j, trans[[j]][t, 1]] + trans[[j]][t, 2]
  solve(diag(n) - R, rep(1, n))[1]
}
runlen <- function(mu, len) { # len in a row on one side; state (side, run)
  pp <- pnorm(3 - mu) - pnorm(-mu); pm <- pnorm(-mu) - pnorm(-3 - mu); n <- 1 + 2 * (len - 1); R <- matrix(0, n, n)
  st <- function(side, r) if (side > 0) 1 + r else len + r # 2..len plus, len+1..2len-1 minus
  for (j in 1:n) {
    side <- if (j == 1) 0 else if (j <= len) 1 else -1; r <- if (j == 1) 0 else if (side > 0) j - 1 else j - len
    if (!(side > 0 && r == len - 1)) R[j, st(1, if (side > 0) r + 1 else 1)] <- pp
    if (!(side < 0 && r == len - 1)) R[j, st(-1, if (side < 0) r + 1 else 1)] <- pm
  }
  solve(diag(n) - R, rep(1, n))[1]
}
rr <- list()
for (mu in c(0, 0.5, 1, 2)) rr[[length(rr) + 1]] <- list(shift = mu, we12 = kofm(mu, 2, 2, 3), we13 = kofm(mu, 1, 4, 5),
  we14 = runlen(mu, 8), n12 = runlen(mu, 9), w22 = kofm(mu, 2, 2, 2), w41 = kofm(mu, 1, 4, 4), w10 = runlen(mu, 10))
out$runs_single <- rr
# full rule sets by simulation (restart after each signal); a separate R implementation of the rule definitions
sim <- function(mu, set, npts, seed) {
  set.seed(seed); z <- rnorm(npts, mu); rl <- numeric(0); start <- 1; h <- numeric(0)
  for (t in seq_len(npts)) {
    h <- c(h, z[t]); if (length(h) > 10) h <- tail(h, 10); n <- length(h); x <- h[n]
    sg <- abs(x) > 3
    kk <- function(k, m, c) { if (n < m) return(FALSE); w <- tail(h, m); (sum(w > c) >= k && x > c) || (sum(w < -c) >= k && x < -c) }
    rn <- function(l) n >= l && (all(tail(h, l) > 0) || all(tail(h, l) < 0))
    if (set == "we") sg <- sg || kk(2, 3, 2) || kk(4, 5, 1) || rn(8)
    if (set == "wg") sg <- sg || kk(2, 2, 2) || (n >= 2 && ((x > 2 && h[n - 1] < -2) || (x < -2 && h[n - 1] > 2))) || kk(4, 4, 1) || rn(10)
    if (sg) { rl <- c(rl, t - start + 1); start <- t + 1; h <- numeric(0) }
  }
  list(shift = mu, mean = mean(rl), se = sd(rl) / sqrt(length(rl)), runs = length(rl), points = npts, seed = seed)
}
out$runs_sim <- list(sim(0, "we", 4e6, 1), sim(1, "we", 1e6, 2), sim(0, "wg", 4e6, 3), sim(1, "wg", 1e6, 4))
# gauge R&R: unbalanced crossed and nested (lme4 REML), balanced nested (aov)
set.seed(31)
mk <- function(p, o, r, sdp, sdo, sdi, sde) {
  pe <- rnorm(p, 0, sdp); oe <- rnorm(o, 0, sdo); ie <- matrix(rnorm(p * o, 0, sdi), p)
  d <- expand.grid(rep = 1:r, operator = paste0("O", 1:o), part = paste0("P", 1:p))
  d$value <- round(10 + pe[as.integer(d$part)] + oe[as.integer(d$operator)] + ie[cbind(as.integer(d$part), as.integer(d$operator))] + rnorm(nrow(d), 0, sde), 3)
  d
}
d <- mk(10, 3, 3, 2, 0.6, 0.5, 0.5); d <- d[-c(2, 11, 12, 40, 41, 77), ]
m <- lmer(value ~ 1 + (1 | part) + (1 | operator) + (1 | part:operator), data = d, REML = TRUE, control = lmerControl(optimizer = "bobyqa", optCtrl = list(rhobeg = 1e-2, rhoend = 1e-12)))
vc <- as.data.frame(VarCorr(m))
out$gauge_unbal_crossed <- list(parts = as.character(d$part), operators = as.character(d$operator), values = d$value, reml = setNames(as.list(vc$vcov), vc$grp), singular = isSingular(m))
dn <- mk(5, 3, 2, 2, 0.6, 0, 0.4); dn$part <- paste0(dn$operator, dn$part)
dn$value <- dn$value + rep(rnorm(15, 0, 1), each = 2) # parts differ per operator
an <- summary(aov(value ~ operator / part, data = transform(dn, operator = factor(operator), part = factor(part))))[[1]]
out$gauge_nested <- list(parts = as.character(dn$part), operators = as.character(dn$operator), values = dn$value, df = an$Df, ss = an$`Sum Sq`, ms = an$`Mean Sq`)
dn2 <- dn[-c(3, 18, 19), ]
m2 <- lmer(value ~ 1 + (1 | operator) + (1 | operator:part), data = dn2, REML = TRUE, control = lmerControl(optimizer = "bobyqa", optCtrl = list(rhobeg = 1e-2, rhoend = 1e-12)))
vc2 <- as.data.frame(VarCorr(m2))
out$gauge_unbal_nested <- list(parts = as.character(dn2$part), operators = as.character(dn2$operator), values = dn2$value, reml = setNames(as.list(vc2$vcov), vc2$grp), singular = isSingular(m2))
cat(toJSON(list(source = "make_refs_tw2.R", R = R.version.string, spc = as.character(packageVersion("spc")),
  qcc = as.character(packageVersion("qcc")), lme4 = as.character(packageVersion("lme4")), cases = out), digits = NA, auto_unbox = TRUE))
