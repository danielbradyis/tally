# Reference numbers for the holder-level score t test in tally/engine/results/survival2.mjs (`holderScore`, the main
# test of vialfrailty with few holders). R 4.3.3, survival 3.5.8. Independent of Tally's code: martingale residuals from
# survival::coxph with an offset (Efron), one mean per holder, lm on group (+ stratum), t for group; limits by uniroot.
# Run from tally/engine/results/test: Rscript make_refs_holderscore.R  (writes refs-holderscore.json)
suppressMessages(library(survival))
holder_t <- function(d, beta, baseline_strata = TRUE) {
  d$off <- beta * d$x
  f <- if (is.null(d$strata) || !baseline_strata) coxph(Surv(time, event) ~ offset(off), data = d, ties = "efron") else coxph(Surv(time, event) ~ offset(off) + strata(strata), data = d, ties = "efron")
  d$res <- residuals(f, type = "martingale")
  h <- aggregate(res ~ cluster, data = d, FUN = mean); h$x <- d$x[match(h$cluster, d$cluster)]
  m <- if (is.null(d$strata)) lm(res ~ x, data = h) else { h$s <- d$strata[match(h$cluster, d$cluster)]; lm(res ~ x + factor(s), data = h) }
  c(t = unname(summary(m)$coefficients["x", "t value"]), df = m$df.residual)
}
holder_ref <- function(d, level = 0.95, baseline_strata = TRUE) {
  t0 <- holder_t(d, 0, baseline_strata); crit <- qt(1 - (1 - level) / 2, t0[["df"]])
  rt <- function(target) tryCatch(uniroot(function(b) holder_t(d, b, baseline_strata)[["t"]] - target, c(-8, 8), tol = 1e-13)$root, error = function(e) NULL)
  list(t = t0[["t"]], df = t0[["df"]], p = 2 * pt(-abs(t0[["t"]]), t0[["df"]]), coef = rt(0), lower = rt(crit), upper = rt(-crit))
}
num <- function(v) paste0("[", paste(format(v, digits = 17), collapse = ","), "]")
js <- function(r) paste0("{", paste(sapply(names(r), function(k) sprintf('"%s":%s', k, if (is.null(r[[k]])) "null" else format(r[[k]], digits = 17))), collapse = ","), "}")
fly <- read.csv("../../../docs/design/chat-trials/2026-11-17 Drosophila trial runs/ex3-infection.csv", check.names = FALSE)
fly <- fly[!(fly$hours <= 3 & fly$dead == 1), ]
mk <- function(f) data.frame(time = f$hours, event = f$dead, x = as.integer(f$genotype == "Rel[E20]"), cluster = f$vial, strata = f$experiment)
out <- c(sprintf('"flyInfected":%s', js(holder_ref(mk(fly[fly$treatment == "P. rettgeri", ])))), sprintf('"flySham":%s', js(holder_ref(mk(fly[fly$treatment == "sham", ])))))
# made-up sets, stored in the file: 5 holders a group, no strata; 5 pairs of holders (one holder a group in each stratum:
# baseline over all rows, stratum in the holder model only)
set.seed(2711)
sim <- function(G, paired) { vial <- rep(1:(2 * G), each = 8); x <- as.integer(vial > G); w <- rgamma(2 * G, 4, 4)[vial]
  t <- pmax(1, round(40 * (-log(runif(length(vial))) / (w * ifelse(x == 1, 1.8, 1)))^(1 / 3))); e <- as.integer(runif(length(t)) < 0.85)
  d <- data.frame(time = t, event = e, x = x, cluster = vial); if (paired) d$strata <- ((vial - 1) %% G) + 1; d }
d1 <- sim(5, FALSE); d2 <- sim(5, TRUE)
dj <- function(d) paste0("{", paste(sapply(names(d), function(k) sprintf('"%s":%s', k, num(d[[k]]))), collapse = ","), "}")
out <- c(out, sprintf('"plain":{"data":%s,"ref":%s}', dj(d1), js(holder_ref(d1))), sprintf('"paired":{"data":%s,"ref":%s}', dj(d2), js(holder_ref(d2, baseline_strata = FALSE))))
writeLines(paste0("{", paste(out, collapse = ",\n"), "}"), "refs-holderscore.json")
