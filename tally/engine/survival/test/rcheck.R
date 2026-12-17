# R reference values for the survival engine outputs that had only the NumPy second route
# (NOTES.md "Not checked"), and the two-group reference values read by survival.test.mjs and
# interval.test.mjs. Run from tally/engine/survival:  Rscript test/rcheck.R > test/rcheck.json
# Ran with R 4.3.3, survival 3.5.8 (Ubuntu 24.04 archive). Output is read by test/rcheck.test.mjs.
#
# Profile-likelihood limits: survival has no profile CI. For coefficient j and a trial value b,
# the profile log-likelihood is the maximised log-likelihood of the model with x_j * b moved into
# offset() and the other columns refitted (with no other columns, the offset-only fit's loglik).
# The limits solve 2 * (logLik_max - profile(b)) = qchisq(level, 1), found with uniroot (tol 1e-13)
# on each side of the estimate. The LR test of one coefficient is 2 * (logLik_max - profile(0)).
suppressMessages(library(survival))
num <- function(v) paste0("[", paste(ifelse(is.finite(v), sprintf("%.17g", v), "null"), collapse = ","), "]")
obj <- function(lst) paste0("{", paste(sprintf("\"%s\":%s", names(lst), unlist(lst)), collapse = ","), "}")

fly <- read.csv("../../docs/design/chat-trials/2026-11-17 Drosophila trial runs/ex3-infection.csv")
fly <- fly[!(fly$hours <= 3 & fly$dead == 1), ]
fly$mut <- as.numeric(fly$genotype == "Rel[E20]")
fly$infected <- as.numeric(fly$treatment == "P. rettgeri")
fly$mutinf <- fly$mut * fly$infected
inf <- fly[fly$infected == 1, ]

# Synthetic two-group set (NOTES-DATA.md): 23 subjects, 11 in group 0 and 12 in group 1, integer times
# with ties, 5 of 23 (22%) censored, made here from a fixed seed. Seed 75 is the first seed that meets the
# conditions checked below, so the set exercises the same paths as before: tied event times in each group,
# a censored time equal to an event time, a group 0 time tied with a group 1 event, group 0 ending censored
# (no upper limit for its median) and group 1 ending with an event (S = 0, SE not defined).
set.seed(75)
syn <- data.frame(x = rep(0:1, c(11, 12)))
syn$time <- ceiling(rexp(23, ifelse(syn$x == 0, 1 / 35, 1 / 22)))
syn$status <- rep(1L, 23); syn$status[sample(23, 5)] <- 0L
syn <- syn[, c("time", "status", "x")]
local({
  g0 <- syn[syn$x == 0, ]; g1 <- syn[syn$x == 1, ]; ev <- syn$time[syn$status == 1]
  stopifnot(sum(syn$status == 0) == 5, g0$status[which.max(g0$time)] == 0, g1$status[which.max(g1$time)] == 1,
            any(duplicated(g0$time[g0$status == 1])), any(duplicated(g1$time[g1$status == 1])),
            any(syn$time[syn$status == 0] %in% ev), any(g0$time %in% g1$time[g1$status == 1]))
})

fits <- list(
  fly.infected = list(f = coxph(Surv(hours, dead) ~ mut + strata(experiment), data = inf, cluster = vial, ties = "efron"),
                      d = inf, cols = "mut", rhs = "strata(experiment)", time = "hours", ev = "dead"),
  fly.interaction = list(f = coxph(Surv(hours, dead) ~ mut + infected + mutinf + strata(experiment), data = fly, cluster = vial, ties = "efron"),
                         d = fly, cols = c("mut", "infected", "mutinf"), rhs = "strata(experiment)", time = "hours", ev = "dead"),
  syn = list(f = coxph(Surv(time, status) ~ x, data = syn, ties = "efron"),
             d = syn, cols = "x", rhs = NULL, time = "time", ev = "status"))

