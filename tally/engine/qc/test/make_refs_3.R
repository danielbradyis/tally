# Reference values for qc part 2 (short-run, multi-vari, out-of-trend, dissolution, content uniformity, proficiency).
# Dev only. Plain R 4.3.3 (base stats: lm, predict, qt, qchisq, qnorm); no qcc, no GPL package is loaded.
# Run: Rscript make_refs_3.R > refs-qc-3.json   Inputs are constructed by hand (fixed numbers), so no seed is needed.
library(jsonlite)
out <- list()
d2 <- 2/sqrt(pi)
d3 <- sqrt(2 - 4/pi)

# 1. short run
x <- c(10.2,10.5,10.1,10.4,10.3,10.6,25.3,25.9,25.1,25.8,25.2,25.7,10.0,10.4,10.2,10.7,10.3,10.5,25.6,25.0,25.4,25.9,25.3,25.5)
pr <- rep(c("A","B","A","B"), each = 6)
nom <- c(A = 10.3, B = 25.5)
dev <- x - nom[pr]
mrd <- abs(diff(dev)); sg <- mean(mrd)/d2
sigp <- sapply(c("A","B"), function(p) { v <- x[pr == p]; mean(abs(diff(v)))/d2 })
z <- (x - nom[pr]) / sigp[pr]; mrz <- abs(diff(z))
zdef <- (x - tapply(x, pr, mean)[pr]) / sigp[pr]
out$shortrun <- list(x = x, products = pr, nominals = as.list(nom),
  dev = unname(dev), dev_center = mean(dev), dev_sigma = sg, dev_lcl = mean(dev) - 3*sg, dev_ucl = mean(dev) + 3*sg,
  dev_mr_center = mean(mrd), dev_mr_ucl = mean(mrd) + 3*d3*sg, sigma_by_product = as.list(sigp),
  z = unname(z), mr_z = mrz, z_default_nominal = unname(zdef),
  mr_z_center = d2, mr_z_ucl = d2 + 3*d3)

# 2. multi-vari: time (2) x piece (3) x position (4), 24 values; plus replicate version
y <- c(5.1,5.3,5.0,5.4, 5.6,5.5,5.9,5.2, 5.0,5.2,5.1,5.3,  6.0,6.4,6.1,6.2, 5.9,6.6,6.0,6.3, 6.1,6.0,6.5,6.2)
tm <- rep(c("t1","t2"), each = 12); pc <- rep(rep(c("p1","p2","p3"), each = 4), 2); po <- rep(1:4, 6)
cellmean <- function(keys) tapply(y, keys, mean)
m1 <- cellmean(tm)
m2 <- cellmean(paste(tm, pc)); par2 <- sub(" .*", "", names(m2))
m3 <- cellmean(paste(tm, pc, po)); par3 <- sub(" [^ ]*$", "", names(m3))
rng <- function(v) max(v) - min(v)
f1 <- rng(m1); s2 <- tapply(m2, par2, rng); s3 <- tapply(m3, par3, rng)
out$multivari <- list(y = y, factors = list(tm, pc, as.character(po)),
  grand = mean(y), level1_means = as.list(m1), family_spread = c(f1, mean(s2), mean(s3)), family_max = c(f1, max(s2), max(s3)))
# replicate: factors time, piece with 2 readings per cell
y2 <- c(5.0,5.3, 5.6,5.5, 6.0,6.4, 5.9,6.7); t2 <- rep(c("a","b"), each = 4); p2 <- rep(c("p","q","p","q"), each = 2)
mm <- tapply(y2, paste(t2, p2), mean); rr <- tapply(y2, paste(t2, p2), rng)
out$multivari_rep <- list(y = y2, factors = list(t2, p2), fam = c(rng(tapply(y2, t2, mean)), mean(tapply(mm, c("a","a","b","b"), rng)), mean(rr)), max_rep = max(rr))

