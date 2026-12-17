# did-9: independent R check of the Webb band path (R did 2.5.1 has no Webb option). Reads webb-band-input.json from
# webb-band-export.mjs (same influence functions and draws) and computes Tally's type-7 version of did's mboot
# (bres = W %*% inf / n; sigma = IQR / (qnorm(.75) - qnorm(.25)); crit = quantile(max |bres| / sigma, 0.95), type 7);
# it also prints mboot's own type-1 quantiles (did mboot.R), which differ by Monte Carlo-sized amounts.
# Not yet run: the session that wrote it had no R. Run: Rscript webb-band.R (needs jsonlite).
x <- jsonlite::fromJSON("webb-band-input.json", simplifyVector = FALSE)
for (case in x) {
  inf <- do.call(rbind, lapply(case$inf, unlist))            # K x n
  W <- do.call(rbind, lapply(case$W, unlist))                # draws x n
  bres <- W %*% t(inf) / case$n                              # draws x K
  critOf <- function(type) {
    sig <- apply(bres, 2, function(b) (quantile(b, .75, type = type) - quantile(b, .25, type = type)) / (qnorm(.75) - qnorm(.25)))
    keep <- sig > sqrt(.Machine$double.eps)
    unname(quantile(apply(abs(sweep(bres[, keep, drop = FALSE], 2, sig[keep], "/")), 1, max), .95, type = type))
  }
  crit <- critOf(7)
  cat(sprintf("n = %d: R type 7 %.12f, Tally %.12f, difference %.2e (mboot type 1: %.6f)\n", case$n, crit, case$tally, crit - case$tally, critOf(1)))
}