zphOut <- function(f) {
  out <- list()
  for (tr in c("km", "identity", "rank")) {
    z <- cox.zph(f, transform = tr, terms = FALSE)$table
    out[[tr]] <- obj(setNames(as.list(sprintf("%.17g", z[, "chisq"])), rownames(z)))
  }
  obj(out)
}
profOut <- function(s, level = 0.95) {
  llmax <- s$f$loglik[2]
  crit <- qchisq(level, 1)
  res <- list()
  for (j in seq_along(s$cols)) {
    cj <- s$cols[j]; others <- c(s$cols[-j], s$rhs)
    pl <- function(b) {
      s$d$.off <- b * s$d[[cj]]
      rhs <- paste(c("offset(.off)", others), collapse = " + ")
      g <- coxph(as.formula(paste0("Surv(", s$time, ",", s$ev, ") ~ ", rhs)), data = s$d, ties = "efron",
                 control = coxph.control(eps = 1e-12, toler.chol = 1e-14, iter.max = 100))
      tail(g$loglik, 1)
    }
    dev <- function(b) 2 * (llmax - pl(b)) - crit
    b0 <- coef(s$f)[j]; se <- sqrt(s$f$naive.var[j, j] %||% s$f$var[j, j])
    lo <- uniroot(dev, c(b0 - 6 * se, b0), tol = 1e-13)$root
    hi <- uniroot(dev, c(b0, b0 + 6 * se), tol = 1e-13)$root
    res[[cj]] <- obj(list(lower = sprintf("%.17g", lo), upper = sprintf("%.17g", hi), lr = sprintf("%.17g", 2 * (llmax - pl(0)))))
  }
  obj(res)
}
`%||%` <- function(a, b) if (is.null(a)) b else a

kmOut <- function(time, ev) {
  k <- survfit(Surv(time, ev) ~ 1, conf.type = "log-log")
  kp <- survfit(Surv(time, ev) ~ 1, conf.type = "log")
  obj(list(time = num(k$time), survival = num(k$surv), seS = num(k$std.err * k$surv),
           loglogLower = num(k$lower), loglogUpper = num(k$upper),
           logLower = num(kp$lower), logUpper = num(kp$upper)))
}
w <- inf[inf$mut == 0, ]
km <- list(fly.w1118.infected = kmOut(w$hours, w$dead),
           syn.group0 = kmOut(syn$time[syn$x == 0], syn$status[syn$x == 0]),
           syn.group1 = kmOut(syn$time[syn$x == 1], syn$status[syn$x == 1]))

# two-group summaries for survival.test.mjs and interval.test.mjs: survfit log(-log) medians with
# limits, S(20) and the number at risk at 20; survdiff; coxph Efron and Breslow (Wald limits for HR)
sf <- survfit(Surv(time, status) ~ x, data = syn, conf.type = "log-log")
tb <- summary(sf)$table; at20 <- summary(sf, times = 20)
grp <- function(i) obj(list(n = tb[i, "records"], events = tb[i, "events"], median = num(tb[i, "median"]),
  medianLower = num(tb[i, "0.95LCL"]), medianUpper = num(tb[i, "0.95UCL"]),
  S20 = sprintf("%.17g", at20$surv[i]), atRisk20 = at20$n.risk[i]))
sd <- survdiff(Surv(time, status) ~ x, data = syn)
coxOut <- function(ties) {
  s <- summary(coxph(Surv(time, status) ~ x, data = syn, ties = ties))
  obj(lapply(list(coef = s$coefficients[1, "coef"], se = s$coefficients[1, "se(coef)"], HR = s$conf.int[1, "exp(coef)"],
                  HRlo = s$conf.int[1, "lower .95"], HRhi = s$conf.int[1, "upper .95"], p = s$coefficients[1, "Pr(>|z|)"]),
             function(v) sprintf("%.17g", v)))
}
two <- list(km = obj(list(group0 = grp(1), group1 = grp(2))),
            logrank = obj(list(chisq = sprintf("%.17g", sd$chisq), p = sprintf("%.17g", pchisq(sd$chisq, 1, lower.tail = FALSE)))),
            cox = obj(list(efron = coxOut("efron"), breslow = coxOut("breslow"))))

out <- list(source = "\"R 4.3.3, survival 3.5.8; made by test/rcheck.R\"")
out$coef <- obj(lapply(fits, function(s) num(coef(s$f))))
out$zph <- obj(lapply(fits, function(s) zphOut(s$f)))
# zph with and without cluster: cox.zph does not use the robust variance
out$zphNoCluster <- obj(list(fly.infected = zphOut(coxph(Surv(hours, dead) ~ mut + strata(experiment), data = inf, ties = "efron"))))
out$profile <- obj(lapply(fits, profOut))
out$km <- obj(km)
out$syn <- obj(list(time = num(syn$time), event = num(syn$status), x = num(syn$x)))
out$two <- obj(two)
cat(obj(out), "\n")
