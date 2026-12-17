# Reference values for results/threefactor.mjs (nbthreeway, ordinal3, logit3, cox3).
# Run from this folder: Rscript make_refs_threefactor.R      (writes refs-threefactor.json)
# R 4.3.3, MASS 7.3-60.0.1, car 3.1-2, ordinal 2023.12-4, survival 3.5-8, jsonlite (GPL and LGPL packages: run as
# references only, no code copied). All data are synthetic (seeded draws below).
#
# Term tests: car::Anova(type = 2 and 3, likelihood ratio) with contr.sum on glm(binomial), MASS::polr and
# survival::coxph. Negative binomial: theta re-estimated in every reduced fit, so the tests are explicit
# MASS::glm.nb refits (Type III: the term's columns dropped from the contr.sum model matrix; Type II: formulas);
# car::Anova(glm.nb, type = 3) gives the three-way row with theta held (`thetaHeld`). Scores: the same refits with
# ordinal::clm (Newton, tighter than polr's BFGS), and car::Anova(polr) recorded beside them (`car`).
# Contrasts: one coefficient of a refit in another coding (control the reference of A; B and C releveled to the
# level asked for, or contr.sum for an average); profile limits by uniroot on refits with the coefficient held
# by an offset; P by the likelihood-ratio test of that coefficient; Holm by p.adjust.
# Firth logistic regression (logistf is not installed here): the penalised log-likelihood
# l(b) + 0.5 log det(X'WX) is maximised in R by nlminb; tests and profiles hold coefficients in the larger
# model's penalty (Heinze and Schemper 2002), written here from the formulas.
suppressMessages({ library(MASS); library(car); library(ordinal); library(survival); library(jsonlite) })
gc1 <- glm.control(maxit = 200, epsilon = 1e-13)
pdisp <- function(m) sum(residuals(m, type = "pearson")^2) / df.residual(m)

# ---- fitters on a numeric matrix X (no intercept column) and an offset; each returns list(m2ll, coef, se, extra)
fitters <- list(
  nb = function(d) function(X, off) {
    dd <- data.frame(y = d$y, off = off + d$off, X); f <- as.formula(paste("y ~", if (ncol(X)) paste(colnames(X), collapse = "+") else "1", "+ offset(off)"))
    m <- glm.nb(f, data = dd, control = gc1); list(m2ll = -2 * as.numeric(logLik(m)), coef = coef(m)[-1], se = sqrt(diag(vcov(m)))[-1], theta = m$theta, seTheta = m$SE.theta, m = m) },
  poisson = function(d) function(X, off) {
    dd <- data.frame(y = d$y, off = off + d$off, X); f <- as.formula(paste("y ~", if (ncol(X)) paste(colnames(X), collapse = "+") else "1", "+ offset(off)"))
    m <- glm(f, data = dd, family = poisson(), control = gc1); list(m2ll = deviance(m), coef = coef(m)[-1], se = sqrt(diag(vcov(m)))[-1], m = m) },
  qp = function(d) function(X, off) {
    dd <- data.frame(y = d$y, off = off + d$off, X); f <- as.formula(paste("y ~", if (ncol(X)) paste(colnames(X), collapse = "+") else "1", "+ offset(off)"))
    m <- glm(f, data = dd, family = quasipoisson(), control = gc1); list(m2ll = deviance(m), coef = coef(m)[-1], se = sqrt(pdisp(m) * diag(summary(m)$cov.unscaled))[-1], disp = pdisp(m), dfr = df.residual(m), m = m) },
  logit = function(d) function(X, off) {
    dd <- data.frame(y = d$y, off = off, X); f <- as.formula(paste("y ~", if (ncol(X)) paste(colnames(X), collapse = "+") else "1", "+ offset(off)"))
    m <- glm(f, data = dd, family = binomial(), control = gc1); list(m2ll = deviance(m), coef = coef(m)[-1], se = sqrt(diag(vcov(m)))[-1], m = m) },
  clm = function(d, link = "logit") function(X, off) {
    dd <- data.frame(y = d$yf, off = off, X); f <- as.formula(paste("y ~", if (ncol(X)) paste(colnames(X), collapse = "+") else "1", "+ offset(off)"))
    m <- clm(f, data = dd, link = link, control = clm.control(gradTol = 1e-9, relTol = 1e-12, maxIter = 500)); k <- length(m$alpha)
    list(m2ll = -2 * as.numeric(logLik(m)), coef = m$beta, se = if (ncol(X)) sqrt(diag(vcov(m)))[-(1:k)] else numeric(0), alpha = m$alpha, m = m) },
  cox = function(d) function(X, off) {
    dd <- data.frame(t = d$t, e = d$e, off = off, X); if (!is.null(d$strata)) dd$s <- d$strata
    rhs <- c(if (ncol(X)) colnames(X), "offset(off)", if (!is.null(d$strata)) "strata(s)")
    m <- coxph(as.formula(paste("Surv(t, e) ~", paste(rhs, collapse = "+"))), data = dd, ties = "efron", control = coxph.control(eps = 1e-13, iter.max = 200))
    list(m2ll = -2 * tail(m$loglik, 1), coef = coef(m), se = if (ncol(X)) sqrt(diag(vcov(m))) else numeric(0), m = m) })
