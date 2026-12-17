# Reference values for nls ed (LL5) and edRatio. Run: Rscript make-edratio-refs.R (needs drc, jsonlite).
# drc (GPL) is used only to produce numbers; no drc code is copied. Data are simulated (seeds below).
suppressMessages({ library(drc); library(jsonlite) })
here <- dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)))
out <- list()
cut_of <- function(rss, df, level = 0.95) rss * (1 + qf(level, 1, df) / df)

## ---- LL5 EDp from drc on the stored case G3.ll5.edp.1 (refs-nls.json)
refs <- fromJSON(file.path(here, "../../../docs/research/2026-11-16 R reference values/refs-nls.json"), simplifyVector = FALSE)$cases
c5 <- Filter(function(z) z$id == "G3.ll5.edp.1", refs)[[1]]
d5 <- data.frame(x = unlist(c5$inputs$x), y = unlist(c5$inputs$y))
st5 <- unlist(c5$expect[c("b", "c", "d", "e", "f")])   # drc from its own starts stops early (RSS 3e-4 above the minimum)
m5 <- drm(y ~ x, data = d5, fct = LL.5(), start = st5, control = drmc(relTol = 1e-12, maxIt = 2000))
e5 <- ED(m5, c(10, 50, 90), interval = "delta", display = FALSE)
out[["drc.ll5.ed"]] <- list(estimates = as.list(coef(m5)), rss = sum(residuals(m5)^2),
  ED = as.numeric(e5[, 1]), ED.se = as.numeric(e5[, 2]), p = c(10, 50, 90))

## ---- ED ratio: two LL4 curves (simulated: b 1.5, c 5, d 100, e 2 and 5, sd 4, seed 20261119)
set.seed(20261119)
dose <- rep(c(0, 0.25, 0.5, 1, 2, 4, 8, 16, 32), each = 3)
ll4 <- function(x, b, c, d, e) c + (d - c) / (1 + (x / e)^b)
yA <- ll4(dose, 1.5, 5, 100, 2) + rnorm(length(dose), 0, 4)
yB <- ll4(dose, 1.5, 5, 100, 5) + rnorm(length(dose), 0, 4)
dd <- data.frame(x = c(dose, dose), y = c(yA, yB), g = factor(rep(c("A", "B"), each = length(dose))))
m <- drm(y ~ x, curveid = g, data = dd, fct = LL.4(), control = drmc(relTol = 1e-12, maxIt = 2000))
o <- list(data = list(x = dose, yA = yA, yB = yB), drc = list(estimates = as.list(coef(m)), rss = sum(residuals(m)^2), df = df.residual(m)))
for (p in c(50, 10)) {
  dl <- EDcomp(m, c(p, p), interval = "delta", display = FALSE)
  fl <- EDcomp(m, c(p, p), interval = "fieller", display = FALSE)
  nn <- EDcomp(m, c(p, p), display = FALSE)
  o$drc[[paste0("ratio", p)]] <- list(estimate = dl[1, 1], se = nn[1, 2], delta.lo = dl[1, 2], delta.hi = dl[1, 3], fieller.lo = fl[1, 2], fieller.hi = fl[1, 3])
  ## own R: joint nls with the ratio R as a parameter (Gauss-Newton SE), and profile limits by refit and uniroot
  K <- log(p / (100 - p))   # b > 0 here: p counted from d, e = ED * exp(-K / b)
  dd$A <- as.numeric(dd$g == "A")
  fr <- function(x, A, b1, c1, d1, ED1, b2, c2, d2, R) ifelse(A == 1, ll4(x, b1, c1, d1, ED1 * exp(-K / b1)), ll4(x, b2, c2, d2, ED1 / R * exp(-K / b2)))
  cf <- coef(m); eA <- cf[["e:A"]]; eB <- cf[["e:B"]]
  st <- list(b1 = cf[["b:A"]], c1 = cf[["c:A"]], d1 = cf[["d:A"]], ED1 = eA * exp(K / cf[["b:A"]]), b2 = cf[["b:B"]], c2 = cf[["c:B"]], d2 = cf[["d:B"]])
  st$R <- st$ED1 / (eB * exp(K / cf[["b:B"]]))
  nf <- nls(y ~ fr(x, A, b1, c1, d1, ED1, b2, c2, d2, R), data = dd, start = st, control = nls.control(tol = 1e-7, minFactor = 1e-12, maxiter = 1000, scaleOffset = 1))
  rss <- deviance(nf); df <- df.residual(nf); cutoff <- cut_of(rss, df); Rh <- coef(nf)[["R"]]
  prof <- function(Rv) {   # refit the other parameters with R held (port, b and ED1 kept > 0), RSS minus the cutoff
    s2 <- as.list(coef(nf))[c("b1", "c1", "d1", "ED1", "b2", "c2", "d2")]
    f2 <- nls(y ~ fr(x, A, b1, c1, d1, ED1, b2, c2, d2, Rv), data = dd, start = s2, algorithm = "port",
      lower = c(1e-3, -Inf, -Inf, 1e-6, 1e-3, -Inf, -Inf), control = nls.control(tol = 1e-10, maxiter = 1000, scaleOffset = 1))
    deviance(f2) - cutoff
  }
  se <- summary(nf)$coefficients["R", 2]
  edge <- function(dir) { h <- 0.5 * se / Rh; a <- Rh; repeat { b <- a * exp(dir * h); if (prof(b) > 0) return(sort(c(a, b))); a <- b; h <- h * 1.5 } }
  lo <- uniroot(prof, edge(-1), tol = 1e-14)$root
  hi <- uniroot(prof, edge(1), tol = 1e-14)$root
  ci <- tryCatch(suppressMessages(confint(nf, "R")), error = function(e) c(NA, NA))   # MASS profile (spline), second opinion; may fail to converge
  o$own[[paste0("ratio", p)]] <- list(estimate = Rh, se = se, rss = rss, df = df, ED1 = coef(nf)[["ED1"]], lo = lo, hi = hi, confint.lo = ci[[1]], confint.hi = ci[[2]])
}
out[["G3.edratio.ll4.1"]] <- o
vers <- list(r = R.version.string, drc = as.character(packageVersion("drc")))
write(toJSON(list(about = "nls ed (LL5) and edRatio references; see make-edratio-refs.R", versions = vers, cases = out), auto_unbox = TRUE, digits = NA, pretty = TRUE), file.path(here, "refs-edratio.json"))
cat("done\n")
