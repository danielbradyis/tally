# Reference values for a binding bound in nls fit (status 'boundary', reason 'atBound').
# Run: Rscript make-bound-refs.R (needs jsonlite). Estimates: R nls(algorithm = "port") with the bound;
# SEs: R nls with the bounded parameter held at its bound (Tally's SEs are conditional on the bound).
# Data: Puromycin (treated) as stored in G3.puromycin.profile.1; LL4 simulated (seed 20261119).
suppressMessages(library(jsonlite))
here <- dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)))
ctl <- nls.control(maxiter = 1000, tol = 1e-7, minFactor = 1e-12)
pur <- data.frame(conc = c(0.02,0.02,0.06,0.06,0.11,0.11,0.22,0.22,0.56,0.56,1.1,1.1),
                  rate = c(61.5,48,115.5,114.3,132.4,140.5,159.4,162.1,193.7,194.9,208.3,205))
mm <- function(case, lower, upper, hold, st) {
  port <- nls(rate ~ Vm * conc / (K + conc), pur, start = st, algorithm = "port",
              lower = lower, upper = upper, control = ctl)
  b <- coef(port)[[hold]]
  held <- if (hold == "Vm") nls(rate ~ b * conc / (K + conc), pur, start = list(K = 0.05), control = ctl)
          else nls(rate ~ Vm * conc / (b + conc), pur, start = list(Vm = 200), control = ctl)
  list(id = case, model = "MM", estimates = as.list(coef(port)), rss = sum(resid(port)^2),
       held = hold, bound = b, se = as.list(setNames(summary(held)$coefficients[, 2], rownames(summary(held)$coefficients))), rssHeld = sum(resid(held)^2), df = df.residual(held))
}
out <- list(
  mm(case = "MM.Vm.upper200", lower = c(-Inf, -Inf), upper = c(200, Inf), hold = "Vm", st = list(Vm = 190, K = 0.05)),
  mm(case = "MM.K.upper0.03", lower = c(-Inf, -Inf), upper = c(Inf, 0.03), hold = "K", st = list(Vm = 200, K = 0.02)),
  mm(case = "MM.K.lower0.1", lower = c(-Inf, 0.1), upper = c(Inf, Inf), hold = "K", st = list(Vm = 200, K = 0.2)))
# LL4 (drc form, b > 0 decreasing) with the lower asymptote bounded below at 10 (true c = 4)
set.seed(20261119)
x <- rep(c(0.5, 1, 2, 4, 8, 16, 32, 64), each = 3)
y <- 4 + (100 - 4) / (1 + (x / 6)^1.2) + rnorm(length(x), 0, 3)
f4 <- y ~ cc + (d - cc) / (1 + exp(b * (log(x) - log(e))))
st <- list(b = 1, cc = 12, d = 100, e = 6)
free <- nls(f4, start = st, control = ctl)
port <- nls(f4, start = st, algorithm = "port", lower = c(-Inf, 10, -Inf, 1e-8), control = ctl)
held <- nls(y ~ 10 + (d - 10) / (1 + exp(b * (log(x) - log(e)))), start = list(b = 1, d = 100, e = 6), control = ctl)
est <- as.list(coef(port)); names(est)[2] <- "c"
out[[4]] <- list(id = "LL4.c.lower10", model = "LL4", x = x, y = y, free = as.list(setNames(coef(free), c("b", "c", "d", "e"))),
  estimates = est, rss = sum(resid(port)^2), held = "c", bound = 10,
  se = as.list(setNames(summary(held)$coefficients[, 2], rownames(summary(held)$coefficients))), rssHeld = sum(resid(held)^2), df = df.residual(held))
writeLines(toJSON(list(source = "make-bound-refs.R, R nls port and nls with the parameter held", cases = out), auto_unbox = TRUE, digits = 17, pretty = TRUE),
  file.path(here, "refs-bound.json"))
