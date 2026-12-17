# Reference numbers from R for test/r.test.mjs. Run from tally/engine/ordinal:
#   Rscript test/r.R > test/r.json
# R 4.3 with MASS (polr, profile confint) and nnet (multinom), from Ubuntu's archive.
suppressMessages({ library(MASS); library(nnet) })
num <- function(v) paste0("[", paste(sprintf("%.17g", v), collapse = ","), "]")
str <- function(v) paste0("[", paste0('"', v, '"', collapse = ","), "]")
set.seed(20261119)
g9x <- c(0.2,1.5,-0.3,2.1,0.8,-1.2,1.1,0.4,2.6,-0.7,1.9,0,-1.5,1.3,0.6,2.3,-0.9,0.9,1.7,-0.1,0.3,2,-0.5,1.4,0.7,-1,1,2.4,-0.2,0.5)
g9y <- c(1,2,1,3,2,1,3,1,3,1,2,2,1,2,1,3,1,2,3,2,1,3,1,3,2,2,2,2,1,3)
# A: 60 rows, a number and a three-level factor, four ordered levels
ax <- round(rnorm(60), 3); ag <- sample(c("a", "b", "c"), 60, TRUE)
ay <- cut(0.9 * ax + c(a = 0, b = 0.7, c = -0.5)[ag] + rlogis(60), c(-Inf, -1, 0.3, 1.5, Inf), labels = FALSE)
# B: 45 rows, two numbers on different scales, three levels
bx <- round(rnorm(45, 50, 10), 2); bz <- round(runif(45), 3)
by <- cut(0.08 * (bx - 50) - 1.5 * bz + rnorm(45), c(-Inf, -0.8, 0.4, Inf), labels = FALSE)
sets <- list(
  G9 = list(data = data.frame(y = g9y, x = g9x), terms = "x"),
  A = list(data = data.frame(y = ay, x = ax, g = ag), terms = c("x", "g")),
  B = list(data = data.frame(y = by, x = bx, z = bz), terms = c("x", "z")))
ctl <- list(reltol = 1e-15, maxit = 10000)
# polr (optim BFGS, Hessian by differencing) and multinom (BFGS) lose digits when a predictor sits
# far from 0 (B: x near 50): its SEs moved by 3e-4. So each fit is made on numeric predictors
# centred on their means, an exact reparametrisation, and mapped back with est = T th,
# cov = T V T'. The uncentred R output is kept as "raw" and checked loosely.
centre <- function(d, terms) { mu <- sapply(terms, function(k) if (is.numeric(d[[k]])) mean(d[[k]]) else 0); for (k in terms) if (mu[k] != 0) d[[k]] <- d[[k]] - mu[k]; list(d = d, mu = mu) }
# mean of each model-matrix column (0 for factor dummies, which are not shifted)
colmu <- function(names, mu) sapply(names, function(n) if (n %in% names(mu)) mu[[n]] else 0)
out <- c()
for (id in names(sets)) {
  s <- sets[[id]]; d <- s$data; d$y <- factor(d$y, ordered = TRUE)
  f <- reformulate(s$terms, "y")
  dat <- paste0('"data":{', paste(sapply(names(s$data), function(k) paste0('"', k, '":', if (is.numeric(s$data[[k]])) num(s$data[[k]]) else str(s$data[[k]]))), collapse = ","), '}')
  parts <- c(paste0('"id":"', id, '"'), paste0('"terms":', str(s$terms)), dat)
  for (link in c("logistic", "probit")) {
    raw <- polr(f, d, method = link, Hess = TRUE, control = ctl)
    cd <- centre(d, s$terms); m <- polr(f, cd$d, method = link, Hess = TRUE, control = ctl)
    b <- coef(m); p <- length(b); J1 <- length(m$zeta); mu <- colmu(names(b), cd$mu)
    T <- diag(p + J1); T[p + seq_len(J1), seq_len(p)] <- matrix(mu, J1, p, byrow = TRUE) # zeta = zeta_c + sum b mu
    est <- T %*% c(b, m$zeta); v <- T %*% vcov(m) %*% t(T)
    ci <- suppressMessages(confint(m, level = 0.95)) # slopes: unchanged by centring
    m$zeta <- est[p + seq_len(J1)]
    if (is.null(dim(ci))) ci <- matrix(ci, 1)
    parts <- c(parts, paste0('"polr_', if (link == "logistic") "logit" else "probit", '":{',
      '"names":', str(names(coef(m))), ',"coefficients":', num(coef(m)), ',"zeta":', num(m$zeta),
      ',"se":', num(sqrt(diag(v))[seq_along(coef(m))]), ',"seZeta":', num(sqrt(diag(v))[length(coef(m)) + seq_along(m$zeta)]),
      ',"logLik":', num(as.numeric(logLik(m))), ',"lower":', num(ci[, 1]), ',"upper":', num(ci[, 2]),
      ',"raw":{"coefficients":', num(coef(raw)), ',"zeta":', num(raw$zeta), ',"se":', num(sqrt(diag(vcov(raw)))), '}}'))
  }
  dm <- s$data; dm$y <- factor(dm$y)
  mfit <- function(d) multinom(f, d, Hess = TRUE, trace = FALSE, reltol = 1e-15, abstol = 1e-300, maxit = 10000)
  raw <- mfit(dm); cd <- centre(dm, s$terms); mm <- mfit(cd$d)
  cc <- coef(mm); if (is.null(dim(cc))) cc <- matrix(cc, 1, dimnames = list(NULL, names(coef(mm))))
  q <- ncol(cc); K <- nrow(cc); mu <- colmu(colnames(cc), cd$mu)
  Tq <- diag(q); Tq[1, -1] <- -mu[-1]; T <- kronecker(diag(K), Tq) # intercept = intercept_c - sum b mu
  est <- T %*% as.vector(t(cc)); v <- T %*% vcov(mm) %*% t(T)
  cf <- matrix(est, K, byrow = TRUE); se <- matrix(sqrt(diag(v)), K, byrow = TRUE)
  rc <- coef(raw); rs <- summary(raw)$standard.errors
  parts <- c(parts, paste0('"multinom":{"columns":', str(colnames(coef(mm))), ',"coefficients":[', paste(apply(cf, 1, num), collapse = ","),
    '],"se":[', paste(apply(se, 1, num), collapse = ","), '],"logLik":', num(as.numeric(logLik(mm))), ',"raw":{"coefficients":', num(as.vector(t(rc))), ',"se":', num(as.vector(t(rs))), '}}'))
  out <- c(out, paste0("{", paste(parts, collapse = ","), "}"))
}
cat(paste0('{"source":"', R.version.string, '; MASS ', packageVersion("MASS"), '; nnet ', packageVersion("nnet"), '","cases":[\n', paste(out, collapse = ",\n"), "\n]}\n"))
