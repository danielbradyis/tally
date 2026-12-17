# Reference numbers for test/po4.test.mjs (ordinal-7): marginal effects of partial proportional-odds
# fits (slopes of numbers and contrasts of factors) at given rows and averaged over the data, with
# delta-method SEs, and the rows at which an effect's cumulative probabilities cross. Run from
# tally/engine/ordinal:
#   R_LIBS=/tmp/Rlib Rscript test/r-po4.R > test/r-po4.json
# R with VGAM, numDeriv, jsonlite (CRAN). References only (VGAM is GPL); no code from it is in
# ordinal.mjs. The fits, covariance and helpers come from test/r-po3.R (its definitions only);
# cases A and C are read from test/r-po2.json (data stored there).
# Hand route: each effect is a function of the parameters q that rebuilds model.matrix from new data:
# a slope is dP/dv by the chain rule, f(eta) times (dX/dv) b with dX/dv from model.matrix differenced
# centrally in v (exact to degree 2; a nested numDeriv derivative in v was tried and lost 1.3e-5 on
# SEs, against 1e-11 for this route); a contrast is the difference of the predicted
# probabilities with every row set to each level. SEs: G V G' with G = numDeriv jacobian (Richardson)
# of the effect in q and V = -H^-1 at the polished fit. VGAM margeff gives the slopes of columns
# that enter linearly (estimates only).
suppressMessages({ library(VGAM); library(numDeriv); library(jsonlite) })
src <- readLines("test/r-po3.R"); eval(parse(text = src[11:104]))
R2 <- fromJSON("test/r-po2.json", simplifyVector = FALSE)
caseOf <- function(id) { cs <- Filter(function(x) x$id == id, R2$cases)[[1]]; cs$factors <- lapply(cs$model$factors, unlist); cs }

margHand <- function(S, newd, vars, facs, rowsToo) {
  lk <- S$lk; K <- lk$K; Fc <- if (S$link == "logit") plogis else pnorm
  tt <- delete.response(terms(S$f))
  etaOf <- function(q, nd) sweep(model.matrix(tt, nd)[, -1, drop = FALSE] %*% lk$expandB(q), 2, q[1:K], "+")
  probs <- function(q, nd) { cum <- cbind(0, Fc(etaOf(q, nd)), 1); t(apply(cum, 1, diff)) }
  crossRows <- function(nd) which(apply(etaOf(S$q0, nd), 1, function(e) any(diff(e) <= 0))) - 1  # 0-based, as Tally
  n <- nrow(newd); J <- K + 1
  # One Jacobian of the whole n x J effect in q; the average's gradient is the mean of the rows' (linear).
  se <- function(G) I(num(sqrt(pmax(0, diag(G %*% S$V %*% t(G))))))
  pack <- function(eff, crossing) {
    if (!is.null(crossing)) return(list(crossing = crossing))
    E <- eff(S$q0); G <- jacobian(function(q) as.vector(eff(q)), S$q0)  # row (i, k) at i + (k - 1) n
    Gk <- function(i) G[i + (0:(J - 1)) * n, , drop = FALSE]
    Ga <- Reduce(`+`, lapply(seq_len(n), Gk)) / n
    out <- list(average = list(estimate = I(num(colMeans(E))), se = se(Ga)))
    if (rowsToo) out$rows <- lapply(seq_len(n), function(i) list(estimate = I(num(E[i, ])), se = se(Gk(i))))
    out
  }
  out <- list()
  for (v in vars) {
    if (v %in% names(facs)) {
      lv <- facs[[v]]; set <- function(l) { nd <- newd; nd[[v]] <- factor(rep(l, n), levels = lv); nd }
      from <- crossRows(set(lv[1]))
      for (l in lv[-1]) { to <- crossRows(set(l))
        eff <- function(q) probs(q, set(l)) - probs(q, set(lv[1]))
        out[[length(out) + 1]] <- c(list(variable = v, type = "contrast", from = lv[1], to = l),
          pack(eff, if (length(from) || length(to)) list(from = I(from), to = I(to)) else NULL)) }
    } else {
      # chain rule: d eta_ij / dv = (dX_i / dv) b_j, with dX/dv from model.matrix differenced centrally
      # in v (exact for columns of degree 2 or less in v; all columns here are degree 1)
      fd <- if (S$link == "logit") dlogis else dnorm
      sh <- function(t) { nd <- newd; nd[[v]] <- nd[[v]] + t; model.matrix(tt, nd)[, -1, drop = FALSE] }
      Dx <- (sh(1) - sh(-1)) / 2
      eff <- function(q) { e <- etaOf(q, newd); de <- Dx %*% lk$expandB(q); u <- cbind(0, fd(e) * de, 0); u[, -1, drop = FALSE] - u[, -(J + 1), drop = FALSE] }
      cr <- crossRows(newd)
      out[[length(out) + 1]] <- c(list(variable = v, type = "slope"), pack(eff, if (length(cr)) I(cr) else NULL))
    }
  }
  out
}