fitters$probit <- function(d) fitters$clm(d, "probit")

# ---- Firth logistic regression from the formulas. X0: matrix with the intercept. `held`: named values held fixed.
firth_fit <- function(y, X0, held = numeric(0), pen = X0) {
  free <- setdiff(colnames(X0), names(held)); b0 <- setNames(rep(0, ncol(X0)), colnames(X0)); b0[names(held)] <- held
  pll <- function(bf) { b <- b0; b[free] <- bf; eta <- drop(X0 %*% b); p <- plogis(eta)
    ll <- sum(y * eta - log1p(exp(eta))); W <- p * (1 - p); ll + 0.5 * as.numeric(determinant(crossprod(pen * sqrt(W)), logarithm = TRUE)$modulus) }
  # modified score (Firth 1993): U*(b) = X'(y - p + h (1/2 - p)), h the hat values of the penalty design
  score <- function(bf) { b <- b0; b[free] <- bf; p <- plogis(drop(X0 %*% b)); W <- p * (1 - p); Xw <- pen * sqrt(W)
    h <- rowSums((Xw %*% solve(crossprod(Xw))) * Xw); drop(crossprod(pen, y - p + h * (0.5 - p)))[free] }
  start <- rep(0, length(free))
  o <- nlminb(start, function(bf) -pll(bf), gradient = function(bf) -score(bf), control = list(rel.tol = 1e-15, x.tol = 1e-13, abs.tol = 0, iter.max = 2000, eval.max = 4000))
  b <- b0; b[free] <- o$par
  p <- plogis(drop(X0 %*% b)); V <- solve(crossprod(X0 * sqrt(p * (1 - p))))
  list(pll = -o$objective, coef = b, se = sqrt(diag(V)), dev = -2 * sum(y * drop(X0 %*% b) - log1p(exp(drop(X0 %*% b)))))
}
# A Firth "fitter" in the shape of the others: X are the columns kept, `penX` the larger model whose penalty is used
# (the columns not in X are held at 0 inside it); m2ll = -2 * penalised log-likelihood.
firth_fitter <- function(d) function(X, off, penX = X) {
  P0 <- cbind(`(Intercept)` = 1, penX); gone <- setdiff(colnames(penX), colnames(X))
  if (any(off != 0)) stop("firth: offsets are passed as held coefficients")
  f <- firth_fit(d$y, P0, held = setNames(rep(0, length(gone)), gone))
  list(m2ll = -2 * f$pll, coef = f$coef[colnames(X)], se = f$se[colnames(X)], dev = f$dev)
}

