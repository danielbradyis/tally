# Reference numbers for results/survival3.mjs with shared holders (test/survival3-holder.test.mjs). MIT, Copyright (c) 2026 Daniel Brady.
# R survival (LGPL; numbers only, no code taken). Data are simulated here and stored in the output with the numbers. Run from this folder:
#   Rscript make_refs_survival3_holder.R      -> refs-survival3-holder.json
suppressMessages({ library(survival); library(jsonlite) })
set.seed(20261120)
out <- list(versions = list(R = R.version.string, survival = as.character(packageVersion("survival"))))

# crossover in shared holders: K conditions, K periods, each holder (vial) one sequence of a cyclic Latin square,
# `perHolder` subjects per holder, holder and subject frailties, exponential times rounded to whole hours (ties),
# administrative censoring at `cens`; a subject dies during a period with probability `pdie` (censored there, no later periods)
make <- function(nhold, perHolder, K, hr, perEff, cens, pdie) {
  seqs <- t(sapply(0:(K - 1), function(s) ((0:(K - 1)) + s) %% K + 1))
  rows <- list()
  for (h in 1:nhold) {
    sq <- seqs[(h - 1) %% K + 1, ]; v <- rgamma(1, 4, 4)
    for (j in 1:perHolder) {
      u <- rexp(1)
      for (p in 1:K) {
        c <- sq[p]; rate <- 0.05 * v * u * hr[c] * perEff[p]
        t <- ceiling(rexp(1, rate)); e <- as.integer(t <= cens); t <- min(t, cens)
        dead <- runif(1) < pdie
        if (dead) { t <- ceiling(runif(1) * t); e <- 0L }
        rows[[length(rows) + 1]] <- data.frame(holder = paste0("v", h), subject = paste0("v", h, "s", j), condition = LETTERS[c],
          period = p, time = t, event = e, died = as.integer(dead))
        if (dead) break
      }
    }
  }
  do.call(rbind, rows)
}

ref <- function(d, condLevels, strataBy) {
  d$condition <- factor(d$condition, levels = condLevels); d$period <- factor(d$period)
  d$st <- d[[strataBy]]
  f <- coxph(Surv(time, event) ~ condition + period + strata(st) + cluster(holder), d, ties = "efron")
  red <- coxph(Surv(time, event) ~ period + strata(st), d, ties = "efron")
  list(coef = unname(coef(f)), se = unname(sqrt(diag(f$naive.var))), robustSe = unname(sqrt(diag(f$var))),
    loglik = f$loglik[2], loglikReduced = red$loglik[2], robustWald = unname(f$wald.test), nevent = f$nevent)
}

d2 <- make(12, 6, 2, c(1, 1.8), c(1, 1.15), 48, 0.04)
out$two <- list(data = d2, ref = ref(d2, c("A", "B"), "subject"), refHolder = ref(d2, c("A", "B"), "holder"))
d3 <- make(9, 5, 3, c(1, 1.6, 0.7), c(1, 1.1, 0.9), 48, 0)
out$three <- list(data = d3, ref = ref(d3, c("A", "B", "C"), "subject"))
# deaths by order: Fisher's exact test on subjects who started each order, died or not
dd <- out$two$data; dd$order <- ifelse((as.integer(sub("v", "", dd$holder)) - 1) %% 2 == 0, "AB", "BA")
s <- aggregate(died ~ subject + order, dd, max)
out$two$fisher <- fisher.test(table(s$order, s$died))$p.value
out$fisherFixed <- list(a = 1, b = 29, c = 9, d = 21, p = fisher.test(matrix(c(1, 9, 29, 21), 2))$p.value)
write_json(out, "refs-survival3-holder.json", digits = NA, auto_unbox = FALSE, dataframe = "columns", pretty = FALSE)
