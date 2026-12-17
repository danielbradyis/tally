# Reference numbers for mixedAnova (factorial.mjs, id mixedanova): groups of different units, every unit measured on
# each occasion. Every number the test compares comes from here:
#   table, epsilons, Mauchly   afex::aov_car(y ~ group * occasion + Error(unit / occasion)), Type III; its car::Anova
#                              summary gives the sums of squares, the Greenhouse-Geisser and Huynh-Feldt epsilons as R
#                              computes them (the Huynh-Feldt one uncapped) with their P, and Mauchly's test
#   follow-up                  emmeans on the multivariate model: pairs of groups at each occasion (reverse = TRUE: the
#                              later group less the earlier), unadjusted t, P and 95% interval; Holm by p.adjust over all
#   cell means                 mean, sd and t.test interval of each cell
#   partial eta squared        SS / (SS + SS error); interval by inverting the noncentral F (pf with ncp, uniroot)
#   residual checks            shapiro.test on the units' means less their group mean, and on the within-unit residuals
# The data are simulated here (set.seed), rounded to 3 decimals and stored with the references. A unit with a missing
# reading stays in the stored data (the engine must leave it out); R is given the complete units only.
# Run: TALLY_ROOT=/path/to/repo Rscript mixedanova-refs.R   -> writes mixedanova-refs.json beside this file.
suppressMessages({ library(afex); library(emmeans) })
afex_options(emmeans_model = "multivariate", type = 3)
root <- Sys.getenv("TALLY_ROOT", "/workspace")
out_file <- file.path(root, "tally", "engine", "results", "test", "mixedanova-refs.json")

# simulate: groups of sizes n, k occasions; mean of group j at occasion t = base + slope[j] * t; unit effect sdU;
# reading error sdE * growth^(t - 1), with first-order autocorrelation rho between neighbouring occasions
simulate <- function(seed, n, k, slope, sdU, sdE, rho = 0, growth = 1, base = 20) {
  set.seed(seed)
  rows <- list()
  for (j in seq_along(n)) for (i in seq_len(n[j])) {
    u <- rnorm(1, 0, sdU); e <- numeric(k); e[1] <- rnorm(1)
    for (t in seq_len(k)[-1]) e[t] <- rho * e[t - 1] + sqrt(1 - rho^2) * rnorm(1)
    y <- base + slope[j] * seq_len(k) + u + sdE * growth^(seq_len(k) - 1) * e
    rows[[length(rows) + 1]] <- data.frame(unit = sprintf("%s%02d", LETTERS[j], i), group = paste0("g", j), occasion = paste0("d", seq_len(k)), y = round(y, 3))
  }
  do.call(rbind, rows)
}
sets <- list(
  bal_2g_4t = simulate(101, c(6, 6), 4, c(2, 3), 2, 1),
  bal_3g_4t = simulate(102, c(5, 5, 5), 4, c(2, 2.5, 3.5), 2, 1.2, rho = 0.3),
  bal_2g_7t = simulate(103, c(8, 8), 7, c(3, 3.6), 3, 1.5, rho = 0.5, growth = 1.15),
  miss_2g_7t = simulate(103, c(8, 8), 7, c(3, 3.6), 3, 1.5, rho = 0.5, growth = 1.15),
  miss_3g_7t = simulate(104, c(6, 5, 7), 7, c(3, 3.2, 4), 2.5, 1.5, rho = 0.4, growth = 1.1),
  nonspher_2g_4t = simulate(105, c(14, 14), 4, c(2, 2.4), 1, 1, rho = 0.9, growth = 2.2),
  spher_3g_4t = simulate(108, c(4, 6, 5), 4, c(1, 1, 1.2), 3, 1)
)
# one unit misses a day (the reading is kept as NA: the engine must leave the whole unit out and count it)
sets$miss_2g_7t$y[sets$miss_2g_7t$unit == "B03" & sets$miss_2g_7t$occasion == "d5"] <- NA
sets$miss_3g_7t$y[sets$miss_3g_7t$unit == "A02" & sets$miss_3g_7t$occasion == "d7"] <- NA

eta_ci <- function(F, d1, d2, n, level = 0.95) {
  a <- (1 - level) / 2
  lim <- function(target) {
    if (pf(F, d1, d2, ncp = 0) <= target) return(0)
    uniroot(function(l) pf(F, d1, d2, ncp = l) - target, c(0, 1e4), tol = 1e-13)$root
  }
  l <- c(lim(1 - a), lim(a)); l / (l + n)
}

