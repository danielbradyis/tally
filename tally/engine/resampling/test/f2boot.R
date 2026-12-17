# R references for f2boot.mjs (run in test/): Rscript f2boot.R <indices.json>   (indices.json from: node f2boot-dump.mjs)
# R 4.3.3, boot 1.3-30, bootf2 0.4.1 (GPL >= 3: run as a reference only, no code copied), jsonlite. Writes refs-f2boot-r.json.
# Part 1, same resamples: the engine's row numbers are read; f2 of every resample, the pooled ("nt+nr") jackknife and
#   the point estimates are recomputed in base R, and boot::boot.ci (norm.inter quantiles, BCa from L) gives the limits.
# Part 2, bootf2 itself (its own resamples, seed 306, 10,000): est.f2, exp.f2 and bc.f2 on the data, and the percentile
#   ("boot") and BCa (jackknife nt+nr) limits of est.f2, with a Monte Carlo tolerance from both resample sets.
#   bootf2 truncates at 85% inside every resample (regulation FDA, both.TR.85); the engine truncates once, on the data.
suppressMessages({ library(boot); library(jsonlite); library(bootf2, lib.loc = c(.libPaths(), "~/Rlib")) })
args <- commandArgs(TRUE); d <- fromJSON("f2-data.json"); idx <- fromJSON(args[1], simplifyMatrix = TRUE)
f2 <- function(a, b) 50 * log10(100 / sqrt(1 + mean((a - b)^2)))
qse <- function(t, p) { R <- length(t); s <- sort(t); h <- 0.01   # SE of the p-quantile: sparsity by a 2h difference
  (quantile(s, min(p + h, 1), names = FALSE) - quantile(s, max(p - h, 0), names = FALSE)) / (2 * h) * sqrt(p * (1 - p) / R) }
out <- list(made_by = paste0("R ", R.version$major, ".", R.version$minor, ", boot ", packageVersion("boot"), ", bootf2 ",
  packageVersion("bootf2", lib.loc = c(.libPaths(), "~/Rlib")), " (test/f2boot.R)"), level = 0.90, cases = list())
for (id in names(d$cases)) {
  cs <- d$cases[[id]]; ref <- as.matrix(cs$ref); tst <- as.matrix(cs$test); nR <- nrow(ref); nT <- nrow(tst)
  P <- idx[[id]]$P; I <- idx[[id]]$idx + 1; rows <- rbind(ref, tst)[, 1:P, drop = FALSE]
  st <- function(r) f2(colMeans(rows[r[r <= nR], , drop = FALSE]), colMeans(rows[r[r > nR], , drop = FALSE]))
  t0 <- st(1:(nR + nT)); tt <- apply(I, 1, st)
  jk <- sapply(1:(nR + nT), function(k) st(setdiff(1:(nR + nT), k)))
  L <- (nR + nT - 1) * (mean(jk) - jk)                       # jackknife influence values (D&H eq. 2.21)
  bo <- boot(1:(nR + nT), function(x, i) 0, R = 2); bo$t0 <- t0; bo$t <- matrix(tt); bo$R <- length(tt)
  ci <- boot.ci(bo, conf = 0.90, type = c("perc", "bca"), L = L)
  mr <- colMeans(ref)[1:P]; mt <- colMeans(tst)[1:P]; sq <- sum((mr - mt)^2)
  vt <- sum(apply(ref[, 1:P, drop = FALSE], 2, var) / nR + apply(tst[, 1:P, drop = FALSE], 2, var) / nT)
  same <- list(pointsUsed = P, f2 = t0, f2Expected = 50 * log10(100 / sqrt(1 + (sq + vt) / P)),
    f2BiasCorrected = if (sq > vt) 50 * log10(100 / sqrt(1 + (sq - vt) / P)) else NA, se = sd(tt),
    acceleration = sum(L^3) / (6 * sum(L^2)^1.5), percentile = ci$percent[4:5], bca = ci$bca[4:5])
  # Part 2: bootf2 (data frames with time first, units as columns)
  # Same method: only the engine's P points, each time point shifted by the same amount in both products so that no
  # mean reaches 85% (f2 depends on differences only, so every f2 is unchanged and bootf2 never truncates).
  mk <- function(m, j = 1:P, sh = 0) data.frame(time = d$times[j], t(sweep(m[, j, drop = FALSE], 2, sh)))
  sh <- pmax(0, apply(rbind(ref, tst)[, 1:P, drop = FALSE], 2, max) - 80)
  run <- function(te, re, tr85) suppressWarnings(bootf2(te, re, n.boots = 10000L, seed = 306L, regulation = "FDA",
    both.TR.85 = tr85, alpha = 0.05, min.points = 1L, digits = 12L, print.report = FALSE, f2.type = "all",
    ci.type = "all", quantile.type = "boot", jackknife.type = "nt+nr"))
  b <- run(mk(tst, sh = sh), mk(ref, sh = sh), FALSE)
  nat <- run(mk(tst, 1:ncol(tst)), mk(ref, 1:ncol(ref)), isTRUE(cs$truncateAt85))   # bootf2's own rule, information only
  g <- function(f, type) unlist(b$boot.ci[b$boot.ci$f2.type == f & b$boot.ci$ci.type == type, c("ci.lower", "ci.upper")])
  # point estimate from bootf2's Normal interval (D&H): centre = f2S - bias = 2 f2S - mean(f2*)
  pt <- function(f) { nm <- g(f, "Normal"); (mean(nm) + mean(b$boot.f2[[f]], na.rm = TRUE)) / 2 }
  bt <- b$boot.f2$est.f2; perc <- g("est.f2", "Percentile (boot)"); bca <- g("est.f2", "BCa (jackknife, nt+nr)")
  tolq <- function(p) 4 * sqrt(qse(bt, p)^2 + qse(tt, p)^2)
  z0 <- qnorm(mean(tt < t0)); a <- same$acceleration; zz <- qnorm(c(0.05, 0.95)); lv <- pnorm(z0 + (z0 + zz) / (1 - a * (z0 + zz)))
  pkg <- list(f2 = pt("est.f2"), f2Expected = pt("exp.f2"), f2BiasCorrected = if (any(is.na(g("bc.f2", "Normal")))) NA else pt("bc.f2"),
    percentile = unname(perc), percentileTol = c(tolq(0.05), tolq(0.95)),
    bca = unname(bca), bcaTol = 2 * c(tolq(lv[1]), tolq(lv[2])),   # x2: z0 is Monte Carlo in each run (a is the deterministic jackknife)
    pointsPerResample = range(b$boot.f2$f2.tp), shift = sh,
    native = list(rule = if (isTRUE(cs$truncateAt85)) "FDA both.TR.85 per resample" else "FDA (either product) per resample",
      pointsPerResample = range(nat$boot.f2$f2.tp),
      percentile = unname(unlist(nat$boot.ci[nat$boot.ci$f2.type == "est.f2" & nat$boot.ci$ci.type == "Percentile (boot)", c("ci.lower", "ci.upper")])),
      bca = unname(unlist(nat$boot.ci[nat$boot.ci$f2.type == "est.f2" & nat$boot.ci$ci.type == "BCa (jackknife, nt+nr)", c("ci.lower", "ci.upper")]))))
  out$cases[[id]] <- list(sameResamples = same, bootf2 = pkg)
  cat(id, P, t0, "| boot.ci", ci$percent[4:5], ci$bca[4:5], "| bootf2", pkg$f2, pkg$f2Expected, perc, bca, "\n")
}
write_json(out, "refs-f2boot-r.json", digits = NA, auto_unbox = TRUE, pretty = TRUE, na = "null")
