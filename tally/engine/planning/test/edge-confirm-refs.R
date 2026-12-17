# engine-fix-1 job E (item 9): reference numbers for edge-confirm.test.mjs. R 4.3.3 base (stats::power.t.test).
# Run: Rscript edge-confirm-refs.R
o <- options(digits = 12)
for (pw in c(0.8, 0.9)) {
  r <- power.t.test(delta = 0.002, sd = 1, power = pw, strict = TRUE, tol = 1e-12)
  cat("delta 0.002 sd 1 power", pw, "two-sample n per side:", format(r$n, digits = 12), " whole n:", ceiling(r$n), "\n")
}
cat("power at n 5e6, delta 0.002 (strict):", format(power.t.test(n = 5e6, delta = 0.002, sd = 1, strict = TRUE)$power, digits = 10), "\n")
cat("power at whole n 3924442 and 3924441 (strict):", format(power.t.test(n = 3924442, delta = 0.002, sd = 1, strict = TRUE)$power, digits = 12),
    format(power.t.test(n = 3924441, delta = 0.002, sd = 1, strict = TRUE)$power, digits = 12), "\n")
r <- power.t.test(delta = 0.0005, sd = 1, power = 0.8, strict = TRUE, tol = 1e-12)
cat("delta 0.0005 sd 1 power 0.8 n per side:", format(r$n, digits = 12), " whole n:", ceiling(r$n), "\n")
r <- power.t.test(delta = 0.002, sd = 1, power = 0.8, strict = TRUE, type = "paired", tol = 1e-12)
cat("paired, delta 0.002, sd (of differences) 1, power 0.8 pairs:", format(r$n, digits = 12), " whole n:", ceiling(r$n), "\n")
cat("smallest change at 80% for n 5e6 per side:", format(power.t.test(n = 5e6, sd = 1, power = 0.8, strict = TRUE, tol = 1e-14)$delta, digits = 10), "\n")
# CONFIRM.md gave 3,924,441: that is power.t.test's default strict = FALSE (one tail only); both tails is strict = TRUE.
cat("default strict = FALSE n:", format(power.t.test(delta = 0.002, sd = 1, power = 0.8)$n, digits = 12), "\n")
# The whole n is settled by the power either side:
for (k in c(3924431, 3924432, 5253710, 5253711, 62790885, 62790886))
  cat("power at n", k, "delta", if (k > 6e7) 0.0005 else 0.002, ":", format(power.t.test(n = k, delta = if (k > 6e7) 0.0005 else 0.002, sd = 1, strict = TRUE)$power, digits = 14), "\n")
for (k in c(1962217, 1962218))
  cat("paired power at n", k, ":", format(power.t.test(n = k, delta = 0.002, sd = 1, strict = TRUE, type = "paired")$power, digits = 14), "\n")