# 3. out of trend
tt <- c(0,3,6,9,12,18, 0,3,6,9,12,18, 0,3,6,9,12,18); yy <- c(99.8,99.1,98.9,98.2,97.9,96.8, 100.2,99.6,99.0,98.7,98.0,97.2, 99.5,99.0,98.4,98.1,97.6,96.9)
fit <- lm(yy ~ tt); nt <- c(6, 12, 24); ny <- c(98.9, 96.0, 94.0)
pp <- predict(fit, data.frame(tt = nt), interval = "prediction", level = 0.95)
out$oot_regression <- list(time = tt, y = yy, newTime = nt, newY = ny, intercept = unname(coef(fit)[1]), slope = unname(coef(fit)[2]),
  s = summary(fit)$sigma, fit = unname(pp[,"fit"]), lo = unname(pp[,"lwr"]), hi = unname(pp[,"upr"]), flag = ny < pp[,"lwr"] | ny > pp[,"upr"])
h <- c(98.1,98.4,97.9,98.8,98.2,98.0,98.6,98.3,98.5,97.8); n <- length(h); nu <- n - 1
for (cfg in list(c(0.99, 0.95), c(0.95, 0.90))) {
  k <- qnorm((1+cfg[1])/2) * sqrt(nu*(1+1/n) / qchisq(1-cfg[2], nu))
  out[[paste0("oot_timepoint_", cfg[1])]] <- list(history = h, coverage = cfg[1], confidence = cfg[2], newValues = c(98.2, 96.5, 99.9), mean = mean(h), sd = sd(h), k = k, lo = mean(h) - k*sd(h), hi = mean(h) + k*sd(h))
}
bt <- list(c(0,3,6,9,12), c(0,3,6,9,12), c(0,3,6,9,12), c(0,3,6,9,12))
by <- list(c(99.8,99.2,98.7,98.3,97.6), c(100.1,99.4,98.9,98.5,98.0), c(99.6,98.8,98.5,97.7,97.4), c(99.9,99.3,98.6,98.0,97.7))
sl <- mapply(function(a, b) unname(coef(lm(b ~ a))[2]), bt, by)
nb <- list(time = c(0,3,6,9,12), y = c(99.7,98.1,96.5,94.9,93.3)); nsl <- unname(coef(lm(nb$y ~ nb$time))[2])
tc <- qt(0.975, length(sl) - 1); w <- tc * sd(sl) * sqrt(1 + 1/length(sl))
out$oot_slope <- list(batches = Map(function(a, b) list(time = a, y = b), bt, by), newBatch = nb, slopes = sl, mean = mean(sl), sd = sd(sl), lo = mean(sl) - w, hi = mean(sl) + w, newSlope = nsl, flag = nsl < mean(sl) - w | nsl > mean(sl) + w)

# 4. dissolution: 12 units x 6 points; variation about a mean profile with fixed offsets
tpts <- c(10, 15, 20, 30, 45, 60)
mref <- c(35, 52, 66, 80, 92, 96); mtst <- c(31, 47, 62, 77, 90, 95)
off <- c(-3,2,1,-2,3,-1,0,2,-2,1,-1,2) ; sc <- c(1.0, 0.8, 0.6, 0.4, 0.2, 0.1)
Rm <- sapply(1:6, function(j) mref[j] + off * sc[j] * 1.0); Tm <- sapply(1:6, function(j) mtst[j] + rev(off) * sc[j] * 0.8)
f12 <- function(R, T, idx) { r <- colMeans(R)[idx]; t <- colMeans(T)[idx]; c(f1 = 100*sum(abs(r - t))/sum(r), f2 = 50*log10(100/sqrt(1 + mean((r - t)^2)))) }
cvs <- function(M) 100 * apply(M, 2, sd) / colMeans(M)
a <- f12(Rm, Tm, 1:6)
out$dissolution <- list(ref = unname(split(Rm, row(Rm))), test = unname(split(Tm, row(Tm))), f1_all = a[["f1"]], f2_all = a[["f2"]], cv_ref = cvs(Rm), cv_test = cvs(Tm),
  mean_ref = colMeans(Rm), mean_test = colMeans(Tm))
