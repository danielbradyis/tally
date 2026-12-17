# Reference for the KM median when the curve is within sqrt(.Machine$double.eps) of 0.5 but not exactly
# 0.5 (print.survfit / survmean minmin). Run: Rscript kmhalf-r.R > kmhalf-r.json
suppressMessages(library(survival))
build <- function(steps) { # steps: list of c(time, deaths, censored)
  tt <- unlist(lapply(steps, function(s) rep(s[1], s[2] + s[3])))
  ev <- unlist(lapply(steps, function(s) c(rep(1, s[2]), rep(0, s[3]))))
  data.frame(time = tt, event = ev)
}
cases <- list(
  above = list(c(1, 1, 0), c(2, 0, 1), c(3, 2999, 0), c(4, 0, 1000), c(5, 1, 0), c(6, 0, 1999)),
  below = list(c(1, 4, 0), c(2, 0, 1708), c(3, 2561, 0), c(4, 0, 1000), c(5, 1, 0), c(6, 0, 1563)),
  outside = list(c(1, 2, 0), c(2, 0, 3000), c(3, 1500, 0), c(4, 0, 1000), c(5, 1, 0), c(6, 0, 500)) # S(3) 0.5 - 2.8e-8: no midpoint
)
num <- function(x) if (is.na(x)) "null" else format(x, digits = 17)
out <- sapply(names(cases), function(nm) {
  d <- build(cases[[nm]]); f <- survfit(Surv(time, event) ~ 1, data = d, conf.type = "log-log")
  tb <- summary(f)$table; s3 <- f$surv[f$time == 3]
  sprintf('"%s":{"steps":[%s],"n":%d,"s3":%s,"median":%s,"medianLower":%s,"medianUpper":%s}', nm,
    paste(sapply(cases[[nm]], function(s) sprintf("[%s]", paste(s, collapse = ","))), collapse = ","),
    nrow(d), num(s3), num(tb["median"]), num(tb["0.95LCL"]), num(tb["0.95UCL"]))
})
cat(sprintf('{"source":"kmhalf-r.R","R":"%s","survival":"%s",%s}\n', R.version.string,
  as.character(packageVersion("survival")), paste(out, collapse = ",")))
