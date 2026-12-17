# References for power-6 (weighted log-rank, RMST, max-combo). MIT, Copyright (c) 2026 Daniel Brady.
# R packages run as references only (npsurvSS GPL-2, nphRCT GPL-3, survRM2 GPL-2; mvtnorm GPL-2); no code copied.
# Run: Rscript test/make_r_check4.R > test/r_check4.json   (R 4.3.3, npsurvSS 1.1.0, nphRCT 0.1.1, survRM2 1.0.4, mvtnorm 1.4.2)
suppressMessages({ library(npsurvSS); library(nphRCT); library(survRM2); library(mvtnorm); library(survival) })
out <- c()
# (1) npsurvSS power_two_arm: Fleming-Harrington weights (mean "asymptotic", var "1") and RMST difference, two-sided 0.05.
nc <- list(
 list(id="delay3", h0=c(log(2)/12), cuts=c(), hr=NULL, delay=3, HR=0.6, A=12, T=36, eta=0.005, n=400, ratio=1, tau=30),
 list(id="ph", h0=c(0.1), cuts=c(), hr=c(0.7), delay=NA, HR=NA, A=10, T=20, eta=0, n=500, ratio=1, tau=18),
 list(id="pw2", h0=c(0.08,0.05), cuts=c(6), hr=c(0.9,0.55), delay=NA, HR=NA, A=18, T=42, eta=0.01, n=300, ratio=2, tau=36),
 list(id="cross", h0=c(0.06,0.06,0.04), cuts=c(4,12), hr=c(1.3,0.7,0.6), delay=NA, HR=NA, A=6, T=30, eta=0.002, n=600, ratio=1, tau=24),
 list(id="delay6", h0=c(0.03), cuts=c(), hr=NULL, delay=6, HR=0.5, A=24, T=48, eta=0, n=250, ratio=1, tau=48))
wts <- list(c(0,1), c(1,0), c(1,1), c(0.5,0.5))
for (c in nc) {
  if (!is.na(c$delay)) { cuts <- c(c$delay); h0 <- rep(c$h0, 2); hr <- c(1, c$HR) } else { cuts <- c$cuts; h0 <- c$h0; hr <- c$hr }
  n1 <- c$n * c$ratio / (1 + c$ratio); n0 <- c$n - n1
  mk <- function(sz, h) create_arm(size=sz, accr_time=c$A, surv_interval=c(0, cuts, Inf), surv_scale=h, loss_scale=max(c$eta, 1e-12), total_time=c$T)
  a0 <- mk(n0, h0); a1 <- mk(n1, h0 * hr)
  fh <- sapply(wts, function(w) power_two_arm(a0, a1, list(test="weighted logrank", weight=sprintf("FH_p%s_q%s", w[1], w[2]), mean.approx="asymptotic", var.approx="1"), alpha=0.05, sides=2))
  rm <- power_two_arm(a0, a1, list(test="rmst difference", milestone=c$tau), alpha=0.05, sides=2)
  out <- c(out, sprintf('{"kind":"nph","id":"%s","controlHazards":[%s],"cuts":[%s],"hazardRatios":[%s],"accrual":%s,"duration":%s,"dropoutHazard":%s,"n":%s,"ratio":%s,"tau":%s,"fh":[%s],"fhPower":[%s],"rmstPower":%.12g}',
    c$id, paste(h0, collapse=","), paste(cuts, collapse=","), paste(hr, collapse=","), c$A, c$T, c$eta, c$n, c$ratio, c$tau,
    paste(sapply(wts, function(w) sprintf("[%s,%s]", w[1], w[2])), collapse=","), paste(sprintf("%.12g", fh), collapse=","), rm)) }
# (2) Statistics on seeded synthetic data sets: nphRCT::wlrt (Fleming-Harrington), survRM2::rmst2 (unadjusted difference),
# max-combo p from mvtnorm::pmvnorm with the correlation built here from the wlrt-type sums (base R, own code).
set.seed(20261119)
mcp <- function(time, event, group, W) {
  o <- order(time); time <- time[o]; event <- event[o]; group <- group[o]
  ut <- sort(unique(time[event == 1])); S <- 1; U <- rep(0, nrow(W)); V <- matrix(0, nrow(W), nrow(W))
  for (t in ut) { Y <- sum(time >= t); Y1 <- sum(time >= t & group == 1); d <- sum(time == t & event == 1); d1 <- sum(time == t & event == 1 & group == 1)
    w <- S^W[, 1] * (1 - S)^W[, 2]; hv <- if (Y > 1) d * (Y1 / Y) * (1 - Y1 / Y) * (Y - d) / (Y - 1) else 0
    U <- U + w * (d1 - d * Y1 / Y); V <- V + outer(w, w) * hv; S <- S * (1 - d / Y) }
  Z <- -U / sqrt(diag(V)); R <- cov2cor(V); zm <- max(abs(Z))
  list(Z = Z, p = 1 - as.numeric(pmvnorm(-rep(zm, length(Z)), rep(zm, length(Z)), corr = R, algorithm = GenzBretz(abseps = 1e-8, maxpts = 1e7)))) }
W4 <- rbind(c(0,0), c(0,1), c(1,0), c(1,1))
for (k in 1:4) {
  n <- c(40, 80, 120, 60)[k]; g <- rep(0:1, each = n / 2)
  x <- ifelse(g == 1, ifelse((e1 <- rexp(n, 0.1)) < 3, e1, 3 + rexp(n, 0.06)), rexp(n, 0.1))
  cens <- runif(n, 5, 25); time <- round(pmin(x, cens), if (k == 4) 0 else 3); event <- as.integer(x <= cens)
  if (k == 4) time <- pmax(time, 1)
  df <- data.frame(time = time, event = event, group = factor(g, levels = c(0, 1)))
  z <- sapply(list(c(0,0), c(0,1), c(1,0), c(1,1), c(0.5, 2)), function(w) wlrt(Surv(time, event) ~ group, df, method = "fh", rho = w[1], gamma = w[2])$z)
  tau <- min(max(time[g == 0]), max(time[g == 1]))
  r <- rmst2(time, event, g, tau = tau); u <- r$unadjusted.result
  m <- mcp(time, event, g, W4)
  out <- c(out, sprintf('{"kind":"data","id":"d%d","time":[%s],"event":[%s],"group":[%s],"fhZ":[%s],"fhW":[[0,0],[0,1],[1,0],[1,1],[0.5,2]],"tau":%.12g,"rmstDiff":%.12g,"rmstLower":%.12g,"rmstP":%.12g,"rmst":[%.12g,%.12g],"maxcomboZ":[%s],"maxcomboP":%.12g}',
    k, paste(time, collapse=","), paste(event, collapse=","), paste(g, collapse=","), paste(sprintf("%.12g", z), collapse=","),
    tau, u[1, 1], u[1, 2], u[1, 4], r$RMST.arm0$rmst[1], r$RMST.arm1$rmst[1], paste(sprintf("%.12g", m$Z), collapse=","), m$p)) }
cat("[\n", paste(out, collapse=",\n"), "\n]\n", sep="")