specs <- list(list(id = "A", relax = "g", link = "logit", vars = c("x", "g"), lin = "x"),
              list(id = "A", relax = "x", link = "probit", vars = c("x", "g"), lin = "x"),
              list(id = "C", relax = "w", link = "logit", vars = c("x", "w", "s"), lin = "w"))
atRows <- c(1, 2, 3, 7)
res <- list()
for (sp in specs) {
  cs <- caseOf(sp$id); S <- partialSetup(cs, sp$relax, sp$link); S$link <- sp$link
  facs <- cs$factors; d <- S$d; at <- d[atRows, , drop = FALSE]
  own <- margHand(S, d, sp$vars, facs, FALSE); given <- margHand(S, at, sp$vars, facs, TRUE)
  # VGAM margeff: d P / d column for a column that enters linearly; vglm polished by its own iterations.
  vg <- tryCatch({ m <- vglm(S$f, cumulative(link = paste0(sp$link, "link"), parallel = as.formula(paste("FALSE ~", sp$relax))), data = d, control = vglm.control(epsilon = 1e-13, maxit = 200))
    me <- margeff(m)  # (M + 1) x columns x n
    list(logLik = as.numeric(logLik(m)), column = sp$lin, average = I(num(apply(me[sp$lin, , ], 1, mean))), rows = lapply(atRows, function(i) I(num(me[sp$lin, , i])))) },
    error = function(e) list(error = conditionMessage(e)))
  r <- list(id = sp$id, relax = sp$relax, link = sp$link, logLik = S$l0, atRows = I(atRows), own = own, given = given, vglm = vg)
  if (sp$relax == "x") {
    # x relaxed: a row far out in x at which the cumulative probabilities cross (x doubled from 1
    # until they do), between two valid rows; every effect touching that row is refused.
    tt <- delete.response(terms(S$f)); far <- 1
    crosses <- function(nd) any(apply(sweep(model.matrix(tt, nd)[, -1, drop = FALSE] %*% S$lk$expandB(S$q0), 2, S$q0[1:S$lk$K], "+"), 1, function(e) any(diff(e) <= 0)))
    mk <- function(x, g) data.frame(x = x, g = factor(g, levels = facs$g))
    while (!crosses(mk(far, "a")) && far < 1e9) far <- far * 2
    farAt <- rbind(mk(0, "a"), mk(far, "a"), mk(-1, "b"))
    r$far <- list(at = list(x = I(farAt$x), g = I(as.character(farAt$g))), effects = margHand(S, farAt, sp$vars, facs, TRUE))
  }
  res[[length(res) + 1]] <- r
}
cat(toJSON(list(source = paste("R", getRversion(), "VGAM", packageVersion("VGAM"), "numDeriv", packageVersion("numDeriv")), margins = res),
  digits = I(17), auto_unbox = TRUE, null = "null", na = "null"))
