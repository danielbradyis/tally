# Reference values for interval5-r.test.mjs (interval.mjs, sixth block: strong-effect ph): run as
#   R_LIBS=<lib with icenReg, jsonlite> Rscript interval5-r.R > interval5-r.json
# from tally/engine/survival/test. icenReg is GPL: run as a reference only, its numbers stored, no code
# taken into Tally. Data are made up here (set.seed). The profile log-likelihood below is written here
# (not icenReg): baseline cumulative hazard steps at every distinct finite right end, log steps bounded
# below at -40, other parameters maximised by L-BFGS-B.
suppressPackageStartupMessages({ library(icenReg); library(jsonlite) })
num <- function(x) ifelse(is.finite(x), x, NA)
visits <- function(n, seed, mult, gap = 3, horizon = 30, digits = 3) {  # as interval3-r.R, scale per group
  set.seed(seed)
  g <- rep(c("a", "b", "c"), length.out = n)
  T <- rweibull(n, 1.5, 10 * mult[match(g, c("a", "b", "c"))])
  L <- R <- numeric(n)
  for (i in 1:n) {
    t <- 0; prev <- 0; l <- NA; r <- NA
    repeat { t <- round(t + rexp(1, 1 / gap), digits); if (t >= horizon) break
      if (T[i] <= t) { l <- prev; r <- t; break }; prev <- t }
    if (is.na(l)) { l <- prev; r <- Inf }
    L[i] <- l; R[i] <- r
  }
  data.frame(left = L, right = R, group = g)
}
profileLL <- function(d, fixg, values) {
  L <- d$left; R <- d$right; tau <- sort(unique(R[is.finite(R)])); K <- length(tau)
  il <- findInterval(L, tau); ir <- ifelse(is.finite(R), findInterval(R, tau), K + 1)
  Z <- cbind(b = as.numeric(d$group == "b"), c = as.numeric(d$group == "c"))
  sumBy <- function(idx, w) { out <- numeric(K); ok <- idx >= 1; if (any(ok)) { s <- tapply(w[ok], idx[ok], sum); out[as.integer(names(s))] <- s }; rev(cumsum(rev(out))) }
  nll <- function(u, beta) {
    h <- exp(u); Lam <- c(0, cumsum(h)); e <- exp(drop(Z %*% beta))
    Ll <- Lam[il + 1]; fin <- ir <= K; dl <- ifelse(fin, Lam[pmin(ir, K) + 1] - Ll, Inf) * e
    logD <- -Ll * e + ifelse(fin, log(-expm1(-dl)), 0)
    wl <- ifelse(fin, -e / (-expm1(-dl)), -e); wr <- ifelse(fin, e / expm1(dl), 0)
    deta <- -Ll * e + ifelse(fin, dl / expm1(dl), 0)
    list(f = -sum(logD), gu = -(sumBy(il, wl) + sumBy(pmin(ir, K), wr)) * h, gb = -drop(crossprod(Z, deta)))
  }
  free <- setdiff(c("b", "c"), fixg); start <- c(rep(log(1 / K), K), 0); out <- numeric(0)
  for (v in values) {
    bt <- function(p) { b <- setNames(numeric(2), c("b", "c")); b[fixg] <- v; b[free] <- p[K + 1]; b }
    o <- optim(start, function(p) nll(p[1:K], bt(p))$f, function(p) { r <- nll(p[1:K], bt(p)); c(r$gu, r$gb[free]) },
               method = "L-BFGS-B", lower = c(rep(-40, K), -50), upper = c(rep(5, K), 50), control = list(maxit = 20000, factr = 1e2, pgtol = 1e-10))
    start <- o$par; out <- c(out, -o$value)
  }
  out
}
cases <- list()
spCase <- function(id, d, note, profile = NULL) {
  f <- ic_sp(cbind(left, right) ~ group, data = d, model = "ph", bs_samples = 0)
  # raw-time separation: every row of a set S of groups starts before every other row ends
  sep <- lapply(setNames(nm = c("a", "b", "c")), function(g) list(up = max(d$left[d$group == g]) < min(d$right[d$group != g]),
                                                                  down = max(d$left[d$group != g]) < min(d$right[d$group == g])))
  out <- list(id = id, note = note, args = list(list(left = d$left, right = num(d$right), group = d$group)),
              expect = list(coef = unname(coef(f)), terms = names(coef(f)), llk = f$llk, iterations = f$iterations,
                            maxIter = 10000, separated = sep))
  if (!is.null(profile)) out$expect$profile <- list(term = profile$term, at = profile$at, ll = profileLL(d, profile$term, profile$at))
  out
}
# 1. Strong effect (scale x1, x3, x9 = hazard ratios 1, 0.19, 0.037), long follow-up (horizon 200):
#    a finite maximum that the old support search missed (refused 'boundary' or 'not-converged').
for (s in c(20261119, 1, 2, 3)) cases[[length(cases) + 1]] <- spCase(paste0("ic5.ph.strong.", s), visits(1500, s, c(1, 3, 9), horizon = 200),
  "3 groups, scale 1/3/9, horizon 200; icenReg ic_sp (converges)")
# 2. Separated groups: c (scale 0.01) has every event before any other group's: no finite maximum.
cases[[length(cases) + 1]] <- spCase("ic5.ph.monotone.up", visits(1500, 20261119, c(1, 30, 0.01)),
  "c events all early; ic_sp hits its iteration limit", list(term = "c", at = c(3, 5, 8)))
# 3. c (scale 1000) has no event inside follow-up: its coefficient goes to -infinity.
cases[[length(cases) + 1]] <- spCase("ic5.ph.monotone.down", visits(1500, 20261119, c(1, 10, 1000), gap = 0.5),
  "c events all late; ic_sp hits its iteration limit", list(term = "c", at = c(-3, -6, -10)))

cat(toJSON(list(source = "interval5-r.R", R = R.version.string, packages = as.character(packageVersion("icenReg")),
  cases = cases), auto_unbox = TRUE, digits = NA, na = "null"))