reference <- function(d) {
  left <- unique(d$unit[is.na(d$y)])
  cc <- droplevels(transform(d[!(d$unit %in% left), ], unit = factor(unit), group = factor(group), occasion = factor(occasion, levels = unique(d$occasion))))
  a <- suppressMessages(suppressWarnings(aov_car(y ~ group * occasion + Error(unit / occasion), data = cc)))
  s <- suppressWarnings(summary(a$Anova, multivariate = FALSE))
  u <- unclass(s$univariate.tests); adj <- unclass(s$pval.adjustments); sph <- unclass(s$sphericity.tests)
  N <- nlevels(cc$unit); g <- nlevels(cc$group); k <- nlevels(cc$occasion)
  gg <- adj["occasion", "GG eps"]; hf <- adj["occasion", "HF eps"]
  term <- function(r, within) {
    o <- list(ss = u[r, "Sum Sq"], ssError = u[r, "Error SS"], df1 = u[r, "num Df"], df2 = u[r, "den Df"], F = u[r, "F value"], pUncorrected = u[r, "Pr(>F)"])
    if (within) { o$pGG <- adj[r, "Pr(>F[GG])"]; o$pHF <- adj[r, "Pr(>F[HF])"]
      o$etaCiGG <- eta_ci(o$F, gg * o$df1, gg * o$df2, gg * N * (k - 1)); o$etaCiHF <- eta_ci(o$F, min(1, hf) * o$df1, min(1, hf) * o$df2, min(1, hf) * N * (k - 1))
    } else o$etaCi <- eta_ci(o$F, o$df1, o$df2, N)
    o$eta <- o$ss / (o$ss + o$ssError); o
  }
  pr <- pairs(emmeans(a, ~ group | occasion), reverse = TRUE, adjust = "none")
  ps <- as.data.frame(summary(pr, infer = c(TRUE, TRUE), adjust = "none"))
  contrasts <- lapply(seq_len(nrow(ps)), function(i) list(contrast = as.character(ps$contrast[i]), occasion = as.character(ps$occasion[i]), estimate = ps$estimate[i], se = ps$SE[i],
    df = ps$df[i], t = ps$t.ratio[i], p = ps$p.value[i], lower = ps$lower.CL[i], upper = ps$upper.CL[i], pHolm = p.adjust(ps$p.value, "holm")[i]))
  cells <- list()
  for (gl in levels(cc$group)) for (ol in levels(cc$occasion)) { x <- cc$y[cc$group == gl & cc$occasion == ol]; ci <- t.test(x)$conf.int
    cells[[length(cells) + 1]] <- list(group = gl, occasion = ol, n = length(x), mean = mean(x), sd = sd(x), lower = ci[1], upper = ci[2]) }
  um <- tapply(cc$y, cc$unit, mean); ug <- cc$group[match(names(um), cc$unit)]; rb <- um - ave(um, ug)
  rw <- cc$y - ave(cc$y, cc$unit) - ave(cc$y, cc$group, cc$occasion) + ave(cc$y, cc$group)
  sw <- function(x) { t <- shapiro.test(as.numeric(x)); list(W = unname(t$statistic), p = t$p.value) }
  list(units = N, byGroup = as.integer(table(cc$group[!duplicated(cc$unit)])), leftOut = as.list(left),
    group = term("group", FALSE), occasion = term("occasion", TRUE), interaction = term("group:occasion", TRUE),
    epsGG = gg, epsHF = hf, mauchlyW = sph["occasion", "Test statistic"], mauchlyP = sph["occasion", "p-value"],
    contrasts = contrasts, cells = cells, swUnitMeans = sw(rb), swWithin = sw(rw))
}

# a small JSON writer (base R): lists with names are objects, without names arrays; numbers to 15 significant digits
js <- function(x) {
  if (is.null(x)) return("null")
  if (is.data.frame(x)) x <- as.list(x)
  if (is.list(x)) {
    if (!is.null(names(x)) && all(nzchar(names(x)))) return(paste0("{", paste0('"', names(x), '":', vapply(x, js, ""), collapse = ","), "}"))
    return(paste0("[", paste(vapply(x, js, ""), collapse = ","), "]"))
  }
  one <- function(v) if (is.na(v)) "null" else if (is.character(v)) paste0('"', v, '"') else formatC(v, digits = 15, format = "g")
  if (length(x) == 1) one(x) else paste0("[", paste(vapply(x, one, ""), collapse = ","), "]")
}
out <- lapply(names(sets), function(id) { d <- sets[[id]]
  list(data = list(response = d$y, group = d$group, occasion = d$occasion, unit = d$unit), occasions = unique(d$occasion), ref = reference(d)) })
names(out) <- names(sets)
versions <- sapply(c("afex", "car", "emmeans", "lme4", "lmerTest"), function(p) as.character(packageVersion(p)))
writeLines(paste0('{"R":"', R.version.string, '","packages":', js(as.list(versions)), ',"sets":', js(out), "}"), out_file)
cat("wrote", out_file, "\n")