# truncated at the first point where both means >= 85: index 5
b <- f12(Rm, Tm, 1:5); out$dissolution$f1_trunc = b[["f1"]]; out$dissolution$f2_trunc = b[["f2"]]
# a case with large CV at the first point (refusal)
Rm2 <- Rm; Rm2[,1] <- c(20,50,30,45,25,40,22,48,28,42,35,38); out$dissolution_cv <- list(ref = unname(split(Rm2, row(Rm2))), test = unname(split(Tm, row(Tm))), cv_ref1 = cvs(Rm2)[1], f2_unchecked = f12(Rm2, Tm, 1:6)[["f2"]])
out$dissolution$f2_identical <- 100

# 5. content uniformity
av <- function(v, k, T = 100) { xb <- mean(v); M <- if (xb < 98.5) 98.5 else if (T <= 101.5) { if (xb <= 101.5) xb else 101.5 } else { if (xb <= T) xb else T }; c(M = M, AV = abs(M - xb) + k*sd(v)) }
s1a <- c(99.1,100.4,98.7,101.2,100.8,99.5,100.1,98.9,101.0,99.7)
s1b <- c(97.2,95.8,99.1,96.5,100.3,94.9,98.2,97.7,96.1,98.8)
ex <- c(98.1,96.9,99.4,97.3,98.8,95.6,99.0,97.1,98.5,96.4,98.9,97.8,99.2,96.7,98.3,97.0,98.6,95.9,99.3,97.4)
s1c <- c(104.1,103.6,105.2,102.9,104.8,103.3,105.6,104.2,103.0,104.5)
s1d <- 100 + 2.2*(c(96.0,99.0,101.0,94.0,100.0,97.0,92.0,102.0,98.0,95.0) - 100)
exd <- 100 + 0.5*(c(99,97,101,96,98,100,93,99,102,95,97,98,96,100,99,94,101,98,97,96) - 100)
exg <- c(exd[1:19], 70)
cu <- function(s1, e = NULL, T = 100) { r <- list(s1 = s1, T = T, ex = e, mean1 = mean(s1), sd1 = sd(s1), M1 = av(s1,2.4,T)[["M"]], AV1 = av(s1,2.4,T)[["AV"]])
  if (!is.null(e)) { all <- c(s1, e); r$mean2 = mean(all); r$sd2 = sd(all); r$M2 = av(all,2.0,T)[["M"]]; r$AV2 = av(all,2.0,T)[["AV"]]; r$out2 = sum(all < 0.75*r$M2 | all > 1.25*r$M2) }
  r }
out$cu <- list(a = cu(s1a), b = cu(s1b, ex), c = cu(s1c), d = cu(s1d, exd), g = cu(s1d, exg), e_T105 = cu(s1c, NULL, 105), f_T105 = cu(c(105.5,106.2,104.8,105.1,106.0,105.3,104.6,105.9,105.2,105.7), NULL, 105))

# 6. proficiency
xpt <- 10.00; spt <- 0.50; upt <- 0.20; Upt <- 0.40
P <- data.frame(id = c("L1","L2","L3","L4","L5"), x = c(10.10, 10.95, 9.30, 11.60, 10.00), u = c(0.10,0.30,0.25,0.20,0.15), U = c(0.20,0.60,0.50,0.40,0.30))
out$pt <- list(xpt = xpt, spt = spt, uPt = upt, UPt = Upt, participants = P, z = (P$x - xpt)/spt, zprime = (P$x - xpt)/sqrt(spt^2 + upt^2), zeta = (P$x - xpt)/sqrt(P$u^2 + upt^2), en = (P$x - xpt)/sqrt(P$U^2 + Upt^2), rule_zprime = upt > 0.3*spt)
out$pt_small <- list(uPt = 0.10, rule_zprime = 0.10 > 0.3*spt, z = (P$x - xpt)/spt)
cat(toJSON(list(made_by = R.version.string, cases = out), digits = NA, auto_unbox = TRUE, pretty = TRUE))
