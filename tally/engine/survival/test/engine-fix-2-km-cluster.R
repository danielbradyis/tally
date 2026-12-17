# Kaplan-Meier with a cluster column: robust (infinitesimal jackknife) standard errors, log-log limits and median limits.
# Data: engine-fix-2-km-cluster-data.json (from verify-out/checks/m-survival-km-cluster.R, set.seed(1)).
# Run in this folder: Rscript engine-fix-2-km-cluster.R   (writes engine-fix-2-km-cluster-r.json)
suppressMessages(library(survival))
d <- jsonlite::fromJSON("engine-fix-2-km-cluster-data.json")
out <- list(versions = list(R = R.version.string, survival = as.character(packageVersion("survival"))), groups = list())
for (g in c("a", "b")) {
  s <- d$group == g
  f <- survfit(Surv(d$time[s], d$event[s]) ~ 1, cluster = d$cluster[s], conf.type = "log-log")
  at <- summary(f, times = c(0.1, 0.5, 1, 2))
  q <- quantile(f, 0.5)
  out$groups[[g]] <- list(times = at$time, survival = at$surv, se = at$std.err, lower = at$lower, upper = at$upper,
    median = unname(q$quantile), medianLower = unname(q$lower), medianUpper = unname(q$upper))
}
jsonlite::write_json(out, "engine-fix-2-km-cluster-r.json", digits = I(15), auto_unbox = TRUE)
