# R references for job fam-1 (29 Nov 2026): Student's t-test, one-way ANOVA (Tukey-Kramer pairs), Welch's t-test on log
# values and Welch's ANOVA on log values, on four data sets each (one with a missing value), with every number the Result
# page and the report show: group means, SDs and geometric means with their 95% t intervals, each pair's difference or
# ratio with its 95% CI and P, the overall F, Hedges' g, eta squared with its interval, Welch's version beside Student's
# t-test and one-way ANOVA, and the extra checks (Mann-Whitney, Kruskal-Wallis, permutation).
# Base R only. Run: TALLY_ROOT=/path/to/repo Rscript "$TALLY_ROOT/tally/tests/refs-fam-variants.R"  (writes tally/tests/refs-fam-variants.json)
# MIT License, Copyright (c) 2026 Daniel Brady.
root <- Sys.getenv('TALLY_ROOT', '/workspace')
silk <- read.csv(file.path(root, 'tally', 'source', 'web', 'examples', 'silkworm-diets.csv'), check.names = FALSE)
grp <- function(...) { a <- list(...); lapply(names(a), function(n) list(name = n, values = a[[n]])) }
silkG <- function(ds) lapply(ds, function(d) list(name = d, values = silk[silk$Diet == d, 'Cocoon (g)']))
vals <- function(g) lapply(g, function(x) x$values)
nms <- function(g) sapply(g, function(x) x$name)
two <- list(
  list(id = 'mice', measure = 'Weight', unit = 'g', groups = grp(Control = c(12.1, 14.3, 11.8, 15.2, 13.0, 12.7), Drug = c(16.4, 18.1, 15.9, 19.3, 17.2))),
  list(id = 'silk2', measure = 'Cocoon', unit = 'g', groups = silkG(c('Leaf', 'Blend'))),
  list(id = 'skew2', measure = 'Concentration', unit = 'ng/mL', groups = grp(Placebo = c(3.2, 5.1, 2.4, 8.9, 4.4, 6.0, 3.7, 12.5), Treated = c(6.8, 9.4, 15.2, 7.1, 22.0, 11.3, 8.8, 13.9))),
  list(id = 'missing2', measure = 'Grip', unit = 'g', groups = grp(Old = c(21.5, 19.8, NA, 23.1, 20.4, 22.7, 18.9), Young = c(17.2, 18.4, 16.1, 19.5, 17.9, 16.8, 18.0))))
three <- list(
  list(id = 'mice3', measure = 'Weight', unit = 'g', groups = grp(Control = c(12.1, 14.3, 11.8, 15.2, 13.0, 12.7), Drug = c(16.4, 18.1, 15.9, 19.3, 17.2), High = c(20.1, 22.4, 19.8, 21.0, 23.3, 20.6))),
  list(id = 'silk3', measure = 'Cocoon', unit = 'g', groups = silkG(c('Leaf', 'Blend', 'Pellet'))),
  list(id = 'skew3', measure = 'Concentration', unit = 'ng/mL', groups = grp(Low = c(2.1, 3.4, 2.8, 5.9, 3.1, 4.2), Mid = c(4.4, 6.1, 3.9, 9.8, 5.2, 7.4), High = c(8.2, 12.5, 7.7, 19.4, 10.1, 14.8))),
  list(id = 'missing3', measure = 'Length', unit = 'mm', groups = grp(A = c(10.2, 11.5, 9.8, NA, 10.9), B = c(10.8, 12.1, 11.4, 11.9, 10.5), C = c(10.4, 9.9, 11.1, 10.7, 10.0, 10.6))))

cc <- function(g) lapply(g, function(x) list(name = x$name, values = x$values[!is.na(x$values)]))
ci1 <- function(v) as.numeric(t.test(v)$conf.int)
desc <- function(g, log) lapply(g, function(x) { v <- x$values
  if (log) list(name = x$name, n = length(v), geometricMean = exp(mean(log(v))), ci = exp(ci1(log(v))))
  else list(name = x$name, n = length(v), mean = mean(v), sd = sd(v), ci = ci1(v)) })
J <- function(df) exp(lgamma(df / 2) - log(sqrt(df / 2)) - lgamma((df - 1) / 2))
# Hedges' g (b over a) with the pooled SD and the exact J; its 95% CI by inverting the noncentral t, times J
hedges <- function(a, b) {
  n1 <- length(a); n2 <- length(b); df <- n1 + n2 - 2; sp <- sqrt(((n1 - 1) * var(a) + (n2 - 1) * var(b)) / df); k <- sqrt(1 / n1 + 1 / n2)
  t0 <- (mean(b) - mean(a)) / (sp * k)
  ncp <- function(p) uniroot(function(d) pt(t0, df, d) - p, c(t0 - 50, t0 + 50), tol = 1e-13)$root
  list(estimate = J(df) * t0 * k, ci = J(df) * k * c(ncp(0.975), ncp(0.025)))
}
# eta squared and the 95% interval of its population value: the noncentral F inverted for lambda, then lambda / (lambda + N)
eta <- function(g) {
  y <- unlist(vals(g)); f <- factor(rep(seq_along(g), sapply(vals(g), length)))
  a <- anova(lm(y ~ f)); ss <- a[['Sum Sq']]; F0 <- a[['F value']][1]; d1 <- a$Df[1]; d2 <- a$Df[2]; N <- length(y)
  lam <- function(p) if (pf(F0, d1, d2, 0) < p) 0 else uniroot(function(l) pf(F0, d1, d2, l) - p, c(0, 10000), tol = 1e-12)$root
  lo <- lam(0.975); hi <- lam(0.025)
  list(etaSquared = ss[1] / sum(ss), ci = c(lo / (lo + N), hi / (hi + N)))
}
long <- function(g, log = FALSE) { y <- unlist(vals(g)); list(y = if (log) log(y) else y, f = factor(rep(nms(g), sapply(vals(g), length)), levels = nms(g))) }
# the exact permutation P of the difference in means (two groups): every split of the pooled values, as large or larger
perm2 <- function(a, b) { y <- c(a, b); n <- length(a); s <- sum(y); d0 <- abs(mean(b) - mean(a))
  sa <- combn(length(y), n, function(i) sum(y[i])); d <- abs((s - sa) / length(b) - sa / n)
  mean(d >= d0 - 1e-9 * max(1, d0)) }
