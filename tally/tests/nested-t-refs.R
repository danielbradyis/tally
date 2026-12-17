# Job nested-t (3 Dec 2026): the reference answers of tests/nested-t.test.mjs and tests/nested-t-page.test.mjs.
# Written from R's documentation (?aggregate, ?t.test, ?aov, ?TukeyHSD), never from Tally's code, and run only after
# Tally's own answers were saved and pushed (docs/jobs/nested-t/engine-answers.json; Checking work 14).
# The cage is the unit: each cage gives one value, the mean of its larvae; the tests are run on those values.
# Run from tally/tests/: Rscript nested-t-refs.R > nested-t-refs.json    (R 4.3.3, base and stats only)
# MIT License, Copyright (c) 2026 Daniel Brady.
num <- function(x) paste0("[", paste(sprintf("%.17g", x), collapse = ", "), "]")
one <- function(x) sprintf("%.17g", x)
means <- function(file) {
  d <- read.csv(file, check.names = FALSE)
  names(d) <- c("larva", "cage", "diet", "y")
  d$diet <- factor(d$diet, levels = unique(d$diet))            # the diets in the order they first appear
  aggregate(y ~ cage + diet, data = d, FUN = mean)              # one row a cage: the mean of its larvae
}

# two diets: Student's t-test (pooled variance), second diet minus first
m <- means("nested-t-two.csv")
a <- m$y[m$diet == levels(m$diet)[1]]; b <- m$y[m$diet == levels(m$diet)[2]]
s <- t.test(b, a, var.equal = TRUE)
cat("{\n \"made_with\": \"", R.version.string, "\",\n", sep = "")
cat(" \"student\": { \"n\": ", num(c(length(a), length(b))), ", \"t\": ", one(s$statistic), ", \"df\": ", one(s$parameter), ", \"p\": ", one(s$p.value),
    ", \"difference\": ", one(mean(b) - mean(a)), ", \"ci\": ", num(s$conf.int), ", \"means\": ", num(c(mean(a), mean(b))), ", \"sds\": ", num(c(sd(a), sd(b))), " },\n", sep = "")

# three diets: one-way ANOVA (equal variances), then Tukey's comparisons of every pair (Tukey-Kramer for unequal n)
m <- means("nested-t-three.csv")
fit <- aov(y ~ diet, data = m); tab <- summary(fit)[[1]]; tk <- TukeyHSD(fit, "diet", conf.level = 0.95)$diet
cat(" \"anova\": { \"n\": ", num(as.vector(table(m$diet))), ", \"F\": ", one(tab[1, "F value"]), ", \"df\": ", num(tab[, "Df"]), ", \"p\": ", one(tab[1, "Pr(>F)"]),
    ", \"mse\": ", one(tab[2, "Mean Sq"]), ", \"etaSquared\": ", one(tab[1, "Sum Sq"] / sum(tab[, "Sum Sq"])), ", \"means\": ", num(tapply(m$y, m$diet, mean)),
    ",\n  \"tukey\": { \"pairs\": [", paste0("\"", rownames(tk), "\"", collapse = ", "), "], \"difference\": ", num(tk[, "diff"]), ", \"lower\": ", num(tk[, "lwr"]), ", \"upper\": ", num(tk[, "upr"]), ", \"p\": ", num(tk[, "p adj"]), " } }\n}\n", sep = "")