# ---- designs
mm <- function(d, codeA, refB, refC) {   # refB / refC: a level (treatment, that reference) or NULL (contr.sum)
  A <- factor(d$A, levels = d$lvA); fs <- list(A = A); cons <- list(A = if (codeA == "sum") "contr.sum" else "contr.treatment")
  add <- function(nm, v, ref) { f <- factor(v); if (!is.null(ref)) f <- relevel(f, ref); fs[[nm]] <<- f; cons[[nm]] <<- if (is.null(ref)) "contr.sum" else "contr.treatment" }
  add("B", d$B, refB); if (!is.null(d$C)) add("C", d$C, refC)
  form <- if (is.null(d$C)) ~ A * B else ~ A * B * C
  X <- model.matrix(form, data = as.data.frame(fs), contrasts.arg = cons); asg <- attr(X, "assign")[-1]; X <- X[, -1, drop = FALSE]
  tl <- attr(terms(form), "term.labels"); orig <- colnames(X); colnames(X) <- paste0("x", seq_len(ncol(X)))
  list(X = X, term = tl[asg], terms = tl, orig = orig)
}
lrp <- function(stat, df, fam, full) if (fam == "qp") pf(stat / df / full$disp, df, full$dfr, lower.tail = FALSE) else pchisq(stat, df, lower.tail = FALSE)
val <- function(stat, df, fam, full) if (fam == "qp") stat / df / full$disp else stat
order_terms <- function(tl) tl[order(-lengths(strsplit(tl, ":")), match(tl, tl))]
contains <- function(t, u) u != t && all(strsplit(t, ":")[[1]] %in% strsplit(u, ":")[[1]])

