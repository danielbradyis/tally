# Cross-check numbers for results/models.mjs doseResponse: the LL4 curve, EDp with its profile-likelihood interval
# (F(1, df) cutoff on the RSS) and Gauss-Newton SE, and the LL3 (floor 0) sensitivity EDp. drc is not in Ubuntu's
# archive, so the fits are written out here: c and d solved by least squares for each (b, e) (variable projection),
# b and e by optim (Nelder-Mead, then BFGS), the Gauss-Newton SE of EDp from a central-difference Jacobian; the profile holds EDp fixed,
# minimises over b (optimize) with c and d solved, and finds where the RSS reaches the cutoff (uniroot, tol 1e-12).
# LL4: f = c + (d - c) / (1 + exp(b (log x - log e))), dose 0 giving d (b > 0) or c (b < 0); EDp counted from the
# zero-dose side, so e = EDp z^(-1/b) with z = p / (100 - p) (b > 0) or (100 - p) / p (b < 0).
# Run: Rscript xcheck_dose.R (writes xcheck-dose.json). Base R only (GPL, numbers only). Simulated data (seed below).
suppressMessages(library(jsonlite))
here <- dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)))
set.seed(20261119)
hfun <- function(x, b, e) ifelse(x == 0, as.numeric(b > 0), 1 / (1 + exp(b * (log(pmax(x, 1e-300)) - log(e)))))
zOf <- function(p, b) if (b > 0) p / (100 - p) else (100 - p) / p
inner <- function(x, y, b, e, floor0) {   # least squares for (c, d) given b and e
  h <- hfun(x, b, e)
  if (floor0) { d <- sum(h * y) / sum(h * h); return(list(rss = sum((y - d * h)^2), c = 0, d = d)) }
  X <- cbind(1 - h, h); f <- lm.fit(X, y); list(rss = sum(f$residuals^2), c = unname(f$coefficients[1]), d = unname(f$coefficients[2]))
}
fitAll <- function(x, y, p, floor0, b0, e0) {
  o <- optim(c(b0, log(e0)), function(t) inner(x, y, t[1], exp(t[2]), floor0)$rss, control = list(reltol = 1e-15, maxit = 5000))
  o <- optim(o$par, function(t) inner(x, y, t[1], exp(t[2]), floor0)$rss, method = "BFGS", control = list(reltol = 1e-16, maxit = 1000))
  b <- o$par[1]; e <- exp(o$par[2]); cd <- inner(x, y, b, e, floor0); ed <- e * zOf(p, b)^(1 / b)
  # Gauss-Newton SE in the EDp parameterisation: sigma^2 (J'J)^-1, J by central differences at the optimum
  th <- if (floor0) c(b = b, d = cd$d, ED = ed) else c(b = b, c = cd$c, d = cd$d, ED = ed)
  mf <- function(t) { cc <- if (floor0) 0 else t["c"]; cc + (t["d"] - cc) * hfun(x, t["b"], t["ED"] * zOf(p, t["b"])^(-1 / t["b"])) }
  J <- sapply(names(th), function(k) { h <- 1e-6 * max(1, abs(th[k])); u <- th; l <- th; u[k] <- u[k] + h; l[k] <- l[k] - h; (mf(u) - mf(l)) / (2 * h) })
  rss <- sum((y - mf(th))^2); df <- length(y) - length(th)
  V <- rss / df * solve(crossprod(J))
  # optimize alone over the whole range can stop in a local minimum (seen on the ED90 and LL3 ED10 cases), so a
  # 600-point grid on log |b| comes first and optimize refines between the grid neighbours of the best point
  prof <- function(v) { sg <- sign(b); obj <- function(bb) inner(x, y, bb, v * zOf(p, bb)^(-1 / bb), floor0)$rss
    gr <- sg * exp(seq(log(1e-3), log(50), length.out = 600)); r <- sapply(gr, obj); i <- which.min(r)
    optimize(obj, sort(gr[c(max(1, i - 1), min(600, i + 1))]), tol = 1e-13)$minimum }
  prss <- function(v) { bb <- prof(v); inner(x, y, bb, v * zOf(p, bb)^(-1 / bb), floor0)$rss }
  cut <- rss * (1 + qf(0.95, 1, df) / df)
  edn <- ed
  lim <- function(a, bnd) { g <- function(l) prss(exp(l)) - cut; if (g(log(bnd)) < 0) return(NA); exp(uniroot(g, sort(c(log(edn), log(bnd))), tol = 1e-12)$root) }
  list(estimates = as.list(th), rss = rss, df = df, ed = edn, se = sqrt(V["ED", "ED"]), cutoffRss = cut,
       ci = c(lim(-1, edn / 1000), lim(1, edn * 1000)))
}
cases <- list()
run <- function(id, dose, y, block, p = 50, b0 = 1, e0 = 1, ll3 = TRUE) {
  m <- fitAll(dose, y, p, FALSE, b0, e0)
  s3 <- if (ll3) fitAll(dose, y, p, TRUE, b0, e0) else NULL
  cases[[length(cases) + 1]] <<- list(id = id, p = p, data = list(dose = dose, y = y, block = block), ll4 = m, ll3 = s3)
}
doses <- c(0, 0.1, 0.3, 1, 3, 10, 30)
mkd <- function(b, c, d, e, sd, reps = 4) {
  x <- rep(doses, each = reps); blk <- rep(paste0("day", 1:2), length.out = length(x))
  y <- round(c + (d - c) * hfun(x, b, e) + rnorm(length(x), 0, sd), 3); list(x = x, y = y, blk = blk)
}
a <- mkd(1.2, 5, 100, 2, 6); run("ll4.down.ed50", a$x, a$y, a$blk, 50, 1, 2)
run("ll4.down.ed10", a$x, a$y, a$blk, 10, 1, 2)
run("ll4.down.ed90", a$x, a$y, a$blk, 90, 1, 2)
u <- mkd(-0.9, 10, 60, 1.5, 3); run("ll4.up.ed50", u$x, u$y, u$blk, 50, -1, 1.5, ll3 = FALSE)
w <- mkd(2.0, 0, 1, 0.8, 0.05, reps = 3); run("ll4.steep.ed50", w$x, w$y, w$blk, 50, 2, 0.8)
writeLines(toJSON(list(meta = list(r = R.version.string, made = "2026-11-19"), cases = cases), auto_unbox = TRUE, digits = NA, na = "null", pretty = TRUE),
  file.path(here, "xcheck-dose.json"))
