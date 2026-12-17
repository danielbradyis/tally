# Multi-df Satterthwaite F test (Fai and Cornelius) of a three-level factor, lmerTest::contestMD on unit rows.
# Data: engine-fix-2-mixed-data.json (from verify-out/checks/m-mixed-satterthwaite-multidf.R, set.seed(1) and set.seed(2)).
# Run in this folder: Rscript engine-fix-2-satterthwaite.R   (writes engine-fix-2-satterthwaite-r.json)
suppressMessages(library(lmerTest))
all <- jsonlite::fromJSON("engine-fix-2-mixed-data.json")
out <- list(versions = list(R = R.version.string, lmerTest = as.character(packageVersion("lmerTest")), lme4 = as.character(packageVersion("lme4"))), cases = list())
for (tag in names(all)) {
  d <- as.data.frame(all[[tag]]); d$f <- factor(d$f); d$s <- factor(d$s)
  m <- lmer(y ~ f + (1 | s), d, REML = TRUE, control = lmerControl(optCtrl = list(xtol_abs = 1e-12, ftol_abs = 1e-12)))
  a <- anova(m, ddf = "Satterthwaite")
  # the same hypothesis on unit rows (the coefficients fb and fc): Fai and Cornelius depends on the rows, and anova()
  # uses its own (not orthonormal) rows, show_tests(a), so its DenDF differs
  u <- contestMD(m, rbind(c(0, 1, 0), c(0, 0, 1)))
  out$cases[[tag]] <- list(F = u$"F value", ddf = u$DenDF, p = u$"Pr(>F)", anovaDdf = a$DenDF, anovaP = a$"Pr(>F)", anovaRows = unname(show_tests(a)$f), singleRowDf = c(contest1D(m, c(0, 1, 0))$df, contest1D(m, c(0, 0, 1))$df))
}
jsonlite::write_json(out, "engine-fix-2-satterthwaite-r.json", digits = I(12), auto_unbox = TRUE)