# Type III rows by dropping the term's columns from the contr.sum matrix; Type II rows by dropping the term and
# the terms that contain it (the spans are those of the formulas; for nb they are re-checked by formulas below).
tests <- function(d, fam, firth = FALSE) {
  S <- mm(d, "sum", NULL, NULL); fit <- if (firth) firth_fitter(d) else fitters[[fam]](d); zero <- rep(0, length(d$y))
  full <- fit(S$X, zero)
  sub <- function(drop, penDrop = character(0)) { keep <- !(S$term %in% drop); if (firth) fit(S$X[, keep, drop = FALSE], zero, penX = S$X[, !(S$term %in% penDrop), drop = FALSE]) else fit(S$X[, keep, drop = FALSE], zero) }
  rows <- function(type) lapply(order_terms(S$terms), function(t) {
    rel <- if (type == 2) Filter(function(u) contains(t, u), S$terms) else character(0)
    big <- if (length(rel)) sub(rel, rel) else full; small <- sub(c(rel, t), rel); df <- sum(S$term == t); stat <- small$m2ll - big$m2ll
    bigq <- if (fam == "qp") full else big
    list(term = t, df = df, value = val(stat, df, fam, bigq), p = lrp(stat, df, fam, bigq)) })
  list(full = full, t3 = rows(3), t2 = rows(2))
}
decide <- function(rows, three) {
  p <- function(t) Filter(function(r) r$term == t, rows)[[1]]$p < 0.05
  if (!three) return(if (p("A:B")) 1L else integer(0))
  if (p("A:B:C")) return(1:2); ab <- p("A:B"); ac <- p("A:C")
  if (ab && ac) 1:2 else if (ab) 1L else if (ac) 2L else integer(0)
}
# Profile interval and LR (or F) P for the column `cn` of X.
prof <- function(d, fam, X, cn, firth = FALSE) {
  zero <- rep(0, length(d$y)); fit <- if (firth) firth_fitter(d) else fitters[[fam]](d); full <- fit(X, zero)
  b <- full$coef[[cn]]; se <- full$se[[cn]]; Xr <- X[, setdiff(colnames(X), cn), drop = FALSE]
  disp <- if (fam == "qp") full$disp else 1
  stat <- if (firth) function(v) { f <- firth_fit(d$y, cbind(`(Intercept)` = 1, X), held = setNames(v, cn)); (-2 * f$pll - full$m2ll) }
          else function(v) (fit(Xr, v * X[, cn])$m2ll - full$m2ll) / disp
  crit <- if (fam == "qp") qt(0.975, full$dfr) else qnorm(0.975)
  root <- function(v) sign(v - b) * sqrt(max(stat(v), 0))
  edge <- function(dir) { v <- b; repeat { w <- v + dir * 0.5 * se; if (stat(w) > crit^2) return(c(v, w)); v <- w } }
  lo <- uniroot(function(v) root(v) + crit, sort(edge(-1)), tol = 1e-12)$root
  hi <- uniroot(function(v) root(v) - crit, sort(edge(1)), tol = 1e-12)$root
  s0 <- stat(0); p <- if (fam == "qp") pf(s0, 1, full$dfr, lower.tail = FALSE) else pchisq(s0, 1, lower.tail = FALSE)
  list(logEstimate = b, se = se, lower = lo, upper = hi, value = s0, p = p)
}
contrasts_at <- function(d, fam, at, firth = FALSE) {
  lv <- list(sort(unique(d$B)), if (!is.null(d$C)) sort(unique(d$C)))
  grid <- if (length(at)) expand.grid(lapply(rev(at), function(k) lv[[k]]), stringsAsFactors = FALSE) else data.frame(dummy = 1)
  rows <- list()
  for (g in seq_len(nrow(grid))) {
    ref <- list(NULL, NULL); if (length(at)) for (j in seq_along(at)) ref[[rev(at)[j]]] <- grid[g, j]
    R <- mm(d, "treatment", ref[[1]], ref[[2]])
    for (t in d$lvA[-1]) { cn <- colnames(R$X)[match(paste0("A", t), R$orig)]; pr <- prof(d, fam, R$X, cn, firth)
      rows[[length(rows) + 1]] <- c(list(target = t, atB = ref[[1]], atC = ref[[2]]), pr) }
  }
  ph <- p.adjust(sapply(rows, `[[`, "p"), "holm"); for (i in seq_along(rows)) rows[[i]]$pHolm <- ph[i]
  rows
}
simple_interactions <- function(d, fam, firth = FALSE) {
  lvC <- sort(unique(d$C)); zero <- rep(0, length(d$y)); fit <- if (firth) firth_fitter(d) else fitters[[fam]](d)
  out <- lapply(lvC, function(cc) { R <- mm(d, "treatment", NULL, cc); full <- fit(R$X, zero); keep <- R$term != "A:B"
    small <- if (firth) fit(R$X[, keep, drop = FALSE], zero, penX = R$X) else fit(R$X[, keep, drop = FALSE], zero)
    df <- sum(!keep); stat <- small$m2ll - full$m2ll; list(atC = cc, df = df, value = val(stat, df, fam, full), p = lrp(stat, df, fam, full)) })
  ph <- p.adjust(sapply(out, `[[`, "p"), "holm"); for (i in seq_along(out)) out[[i]]$pHolm <- ph[i]
  out
}
run <- function(d, fam, firth = FALSE, at = NULL) {
  three <- !is.null(d$C); tt <- tests(d, fam, firth)
  if (is.null(at)) at <- if (isTRUE(d$eachLevel)) (if (three) 1:2 else 1L) else decide(tt$t3, three)
  list(t3 = tt$t3, t2 = tt$t2, at = at, contrasts = contrasts_at(d, fam, at, firth),
       simpleInteractions = if (three && length(at) == 2) simple_interactions(d, fam, firth) else NULL, full = tt$full)
}
strip <- function(r) { r$full <- NULL; r }
car_rows <- function(m, type) { a <- suppressWarnings(as.data.frame(Anova(m, type = type, test.statistic = "LR")))
  a <- a[!(rownames(a) %in% c("(Intercept)", "Residuals")), ]; lapply(seq_len(nrow(a)), function(i) list(term = rownames(a)[i], df = a[i, grep("^Df", names(a))], value = a[i, grep("LR", names(a))], p = a[i, grep("^Pr", names(a))])) }
frame <- function(d) { x <- data.frame(A = factor(d$A, levels = d$lvA), B = factor(d$B)); if (!is.null(d$C)) x$C <- factor(d$C); x }
with_sum <- function(expr) { old <- options(contrasts = c("contr.sum", "contr.poly")); on.exit(options(old)); expr }

set.seed(20261119)
cell <- function(nA, nper) { g <- expand.grid(C = c("x", "z"), B = c("f", "m"), A = nA, stringsAsFactors = FALSE); i <- rep(seq_len(nrow(g)), nper); g[i, c("A", "B", "C")] }
lvl <- function(A, ctl) c(ctl, setdiff(sort(unique(A)), ctl))
out <- list()

