# did-10: recompute the jackknife (CV3) SEs, effective df and t intervals of test/small-sample-refs.json with R did 2.5.1
# leave-one-unit-out refits (att_gt never-treated, no covariates, varying base; aggte dynamic, no bootstrap) and compare
# at 1e-8 relative. Also checks seIf against aggte's own analytic SE. did-11: cases include 30 and 50 units (few treated).
# did-12: cases with few comparison units, never-treated and not-yet-treated controls (case$controlGroup).
# did-14: cases with covariates (case$estMethod, case$data$x: xformla ~ x1 + x2, est_method reg or dr).
# Usage (from tally/engine/did): node test/small-sample-export.mjs; Rscript test/small-sample.R
library(did); library(jsonlite)
refs <- fromJSON("test/small-sample-refs.json", simplifyVector = FALSE)
est <- function(df) {
  a <- att_gt("y", "t", "id", "g", data = df, control_group = cg, xformla = xf, est_method = em, bstrap = FALSE, cband = FALSE, print_details = FALSE)
  e <- aggte(a, type = "dynamic", bstrap = FALSE, cband = FALSE)
  c(overall = e$overall.att, setNames(e$att.egt, e$egt))
}
seR <- function(df) { a <- att_gt("y", "t", "id", "g", data = df, control_group = cg, xformla = xf, est_method = em, bstrap = FALSE, cband = FALSE)
  e <- aggte(a, type = "dynamic", bstrap = FALSE, cband = FALSE); c(overall = e$overall.se, setNames(e$se.egt, e$egt)) }
worst <- 0; checked <- 0
for (cs in refs$cases) {
  cg <- if (is.null(cs$controlGroup)) "nevertreated" else cs$controlGroup
  df <- data.frame(id = unlist(cs$data$id), t = unlist(cs$data$t), y = unlist(cs$data$y), g = unlist(cs$data$g))
  em <- if (is.null(cs$estMethod)) "dr" else cs$estMethod; xf <- NULL
  if (!is.null(cs$data$x)) { df$x1 <- unlist(cs$data$x$x1); df$x2 <- unlist(cs$data$x$x2); xf <- ~ x1 + x2 }
  if (nzchar(Sys.getenv("ONLY_COV")) && is.null(xf)) next
  ok <- tryCatch({ full <- est(df); s0 <- seR(df); ids <- sort(unique(df$id)); G <- length(ids)
    loo <- sapply(ids, function(i) est(df[df$id != i, ])[names(full)]); TRUE },
    error = function(e) { cat("SKIP n =", cs$n, cs$design, ": R did refuses a fit (", conditionMessage(e), ")\n"); FALSE })
  if (!ok) next
  checked <- checked + 1; cw <- c(att = 0, se = 0, df = 0, upper = 0, seIf = 0)
  for (it in cs$items) {
    k <- it$key; v <- loo[k, ]; m <- mean(v); J <- sqrt(G * (G - 1)) * (v - m)
    se <- sqrt((G - 1) / G * sum((v - m)^2)); dfe <- min(G - 1, sum(J^2)^2 / sum(J^4)); up <- full[[k]] + qt(0.975, dfe) * se
    pl <- list(att = c(full[[k]], it$att), se = c(se, it$se), df = c(dfe, it$df), upper = c(up, it$upper), seIf = c(s0[[k]], it$seIf))
    for (nm in names(pl)) { p <- pl[[nm]]
      r <- abs(p[1] - p[2]) / max(1, abs(p[2])); worst <- max(worst, r); cw[nm] <- max(cw[nm], r)
      if (r > 1e-8) cat("MISMATCH n =", cs$n, cs$design, "key", k, ":", p[1], "vs", p[2], "\n")
    }
  }
  cat("case n =", cs$n, cs$design, if (is.null(cs$estMethod)) "" else cs$estMethod, ": largest relative difference", paste(names(cw), signif(cw, 2), collapse = ", "), "\n")
}
cat("cases checked:", checked, "of", length(refs$cases), "; largest relative difference:", worst, if (worst <= 1e-8) "PASS\n" else "FAIL\n")
