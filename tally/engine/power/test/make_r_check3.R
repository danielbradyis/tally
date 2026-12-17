# References for power-5 (kappa with more categories or raters; non-proportional hazards log-rank). MIT, Copyright (c) 2026 Daniel Brady.
# R packages run as references only (kappaSize GPL >= 2, npsurvSS GPL-2); no code copied.
# Run: R_LIBS=<lib> Rscript test/make_r_check3.R > test/r_check3.json   (R 4.3.3, kappaSize 1.2, npsurvSS 1.1.0)
suppressMessages({ library(kappaSize); library(npsurvSS) })
out <- c()
kc <- list(
 list("B",0.4,0.6,c(0.3),2), list("B",0.4,0.6,c(0.3),3), list("B",0.2,0.5,c(0.4),4), list("B",0.4,0.7,c(0.2),6), list("B",0.1,0.3,c(0.15),5),
 list("3",0.4,0.6,c(0.2,0.3,0.5),2), list("3",0.1,0.4,c(0.3,0.6,0.1),2), list("4",0.4,0.6,c(0.1,0.2,0.3,0.4),2), list("5",0.4,0.6,c(0.1,0.1,0.2,0.3,0.3),2),
 list("3",0.4,0.6,c(0.2,0.3,0.5),3), list("4",0.2,0.4,c(0.25,0.25,0.25,0.25),6))
for (c in kc) { f <- switch(c[[1]], B=PowerBinary, "3"=Power3Cats, "4"=Power4Cats, "5"=Power5Cats)
  p <- if (c[[1]] == "B") c(c[[4]], 1 - c[[4]]) else c[[4]]
  r <- suppressWarnings(f(c[[2]], c[[3]], if (c[[1]] == "B") c[[4]] else c[[4]], c[[5]], 0.05, 0.8))
  out <- c(out, sprintf('{"kind":"kappa","kappa0":%s,"kappa1":%s,"props":[%s],"raters":%d,"N":%.10g}', c[[2]], c[[3]], paste(p, collapse=","), c[[5]], r$N)) }
# Log-rank power, piecewise exponential: npsurvSS power_two_arm, weighted log-rank weight 1, mean "asymptotic", var "1", two-sided 0.05.
nc <- list(
 list(id="delay3", h0=c(log(2)/12), cuts=c(), hr=NULL, delay=3, HR=0.6, A=12, T=36, eta=0.005, n=400, ratio=1),
 list(id="ph", h0=c(0.1), cuts=c(), hr=c(0.7), delay=NA, HR=NA, A=10, T=20, eta=0, n=500, ratio=1),
 list(id="pw2", h0=c(0.08,0.05), cuts=c(6), hr=c(0.9,0.55), delay=NA, HR=NA, A=18, T=42, eta=0.01, n=300, ratio=2),
 list(id="cross", h0=c(0.06,0.06,0.04), cuts=c(4,12), hr=c(1.3,0.7,0.6), delay=NA, HR=NA, A=6, T=30, eta=0.002, n=600, ratio=1),
 list(id="delay6", h0=c(0.03), cuts=c(), hr=NULL, delay=6, HR=0.5, A=24, T=48, eta=0, n=250, ratio=1))
for (c in nc) {
  if (!is.na(c$delay)) { cuts <- c(c$delay); h0 <- rep(c$h0, 2); hr <- c(1, c$HR) } else { cuts <- c$cuts; h0 <- c$h0; hr <- c$hr }
  n1 <- c$n * c$ratio / (1 + c$ratio); n0 <- c$n - n1
  mk <- function(sz, h) create_arm(size=sz, accr_time=c$A, surv_interval=c(0, cuts, Inf), surv_scale=h, loss_scale=max(c$eta, 1e-12), total_time=c$T)
  a0 <- mk(n0, h0); a1 <- mk(n1, h0 * hr)
  pw <- function(m, v) power_two_arm(a0, a1, list(test="weighted logrank", weight="1", mean.approx=m, var.approx=v), alpha=0.05, sides=2)
  ev <- exp_events(a0) + exp_events(a1)
  out <- c(out, sprintf('{"kind":"nph","id":"%s","controlHazards":[%s],"cuts":[%s],"hazardRatios":[%s],"accrual":%s,"duration":%s,"dropoutHazard":%s,"n":%s,"ratio":%s,"asymptotic":%.12g,"schoenfeld":%.12g,"events":%.12g}',
    c$id, paste(h0, collapse=","), paste(cuts, collapse=","), paste(hr, collapse=","), c$A, c$T, c$eta, c$n, c$ratio, pw("asymptotic","1"), pw("generalized schoenfeld","1"), ev)) }
cat("[\n", paste(out, collapse=",\n"), "\n]\n", sep="")