# ================= counts =================
nbset <- function(name, g, mu, size, expo = NULL, ctl = NULL, eachLevel = FALSE, draw = NULL) {
  y <- if (is.null(draw)) rnbinom(nrow(g), size = size, mu = mu * (if (is.null(expo)) 1 else expo)) else draw
  d <- list(name = name, A = g$A, B = g$B, C = g$C, y = y, exposure = expo, off = if (is.null(expo)) rep(0, nrow(g)) else log(expo), eachLevel = eachLevel)
  d$lvA <- lvl(d$A, if (is.null(ctl)) sort(unique(d$A))[1] else ctl); d }
nbref <- function(d) {
  S <- mm(d, "sum", NULL, NULL); zero <- rep(0, length(d$y))
  full <- tryCatch(fitters$nb(d)(S$X, zero), warning = function(w) NULL)
  fam <- if (is.null(full) || full$theta > 1e6) "poisson" else "nb"
  r <- run(d, fam); x <- frame(d); x$y <- d$y; x$off <- d$off
  res <- list(name = d$name, data = d[c("A", "B", "C", "y", "exposure")], control = d$lvA[1], eachLevel = d$eachLevel, family = fam,
              theta = r$full$theta, seTheta = r$full$seTheta, logLik = if (fam == "nb") -r$full$m2ll / 2 else as.numeric(logLik(r$full$m)))
  if (fam == "nb") {
    # Type II re-checked by formulas (theta re-estimated in each fit)
    f2 <- function(rhs) -2 * as.numeric(logLik(glm.nb(as.formula(paste("y ~", rhs, "+ offset(off)")), data = x, control = gc1)))
    res$type2Formula <- list(`A:B` = f2("A+B+C+A:C+B:C") - f2("(A+B+C)^2"), A = f2("B*C") - f2("A+B*C"), C = f2("A*B") - f2("A*B+C"))
    m <- with_sum(glm.nb(y ~ A * B * C + offset(off), data = x, control = gc1)); ca <- car_rows(m, 3)
    res$thetaHeld <- Filter(function(q) q$term == "A:B:C", ca)[[1]]; res$carType3 <- ca
  }
  q <- run(d, "qp", at = r$at); res$quasi <- c(strip(q), list(dispersion = q$full$disp, df = q$full$dfr))
  pz <- fitters$poisson(d)(S$X, zero)$m; res$pearsonRatio <- pdisp(pz)
  c(res, strip(r))
}
g <- cell(c("ctl", "trt"), 8)
d1 <- nbset("nb_three_way_interaction", g, 8 * ifelse(g$A == "trt", 1.3, 1) * ifelse(g$A == "trt" & g$B == "m" & g$C == "z", 5, 1) * ifelse(g$C == "z", 1.2, 1), 6)
g <- cell(c("ctl", "hi", "lo"), 6); g <- g[-c(3, 17, 18, 40, 55, 70), ]
ex <- round(runif(nrow(g), 2, 9), 1)
d2 <- nbset("nb_unequal_exposure", g, 1.4 * c(ctl = 1, lo = 1.5, hi = 2.4)[g$A] * ifelse(g$B == "m", 1.3, 1), 3, expo = ex)
g <- cell(c("mut", "wt"), 7)
d3 <- nbset("nb_two_way_control", g, 9 * ifelse(g$A == "mut" & g$B == "m", 3.2, 1) * ifelse(g$C == "z", 0.8, 1), 8, ctl = "wt")
g <- cell(c("ctl", "trt"), 6)
d4 <- nbset("nb_poisson_fallback", g, NULL, NULL, draw = rbinom(nrow(g), 20, ifelse(g$A == "trt", 0.5, 0.3)), eachLevel = TRUE)
out$counts <- lapply(list(d1, d2, d3, d4), nbref)

# ================= scores =================
ordset <- function(name, g, eta, labels, eachLevel = FALSE) {
  lat <- eta + rlogis(nrow(g)); cut <- c(-Inf, seq(-1.2, 1.6, length.out = length(labels) - 1), Inf); y <- labels[findInterval(lat, cut)]
  d <- list(name = name, A = g$A, B = g$B, C = g$C, y = y, scoreLevels = labels, yf = factor(y, levels = labels, ordered = TRUE), eachLevel = eachLevel); d$lvA <- lvl(d$A, sort(unique(d$A))[1]); d }
