# Reference numbers for results/ordinal.mjs (ordinal2). R 4.3.3, MASS 7.3-60, emmeans 1.10.0 (Ubuntu archive).
# Rscript test/make_refs_ordinal.R  -> test/refs-ordinal.json. Invented data (set.seed), not measurements.
# Profile limits found here exactly (polr with an offset, uniroot on the signed root of the deviance), not by
# confint.polr's spline; one-coefficient LR tests by dropping that model-matrix column; Wald by emmeans.
suppressMessages({ library(MASS); library(emmeans); library(jsonlite) })
emm_options(msg.interaction = FALSE, msg.nesting = FALSE)

make <- function(seed, A, B, per, levs, beta) {
  set.seed(seed)
  d <- expand.grid(i = seq_len(per), B = B, A = A, stringsAsFactors = FALSE)
  eta <- mapply(function(a, b) beta[[paste(a, b)]], d$A, d$B)
  cut <- qlogis(seq_along(levs[-1]) / length(levs))
  z <- eta + rlogis(nrow(d))
  d$y <- levs[findInterval(z, cut) + 1]
  d[, c("y", "A", "B")]
}
fitp <- function(y, X, off, meth) {
  df <- data.frame(y = y, off = off); df$X <- X
  if (is.null(X) || ncol(X) == 0) do.call(polr, list(y ~ offset(off), data = df, method = meth, Hess = TRUE, control = list(reltol = 1e-15, maxit = 5000)))
  else do.call(polr, list(y ~ X + offset(off), data = df, method = meth, Hess = TRUE, control = list(reltol = 1e-15, maxit = 5000)))
}
refs <- function(d, levs, control, method, simple) {
  d$y <- factor(d$y, levels = levs, ordered = TRUE)
  lvA <- c(control, setdiff(sort(unique(d$A)), control)); lvB <- sort(unique(d$B))
  d$A <- factor(d$A, levels = lvA); d$B <- factor(d$B, levels = lvB)
  full <- polr(y ~ A * B, data = d, method = method, Hess = TRUE, control = list(reltol = 1e-15, maxit = 5000))
  add <- polr(y ~ A + B, data = d, method = method, Hess = TRUE, control = list(reltol = 1e-15, maxit = 5000))
  lr <- 2 * (logLik(full)[1] - logLik(add)[1]); dfi <- (length(lvA) - 1) * (length(lvB) - 1)
  inter <- list(statistic = lr, df = dfi, p = pchisq(lr, dfi, lower.tail = FALSE))
  q <- qnorm(0.975); rows <- list()
  refsB <- if (simple) lvB else NA
  for (r in refsB) {
    if (is.na(r)) { contrasts(d$B) <- contr.sum(length(lvB)); dd <- d }
    else { dd <- d; dd$B <- relevel(dd$B, ref = r); contrasts(dd$B) <- contr.treatment(length(lvB)) }
    X <- model.matrix(~ A * B, data = dd)[, -1, drop = FALSE]
    m <- fitp(dd$y, X, rep(0, nrow(dd)), method); ll <- logLik(m)[1]
    for (k in seq_len(length(lvA) - 1)) {
      est <- coef(m)[k]; se <- sqrt(diag(vcov(m)))[k]
      prof <- function(c) { mk <- fitp(dd$y, X[, -k, drop = FALSE], c * X[, k], method); sign(c - est) * sqrt(max(0, 2 * (ll - logLik(mk)[1]))) }
      lo <- uniroot(function(c) prof(c) + q, c(est - 6 * se, est), tol = 1e-12)$root
      hi <- uniroot(function(c) prof(c) - q, c(est, est + 6 * se), tol = 1e-12)$root
      m0 <- fitp(dd$y, X[, -k, drop = FALSE], rep(0, nrow(dd)), method)
      s <- 2 * (ll - logLik(m0)[1])
      rows[[length(rows) + 1]] <- list(of = c(lvA[k + 1], control), at = if (is.na(r)) NULL else r, logEstimate = unname(est), se = unname(se),
        lower = lo, upper = hi, lr = s, p = pchisq(s, 1, lower.tail = FALSE))
    }
  }
  p <- sapply(rows, function(x) x$p); ph <- p.adjust(p, "holm")
  for (i in seq_along(rows)) rows[[i]]$pHolm <- ph[i]
  # emmeans (Wald) on the latent scale: trt.vs.ctrl, each level of B or averaged over B.
  em <- if (simple) emmeans(full, ~ A | B) else emmeans(full, ~ A)
  ct <- as.data.frame(summary(contrast(em, "trt.vs.ctrl", ref = 1), infer = TRUE, adjust = "none"))
  list(levels = list(A = lvA, B = lvB), interaction = inter, thresholds = unname(full$zeta), logLik = logLik(full)[1], rows = rows,
    emmeans = list(estimate = ct$estimate, se = ct$SE))
}
beta1 <- list("ctl F" = 0, "ctl M" = 0.3, "m1 F" = 1.6, "m1 M" = 0.2, "m2 F" = -0.5, "m2 M" = -0.3)
d1 <- make(11, c("ctl", "m1", "m2"), c("F", "M"), 20, as.character(1:5), beta1)
beta2 <- list("a x" = 0, "a y" = 0.5, "a z" = 1, "b x" = 0.7, "b y" = 1.2, "b z" = 1.7)
d2 <- make(22, c("a", "b"), c("x", "y", "z"), 15, c("none", "mild", "moderate", "severe"), beta2)
d1n <- d1; d1n$y <- as.numeric(d1n$y)
out <- list(
  versions = list(R = R.version.string, MASS = as.character(packageVersion("MASS")), emmeans = as.character(packageVersion("emmeans"))),
  d1 = list(data = d1n, levels = as.character(1:5), control = "ctl",
    logit_simple = refs(d1, as.character(1:5), "ctl", "logistic", TRUE), probit_simple = refs(d1, as.character(1:5), "ctl", "probit", TRUE),
    logit_main = refs(d1, as.character(1:5), "ctl", "logistic", FALSE)),
  d2 = list(data = d2, levels = c("none", "mild", "moderate", "severe"), control = "a",
    logit_main = refs(d2, c("none", "mild", "moderate", "severe"), "a", "logistic", FALSE),
    probit_main = refs(d2, c("none", "mild", "moderate", "severe"), "a", "probit", FALSE),
    logit_simple = refs(d2, c("none", "mild", "moderate", "severe"), "a", "logistic", TRUE)))
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, null = "null"), "test/refs-ordinal.json")
cat("interaction p: d1", out$d1$logit_simple$interaction$p, " d2", out$d2$logit_main$interaction$p, "\n")
