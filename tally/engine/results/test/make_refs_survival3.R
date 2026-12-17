# Reference numbers for results/survival3.mjs (test/survival3.test.mjs). MIT, Copyright (c) 2026 Daniel Brady.
# R survival (LGPL; numbers only, no code taken). Data are simulated here and stored in the output with the numbers. Run from this folder:
#   Rscript make_refs_survival3.R      -> refs-survival3.json
suppressMessages({ library(survival); library(jsonlite) })
set.seed(20261119)
out <- list(versions = list(R = R.version.string, survival = as.character(packageVersion("survival"))))

# one crossover data set: K conditions, K periods, sequences from a cyclic Latin square, subject frailty,
# exponential times rounded to whole hours (ties), administrative censoring at `cens`
make <- function(nsub, K, hr, perEff, cens) {
  seqs <- t(sapply(0:(K - 1), function(s) ((0:(K - 1)) + s) %% K + 1))
  rows <- list()
  for (i in 1:nsub) {
    sq <- seqs[(i - 1) %% K + 1, ]; u <- rexp(1)
    for (p in 1:K) {
      c <- sq[p]; rate <- 0.05 * u * hr[c] * perEff[p]
      t <- ceiling(rexp(1, rate)); e <- as.integer(t <= cens); t <- min(t, cens)
      rows[[length(rows) + 1]] <- data.frame(subject = paste0("s", i), condition = LETTERS[c], period = p, time = t, event = e)
    }
  }
  do.call(rbind, rows)
}

ref <- function(d, condLevels) {
  d$condition <- factor(d$condition, levels = condLevels); d$period <- factor(d$period)
  K1 <- length(condLevels) - 1
  f <- coxph(Surv(time, event) ~ condition + period + strata(subject), d, ties = "efron")
  red <- coxph(Surv(time, event) ~ period + strata(subject), d, ties = "efron")
  X <- model.matrix(~ condition + period, d)[, -1, drop = FALSE]
  b <- coef(f); V <- f$var
  bc <- b[1:K1]; Vc <- V[1:K1, 1:K1, drop = FALSE]
  # profile likelihood for condition coefficient j: the other columns refitted with x_j * beta as an offset
  llAt <- function(j, bj) {
    off <- X[, j] * bj; Z <- X[, -j, drop = FALSE]
    coxph(Surv(d$time, d$event) ~ Z + offset(off) + strata(d$subject), ties = "efron", control = coxph.control(eps = 1e-11, iter.max = 100))$loglik[2]
  }
  cut <- qchisq(0.95, 1); llf <- f$loglik[2]
  prof <- lapply(1:K1, function(j) {
    g <- function(x) 2 * (llf - llAt(j, x)) - cut; s <- sqrt(V[j, j])
    lo <- uniroot(g, c(b[j] - 8 * s, b[j]), tol = 1e-12)$root; hi <- uniroot(g, c(b[j], b[j] + 8 * s), tol = 1e-12)$root
    lr <- 2 * (llf - llAt(j, 0))
    list(lower = exp(lo), upper = exp(hi), lr = lr, p = pchisq(lr, 1, lower.tail = FALSE))
  })
  pr <- sapply(prof, function(q) q$p)
  z <- cox.zph(f, transform = "rank", terms = FALSE)
  list(coef = unname(b), se = unname(sqrt(diag(V))), loglik = f$loglik[2], loglikReduced = red$loglik[2],
    lr = 2 * (f$loglik[2] - red$loglik[2]), lrP = pchisq(2 * (f$loglik[2] - red$loglik[2]), K1, lower.tail = FALSE),
    wald = as.numeric(t(bc) %*% solve(Vc) %*% bc), waldP = pchisq(as.numeric(t(bc) %*% solve(Vc) %*% bc), K1, lower.tail = FALSE),
    profLower = sapply(prof, function(q) q$lower), profUpper = sapply(prof, function(q) q$upper), profLr = sapply(prof, function(q) q$lr),
    profP = pr, holm = p.adjust(pr, "holm"), zph = unname(z$table["GLOBAL", "chisq"]), zphDf = unname(z$table["GLOBAL", "df"]),
    nevent = f$nevent, onePeriod = sum(table(d$subject) == 1),
    noEvent = sum(tapply(d$event, d$subject, sum) == 0 & table(d$subject)[names(tapply(d$event, d$subject, sum))] >= 2))
}

d3 <- make(36, 3, c(1, 1.8, 0.6), c(1, 1.2, 0.9), 48)
out$three <- list(data = d3, ref = ref(d3, c("A", "B", "C")))

d4 <- make(32, 4, c(1, 1.5, 0.7, 1), c(1, 0.8, 1.1, 1.3), 40)
d4 <- d4[!(d4$subject == "s5" & d4$period %in% c(3, 4)), ]      # one subject with two periods
d4 <- d4[!(d4$subject == "s6" & d4$period != 1), ]               # one subject with one period (uninformative)
d4[d4$subject == "s7", "event"] <- 0L; d4[d4$subject == "s7", "time"] <- 40   # one subject with no event (uninformative)
out$four <- list(data = d4, ref = ref(d4, c("A", "B", "C", "D")))

d2 <- make(30, 2, c(1, 2), c(1, 1.1), 36)
out$two <- list(data = d2, ref = ref(d2, c("A", "B")))

write_json(out, "refs-survival3.json", digits = NA, auto_unbox = FALSE, dataframe = "columns", pretty = FALSE)