ordref <- function(d) {
  r <- run(d, "clm"); x <- frame(d); x$y <- d$yf
  # car refits a polr model under the contrasts in force when Anova is called, so contr.sum must still be set then
  car <- with_sum({ m <- polr(y ~ A * B * C, data = x, Hess = TRUE, control = list(reltol = 1e-15, maxit = 5000)); list(t3 = car_rows(m, 3), t2 = car_rows(m, 2)) })
  pb <- run(d, "probit", at = r$at)
  c(list(name = d$name, data = d[c("A", "B", "C", "y")], scoreLevels = d$scoreLevels, control = d$lvA[1], eachLevel = d$eachLevel, logLik = -r$full$m2ll / 2, thresholds = unname(r$full$alpha),
         car = car, probit = strip(pb)), strip(r))
}
g <- cell(c("ctl", "trt"), 14)
o1 <- ordset("ord_three_way_interaction", g, ifelse(g$A == "trt", 0.4, 0) + ifelse(g$A == "trt" & g$B == "m" & g$C == "z", 2.6, 0) + ifelse(g$B == "m", -0.3, 0), c("none", "mild", "moderate", "severe"))
g <- cell(c("ctl", "d1", "d2"), 10); g <- g[-c(5, 6, 31, 62, 63, 64, 99), ]
o2 <- ordset("ord_unequal_main", g, c(ctl = 0, d1 = 0.9, d2 = 1.7)[g$A] + ifelse(g$C == "z", 0.6, 0), c("1", "2", "3", "4", "5"))
g <- cell(c("ctl", "trt"), 12)
o3 <- ordset("ord_each_level", g, ifelse(g$A == "trt", 1.0, 0), c("low", "mid", "high"), eachLevel = TRUE)
out$scores <- lapply(list(o1, o2, o3), ordref)

# ================= yes/no =================
binset <- function(name, g, p, eachLevel = FALSE, two = FALSE, y = NULL) {
  d <- list(name = name, A = g$A, B = g$B, C = if (two) NULL else g$C, y = if (is.null(y)) rbinom(nrow(g), 1, p) else y, eachLevel = eachLevel); d$lvA <- lvl(d$A, sort(unique(d$A))[1]); d }
binref <- function(d, firth = FALSE) {
  r <- run(d, "logit", firth); x <- frame(d); x$y <- d$y
  res <- list(name = d$name, data = d[c("A", "B", "C", "y")], control = d$lvA[1], eachLevel = d$eachLevel, firth = firth)
  if (!firth) { m <- with_sum(glm(as.formula(if (is.null(d$C)) "y ~ A * B" else "y ~ A * B * C"), data = x, family = binomial(), control = gc1))
    res$car <- list(t3 = car_rows(m, 3), t2 = car_rows(m, 2)); res$logLik <- as.numeric(logLik(m)); res$deviance <- deviance(m) }
  else res$deviance <- r$full$dev
  c(res, strip(r))
}
g <- cell(c("ctl", "trt"), 30)
b1 <- binset("bin_three_way_interaction", g, plogis(-0.5 + ifelse(g$A == "trt", 0.3, 0) + ifelse(g$A == "trt" & g$B == "m" & g$C == "z", 2.4, 0) + ifelse(g$C == "z", -0.4, 0)))
g <- cell(c("ctl", "hi", "lo"), 22); g <- g[-c(1, 2, 50, 51, 52, 120, 200, 201), ]
b2 <- binset("bin_unequal_main", g, plogis(-0.6 + c(ctl = 0, lo = 0.7, hi = 1.5)[g$A] + ifelse(g$B == "m", 0.4, 0)))
g <- expand.grid(B = c("p", "q", "r"), A = c("ctl", "trt"), stringsAsFactors = FALSE); g <- g[rep(1:6, each = 25), ]; g$C <- NA
b3 <- binset("bin_two_factor", g, plogis(-0.4 + ifelse(g$A == "trt" & g$B == "r", 2.2, 0) + ifelse(g$B == "q", 0.3, 0)), two = TRUE)
g <- cell(c("ctl", "trt"), 14)
p4 <- plogis(-0.2 + ifelse(g$A == "trt", 0.9, 0)); y4 <- rbinom(nrow(g), 1, p4); y4[g$A == "trt" & g$B == "m" & g$C == "z"] <- 1
b4 <- binset("bin_separated_firth", g, NULL, y = y4)
out$yesno <- c(lapply(list(b1, b2, b3), binref), list(binref(b4, firth = TRUE)))

