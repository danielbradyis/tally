# References for gls.mjs (twowayvar, logtwowayvar): R nlme gls(weights = varIdent(form = ~1 | sex), REML),
# anova(type = 'marginal') with contr.sum, emmeans(mode = 'satterthwaite') contrasts line minus control.
# Three seeded fly-style sets (unequal spread by sex): A balanced, B unbalanced, C unbalanced with a block.
# Run from tally/engine/results: Rscript test/make_refs_gls.R  (writes test/refs-gls.json)
suppressPackageStartupMessages({ library(nlme); library(emmeans); library(jsonlite); library(mvtnorm); library(numDeriv) })
options(contrasts = c('contr.sum', 'contr.poly'))
emm_options(lmer.df = 'satterthwaite')
make <- function(seed, n, block = FALSE) {
  set.seed(seed)
  lv <- c('ctrl', 'lineA', 'lineB'); mu <- c(ctrl = 50, lineA = 54, lineB = 47)
  d <- do.call(rbind, lapply(lv, function(l) do.call(rbind, lapply(c('F', 'M'), function(s) {
    k <- n[[paste0(l, s)]]
    data.frame(line = l, sex = s, y = mu[[l]] + (s == 'M') * 3 + rnorm(k, 0, if (s == 'F') 2 else 6))
  }))))
  if (block) d$vial <- rep_len(c('v1', 'v2', 'v3'), nrow(d))
  d$line <- factor(d$line, lv); d$sex <- factor(d$sex, c('F', 'M')); if (block) d$vial <- factor(d$vial)
  d
}
fits <- function(d, block, log) {
  d$z <- if (log) log(d$y) else d$y
  f <- if (block) z ~ line * sex + vial else z ~ line * sex
  g <- eval(bquote(gls(.(f), data = .(d), weights = varIdent(form = ~ 1 | sex), method = 'REML')))
  rg <- ref_grid(g, mode = 'satterthwaite', data = d)
  # Type III: Wald F as anova.gls marginal (denominator N - p) and as emmeans joint_tests (denominator: the smallest
  # Satterthwaite df over the orthonormalised rows of its consecutive contrasts); the unrounded df from emmeans' own df function.
  a <- anova(g, type = 'marginal'); jt <- as.data.frame(joint_tests(rg))
  # Exact Satterthwaite df: emmeans uses nlme's apVar, a finite-difference Hessian (relative error about 1e-4 in df here),
  # so the df are also computed from an independent R implementation of -2 REML in theta = log sd by sex, with
  # Richardson-extrapolated derivatives (numDeriv): df = 2 v^2 / (grad v' (2 H^-1) grad v), v = c' (X' W X)^-1 c.
  X <- model.matrix(g, data = d); sx <- d$sex; N <- nrow(X); pp <- ncol(X)
  m2r <- function(th) { w <- exp(-2 * th[as.integer(sx)]); A <- crossprod(X, w * X); b <- solve(A, crossprod(X, w * d$z))
    r <- d$z - X %*% b; sum(2 * th[as.integer(sx)]) + as.numeric(determinant(A)$modulus) + sum(w * r^2) }
  th0 <- log(g$sigma * coef(g$modelStruct$varStruct, unconstrained = FALSE, allCoef = TRUE))
  stopifnot(abs(m2r(th0) + (N - pp) * log(2 * pi) + 2 * as.numeric(logLik(g))) < 1e-6)
  # nlme stops about 1e-6 short of the optimum in df terms; a few Newton steps on m2r (Richardson derivatives) finish it.
  thr <- th0; for (it in 1:6) thr <- thr - solve(hessian(m2r, thr), grad(m2r, thr))
  stopifnot(max(abs(grad(m2r, thr))) < 1e-8, max(abs(thr - th0)) < 1e-4)
  Hm <- hessian(m2r, thr); Cth <- 2 * solve(Hm); th0n <- th0; th0 <- thr
  wr <- exp(-2 * thr[as.integer(sx)]); Vb <- solve(crossprod(X, wr * X)); bb <- as.numeric(Vb %*% crossprod(X, wr * d$z))
  vfun <- function(cc) function(th) { w <- exp(-2 * th[as.integer(sx)]); as.numeric(t(cc) %*% solve(crossprod(X, w * X), cc)) }
  dfx <- function(cc) { v <- vfun(cc)(th0); gr <- grad(vfun(cc), th0); 2 * v^2 / as.numeric(t(gr) %*% Cth %*% gr) }
  type3 <- lapply(as.character(jt$`model term`), function(term) {
    em <- emmeans(rg, strsplit(term, ':')[[1]])
    L <- contrast(em, interaction = 'consec')@linfct; Q <- qr.Q(qr(t(L))); r <- ncol(Q)
    nu <- sapply(seq_len(r), function(m) rg@dffun(Q[, m], rg@dfargs)); nux <- sapply(seq_len(r), function(m) dfx(Q[, m]))
    j <- which(jt$`model term` == term); Fv <- as.numeric(t(L %*% bb) %*% solve(L %*% Vb %*% t(L), L %*% bb)) / r
    list(term = term, numDF = r, F = Fv, Fnlme = a[term, 'F-value'], denDFnlme = N - pp, pNlme = a[term, 'p-value'],
         ddfEmmeans = min(nu), pEmmeans = jt$p.value[j], ddf = min(nux), p = pf(Fv, r, min(nux), lower.tail = FALSE))
  })
  sig <- exp(thr); sigNlme <- exp(th0n)
  con <- function(spec) {
    em <- emmeans(rg, spec)
    cn <- contrast(em, 'trt.vs.ctrl', ref = 1, adjust = 'none'); s <- as.data.frame(summary(cn, infer = TRUE))
    dfe <- s$df; ee <- s$estimate; se0 <- s$SE
    s$estimate <- as.numeric(cn@linfct %*% bb); s$SE <- sqrt(rowSums((cn@linfct %*% Vb) * cn@linfct))
    s$df <- apply(cn@linfct, 1, dfx); s$t.ratio <- s$estimate / s$SE
    s$p.value <- 2 * pt(-abs(s$t.ratio), s$df); h <- qt(0.975, s$df) * s$SE; s$lower.CL <- s$estimate - h; s$upper.CL <- s$estimate + h
    s$sex <- if ('sex' %in% names(s)) as.character(s$sex) else NA
    list(contrast = as.character(s$contrast), sex = s$sex, estimate = s$estimate, se = s$SE, df = s$df, t = s$t.ratio, p = s$p.value,
         lower = s$lower.CL, upper = s$upper.CL, dfEmmeans = dfe, estimateEmmeans = ee, seEmmeans = se0, emm = as.data.frame(summary(em))$emmean)
  }
  simple <- con(~ line | sex)
  # Dunnett (two-sided, each line against ctrl in each sex) by mvtnorm at high precision; df integer here (no block).
  dun <- NULL
  if (all(abs(simple$df - round(simple$df)) < 1e-6)) {
    Lc <- emmeans(rg, ~ line | sex)
    cc <- contrast(Lc, 'trt.vs.ctrl', ref = 1, adjust = 'none')
    Vc <- vcov(cc); dun <- numeric(length(simple$t))
    for (s in c('F', 'M')) { i <- which(simple$sex == s); R <- cov2cor(Vc[i, i]); df <- round(simple$df[i[1]]); stopifnot(abs(simple$df[i[1]] - df) < 1e-6)
      set.seed(1)
      for (k in i) dun[k] <- 1 - pmvt(-rep(abs(simple$t[k]), 2), rep(abs(simple$t[k]), 2), df = df, corr = R,
                                    algorithm = GenzBretz(maxpts = 2e6, abseps = 1e-9, releps = 0))[1] }
  }
  list(type3 = type3, sigma = unname(sig), sigmaNlme = unname(sigNlme), m2reml = m2r(thr), logLik = as.numeric(logLik(g)), simple = simple, main = con(~ line), dunnett = dun,
       lrVar = { g0 <- eval(bquote(gls(.(f), data = .(d), method = 'REML'))); st <- 2 * (as.numeric(logLik(g)) - as.numeric(logLik(g0))); list(stat = st, p = pchisq(st, 1, lower.tail = FALSE)) })
}
sets <- list(
  A = list(d = make(11, setNames(as.list(rep(8, 6)), c('ctrlF','ctrlM','lineAF','lineAM','lineBF','lineBM'))), block = FALSE),
  B = list(d = make(22, list(ctrlF = 10, ctrlM = 6, lineAF = 7, lineAM = 9, lineBF = 5, lineBM = 12)), block = FALSE),
  C = list(d = make(33, list(ctrlF = 9, ctrlM = 7, lineAF = 8, lineAM = 10, lineBF = 6, lineBM = 11), TRUE), block = TRUE))
out <- lapply(sets, function(s) list(data = list(y = s$d$y, line = as.character(s$d$line), sex = as.character(s$d$sex),
  vial = if (s$block) as.character(s$d$vial) else NULL), block = s$block,
  raw = fits(s$d, s$block, FALSE), log = fits(s$d, s$block, TRUE)))
out$versions <- list(R = R.version.string, nlme = as.character(packageVersion('nlme')), emmeans = as.character(packageVersion('emmeans')),
  mvtnorm = as.character(packageVersion('mvtnorm')))
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, null = 'null', na = 'null'), 'test/refs-gls.json')