mw <- function(a, b) wilcox.test(b, a, exact = if (any(duplicated(c(a, b)))) FALSE else NULL, correct = TRUE)$p.value

out <- list(r = R.version.string, two = list(), three = list())
for (d in two) {
  g <- cc(d$groups); a <- g[[1]]$values; b <- g[[2]]$values
  st <- t.test(b, a, var.equal = TRUE); we <- t.test(b, a); lw <- t.test(log(b), log(a))
  out$two[[d$id]] <- list(data = d, missing = sapply(d$groups, function(x) sum(is.na(x$values))),
    student = list(groups = desc(g, FALSE), estimate = unname(st$estimate[1] - st$estimate[2]), ci = as.numeric(st$conf.int), t = unname(st$statistic), df = unname(st$parameter), p = st$p.value,
      hedges = hedges(a, b), welchP = we$p.value, mannwhitneyP = mw(a, b), permutationP = perm2(a, b)),
    logwelch = list(groups = desc(g, TRUE), estimate = exp(unname(lw$estimate[1] - lw$estimate[2])), ci = exp(as.numeric(lw$conf.int)), t = unname(lw$statistic), df = unname(lw$parameter), p = lw$p.value,
      hedges = hedges(log(a), log(b)), mannwhitneyP = mw(a, b), permutationP = perm2(log(a), log(b))))
}
for (d in three) {
  g <- cc(d$groups); L <- long(g); LL <- long(g, TRUE); nm <- nms(g); k <- length(g)
  ow <- oneway.test(y ~ f, data = L, var.equal = TRUE); tk <- TukeyHSD(aov(y ~ f, data = L), conf.level = 0.95)$f
  wl <- oneway.test(y ~ f, data = LL)
  pairsT <- list(); pairsL <- list(); raw <- c()
  for (j in 2:k) for (i in 1:(j - 1)) {
    row <- tk[paste0(nm[j], '-', nm[i]), ]
    pairsT[[length(pairsT) + 1]] <- list(of = c(j - 1, i - 1), estimate = unname(row['diff']), ci = unname(row[c('lwr', 'upr')]), p = unname(row['p adj']))
    tt <- t.test(log(g[[j]]$values), log(g[[i]]$values))
    pairsL[[length(pairsL) + 1]] <- list(of = c(j - 1, i - 1), estimate = exp(unname(tt$estimate[1] - tt$estimate[2])), ci = exp(as.numeric(tt$conf.int)), p = tt$p.value)
    raw <- c(raw, tt$p.value)
  }
  hp <- p.adjust(raw, 'holm'); for (q in seq_along(pairsL)) pairsL[[q]]$pHolm <- hp[q]
  out$three[[d$id]] <- list(data = d, missing = sapply(d$groups, function(x) sum(is.na(x$values))),
    anova = list(groups = desc(g, FALSE), F = unname(ow$statistic), df = unname(ow$parameter), p = ow$p.value, pairs = pairsT, eta = eta(g),
      welchP = oneway.test(y ~ f, data = L)$p.value, kruskalP = kruskal.test(y ~ f, data = L)$p.value),
    logwelchanova = list(groups = desc(g, TRUE), F = unname(wl$statistic), df = unname(wl$parameter), p = wl$p.value, pairs = pairsL, kruskalP = kruskal.test(y ~ f, data = L)$p.value))
}
# JSON by hand (base R has no writer): numbers with 17 significant digits, NA as null
js <- function(x) {
  if (is.null(x)) return('null')
  if (is.list(x)) { if (!is.null(names(x)) && all(names(x) != '')) return(paste0('{', paste0('"', names(x), '":', sapply(x, js), collapse = ','), '}'))
    return(paste0('[', paste(sapply(x, js), collapse = ','), ']')) }
  if (is.character(x)) return(if (length(x) == 1) paste0('"', x, '"') else paste0('[', paste0('"', x, '"', collapse = ','), ']'))
  v <- ifelse(is.na(x), 'null', formatC(as.numeric(x), digits = 17, format = 'g'))
  if (length(x) == 1) v else paste0('[', paste(v, collapse = ','), ']')
}
writeLines(js(out), file.path(root, 'tally', 'tests', 'refs-fam-variants.json'))
cat('written', file.path(root, 'tally', 'tests', 'refs-fam-variants.json'), '\n')