# ================= times =================
coxset <- function(name, g, hr, cens = 0.2, strata = NULL, round_to = NULL, eachLevel = FALSE) {
  t <- rexp(nrow(g), rate = 0.1 * hr); cc <- rexp(nrow(g), rate = 0.1 * cens / (1 - cens) * mean(hr)); e <- as.integer(t <= cc); t <- pmin(t, cc)
  t <- if (is.null(round_to)) round(t, 3) + 0.001 else ceiling(t / round_to) * round_to
  d <- list(name = name, A = g$A, B = g$B, C = g$C, t = t, e = e, y = t, strata = strata, eachLevel = eachLevel); d$lvA <- lvl(d$A, sort(unique(d$A))[1]); d }
coxref <- function(d) {
  r <- run(d, "cox"); x <- frame(d); x$t <- d$t; x$e <- d$e; if (!is.null(d$strata)) x$s <- d$strata
  f <- as.formula(paste("Surv(t, e) ~ A * B * C", if (!is.null(d$strata)) "+ strata(s)" else ""))
  m <- with_sum(coxph(f, data = x, ties = "efron", control = coxph.control(eps = 1e-13, iter.max = 200)))
  # car gives no likelihood-ratio test for a model with strata (it substitutes Wald): Type II is re-checked by formula fits instead
  f2 <- function(rhs) -2 * tail(coxph(as.formula(paste("Surv(t, e) ~", rhs, if (!is.null(d$strata)) "+ strata(s)" else "")), data = x, ties = "efron", control = coxph.control(eps = 1e-13, iter.max = 200))$loglik, 1)
  c(list(name = d$name, data = d[c("A", "B", "C", "t", "e", "strata")], control = d$lvA[1], eachLevel = d$eachLevel, logLik = tail(m$loglik, 1), events = sum(d$e),
         type2Formula = list(`A:B` = f2("A+B+C+A:C+B:C") - f2("(A+B+C)^2"), A = f2("B*C") - f2("A+B*C"), C = f2("A*B") - f2("A*B+C")),
         car = if (is.null(d$strata)) list(t3 = car_rows(m, 3), t2 = car_rows(m, 2)) else NULL), strip(r))
}
g <- cell(c("ctl", "trt"), 20)
c1 <- coxset("cox_three_way_interaction", g, ifelse(g$A == "trt", 1.2, 1) * ifelse(g$A == "trt" & g$B == "m" & g$C == "z", 6, 1) * ifelse(g$B == "m", 0.8, 1))
g <- cell(c("ctl", "hi", "lo"), 14); g <- g[-c(2, 3, 30, 75, 76, 140, 141, 142), ]
c2 <- coxset("cox_unequal_ties_strata", g, c(ctl = 1, lo = 1.6, hi = 2.6)[g$A] * ifelse(g$C == "z", 1.4, 1), strata = sample(c("batch1", "batch2"), nrow(g), replace = TRUE), round_to = 1)
g <- cell(c("ctl", "trt"), 12)
c3 <- coxset("cox_each_level", g, ifelse(g$A == "trt", 2, 1), cens = 0.1, round_to = 0.5, eachLevel = TRUE)
out$times <- lapply(list(c1, c2, c3), coxref)

out$source <- paste("R", getRversion(), "MASS", packageVersion("MASS"), "car", packageVersion("car"), "ordinal", packageVersion("ordinal"), "survival", packageVersion("survival"))
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, null = "null", na = "null", pretty = TRUE), "refs-threefactor.json")
for (k in c("counts", "scores", "yesno", "times")) for (s in out[[k]]) cat(s$name, "at:", s$at, " top p:", s$t3[[1]]$p, "\n")
