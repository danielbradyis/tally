# Reference numbers for fixed effects absorbed by the within transformation (absorb.mjs), from
# R fixest feols (numbers only; no code taken). Data: the generator of lm6-panel.mjs, rebuilt
# here with the same arithmetic (nothing stored).
# Run from this folder: R_LIBS=/tmp/Rlib Rscript lm6-refs.R   -> writes lm6-refs.json
# Needs: fixest, jsonlite.
suppressPackageStartupMessages({ library(fixest); library(jsonlite) })
panel <- function(U, T, seed) {
  s <- seed
  u01 <- function() { s <<- (s * 16807) %% 2147483647; s / 2147483647 }
  nrm <- function() { a <- u01(); b <- u01(); c <- u01(); d <- u01(); a + b + c + d - 2 }
  au <- numeric(U); at <- numeric(T)
  for (u in 1:U) au[u] <- nrm()
  for (t in 1:T) at[t] <- nrm()
  N <- U * T
  unit <- character(N); time <- character(N); region <- character(N); grp <- character(N)
  x1v <- numeric(N); x2v <- numeric(N); wv <- numeric(N); yv <- numeric(N)
  k <- 0
  for (u in 0:(U - 1)) for (t in 0:(T - 1)) {
    if (u01() <= 0.15) next
    x1 <- nrm() + au[u + 1]; x2 <- nrm() + at[t + 1]; g <- floor(u01() * 20); w <- 0.5 + u01(); e <- nrm()
    k <- k + 1
    unit[k] <- paste0("u", u); time[k] <- paste0("t", t); region[k] <- paste0("r", u %% 100); grp[k] <- paste0("g", g)
    x1v[k] <- x1; x2v[k] <- x2; wv[k] <- w
    yv[k] <- 0.3 * x1 - x2 + au[u + 1] + at[t + 1] + e * (1 + abs(x1) / 2)
  }
  i <- seq_len(k)
  data.frame(unit = unit[i], time = time[i], region = region[i], grp = grp[i], x1 = x1v[i], x2 = x2v[i], w = wv[i], y = yv[i], stringsAsFactors = FALSE)
}
num <- function(v) unname(as.numeric(v))
d <- panel(10000, 10, 20261119)
tol <- 1e-11
res <- function(f) list(coef = num(coef(f)), n = nobs(f), ssr = sum(resid(f)^2), resid_head = num(resid(f)[1:5]),
  resid_tail = num(tail(resid(f), 5)), iid = num(vcov(f, vcov = "iid")), iterations = num(f$iterations))
cases <- list()
f1 <- feols(y ~ x1 + x2 | unit + time, d, fixef.tol = tol, fixef.iter = 1e5)
cases$twoway <- c(res(f1), list(
  unit = num(vcov(f1, cluster = ~ unit)),
  unit_full = num(vcov(f1, cluster = ~ unit, ssc = ssc(fixef.K = "full"))),
  ut_min = num(vcov(f1, cluster = ~ unit + time)),
  ut_conv = num(vcov(f1, cluster = ~ unit + time, ssc = ssc(cluster.df = "conventional"))),
  ut_full = num(vcov(f1, cluster = ~ unit + time, ssc = ssc(fixef.K = "full"))),
  region = num(vcov(f1, cluster = ~ region)),
  region_time = num(vcov(f1, cluster = ~ region + time))))
f2 <- feols(y ~ x1 + x2 | unit + time, d, weights = ~ w, fixef.tol = tol, fixef.iter = 1e5)
cases$weighted <- c(res(f2), list(unit = num(vcov(f2, cluster = ~ unit)), ut_min = num(vcov(f2, cluster = ~ unit + time))))
f3 <- feols(y ~ x1 + x2 | unit + time + grp, d, fixef.tol = tol, fixef.iter = 1e5)
cases$threeway <- c(res(f3), list(unit = num(vcov(f3, cluster = ~ unit)), ut_min = num(vcov(f3, cluster = ~ unit + time)),
  unit_full = num(vcov(f3, cluster = ~ unit, ssc = ssc(fixef.K = "full")))))
f4 <- feols(y ~ x1 + x2 | unit, d, fixef.tol = tol)
cases$oneway <- c(res(f4), list(unit = num(vcov(f4, cluster = ~ unit)), region = num(vcov(f4, cluster = ~ region)),
  region_full = num(vcov(f4, cluster = ~ region, ssc = ssc(fixef.K = "full")))))
cases$n_rows <- nrow(d); cases$y_sum <- sum(d$y); cases$x1_head <- d$x1[1:3]
writeLines(toJSON(list(made = "R fixest", R = R.version.string, fixest = as.character(packageVersion("fixest")),
  seed = 20261119, units = 10000, periods = 10, fixef.tol = tol, cases = cases), digits = NA, auto_unbox = TRUE), "lm6-refs.json")
