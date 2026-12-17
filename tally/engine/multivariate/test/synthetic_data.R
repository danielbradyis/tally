# Synthetic stand-ins for R example datasets (19 November 2026). AGENTS.md rule 3 lets Tally store data only under
# the licences in docs/reference/licences.md; iris, USArrests, eurodist (R datasets), dune and dune.env (vegan), wg93 (ca),
# gasoline and oliveoil (pls), OBrienKaiser (carData) and boiler (qcc) come with GPL packages or no stated licence, so
# their values must not be stored. Each function below makes a set of the same shape and character from a fixed seed,
# leaving the caller's random stream untouched. Sourced by make_r_distance.R, make_r_mv3.R and make_r_mv4.R.
withSeed <- function(seed, expr) {
  had <- exists(".Random.seed", globalenv()); if (had) old <- get(".Random.seed", globalenv())
  on.exit(if (had) assign(".Random.seed", old, globalenv()) else rm(".Random.seed", envir = globalenv()))
  set.seed(seed); expr
}
covOf <- function(sd, R) diag(sd) %*% R %*% diag(sd)

# Like iris: 150 by 4, three groups of 50, one decimal, group covariances clearly unequal (Box's M large).
synFlowers <- function() withSeed(101, {
  mu <- rbind(c(5.0, 3.4, 1.5, 0.3), c(5.9, 2.8, 4.3, 1.3), c(6.6, 3.0, 5.5, 2.0))
  sd <- rbind(c(0.35, 0.38, 0.17, 0.11), c(0.52, 0.31, 0.47, 0.20), c(0.64, 0.32, 0.55, 0.27))
  R <- list(matrix(c(1, .7, .3, .3, .7, 1, .2, .2, .3, .2, 1, .3, .3, .2, .3, 1), 4),
            matrix(c(1, .5, .7, .5, .5, 1, .6, .6, .7, .6, 1, .8, .5, .6, .8, 1), 4),
            matrix(c(1, .4, .8, .3, .4, 1, .4, .5, .8, .4, 1, .3, .3, .5, .3, 1), 4))
  X <- do.call(rbind, lapply(1:3, function(k) MASS::mvrnorm(50, mu[k, ], covOf(sd[k, ], R[[k]]))))
  list(X = pmax(round(X, 1), 0.1), group = factor(rep(c("g1", "g2", "g3"), each = 50)))
})

# Like USArrests: 50 by 4, columns on very different scales (so scaled and unscaled PCA differ), positive values.
synRates <- function() withSeed(102, {
  R <- matrix(c(1, .75, .1, .5, .75, 1, .3, .6, .1, .3, 1, .4, .5, .6, .4, 1), 4)
  X <- MASS::mvrnorm(50, c(8, 170, 65, 21), covOf(c(4.4, 83, 14, 9.4), R))
  X <- cbind(round(X[, 1], 1), round(X[, 2]), round(X[, 3]), round(X[, 4], 1))
  pmax(X, c(0.5, 20, 30, 3)[col(X)])
})

# Like eurodist: 21 places, road distances in km = straight line times a winding factor per pair (1.05 to 1.45),
# rounded. The factor breaks the triangle geometry, so the distances are not Euclidean and cmdscale has negative eigenvalues.
synRoads <- function() withSeed(103, {
  P <- cbind(runif(21, 0, 3000), runif(21, 0, 2500))
  D <- as.matrix(dist(P)); W <- matrix(runif(21 * 21, 1.05, 1.45), 21); W[lower.tri(W)] <- t(W)[lower.tri(W)]
  D <- round(D * W); diag(D) <- 0; as.dist(D)
})

# Like dune and dune.env: 20 sites by 30 species, cover classes 0 to 9 (about two thirds zeros) along a gradient set
# by A1 (soil depth, 2.8 to 11.5) and Management (4 levels); Use (3 levels) crossed unevenly with Management.
synMeadow <- function() withSeed(104, {
  mg <- rep(c("M1", "M2", "M3", "M4"), c(3, 5, 6, 6))
  use <- c("U1", "U2", "U3", "U1", "U1", "U2", "U3", "U3", "U1", "U1", "U1", "U1", "U2", "U3", "U2", "U2", "U2", "U2", "U2", "U3")
  A1 <- round(pmin(pmax(exp(rnorm(20, log(4.6), 0.35)), 2.8), 11.5), 1)
  gr <- as.numeric(scale(log(A1))) + c(M1 = -1, M2 = -0.3, M3 = 1.2, M4 = 0.2)[mg] + c(U1 = 0.3, U2 = 0, U3 = -0.4)[use]
  repeat {
    opt <- runif(30, -2.5, 2.5); tol <- runif(30, 0.3, 0.8); top <- runif(30, 2, 8)
    Y <- sapply(1:30, function(j) pmin(rpois(20, top[j] * exp(-(gr - opt[j])^2 / (2 * tol[j]^2))), 9))
    if (all(colSums(Y) > 0) && all(rowSums(Y) > 0)) break
  }
  list(Y = Y, env = data.frame(A1 = A1, Management = factor(mg), Use = factor(use)))
})

# Like wg93: 871 answers to four questions on a five-point scale ("1" to "5"), driven by one shared attitude so that
# the questions are associated (adjusted MCA inertias exist).
synSurvey <- function() withSeed(105, {
  z <- rnorm(871); load <- c(0.75, 0.6, 0.5, 0.65)
  D <- lapply(1:4, function(j) { u <- load[j] * z + sqrt(1 - load[j]^2) * rnorm(871)
    cut(u, c(-Inf, qnorm(cumsum(c(0.12, 0.25, 0.28, 0.22)) + c(0.03, -0.02, 0.01, -0.03) * j), Inf), labels = as.character(1:5)) })
  setNames(as.data.frame(D), c("A", "B", "C", "D"))
})

# Like gasoline (NIR): 60 smooth, strongly collinear spectra at 101 wavelengths (five overlapping bands plus a sloping
# baseline, six decimals) and an octane-like response (83 to 90) depending on two bands.
synSpectra <- function() withSeed(106, {
  w <- seq(0, 1, length.out = 101); cen <- c(0.15, 0.35, 0.5, 0.7, 0.85); wid <- c(0.06, 0.08, 0.05, 0.1, 0.07)
  A <- matrix(rexp(60 * 5, 1), 60) * 0.3 + 0.2; base <- cbind(rnorm(60, 0, 0.03), rnorm(60, 0.1, 0.05))
  X <- A %*% t(sapply(1:5, function(k) exp(-(w - cen[k])^2 / (2 * wid[k]^2)))) + base[, 1] + outer(base[, 2], w)
  X <- round(X + rnorm(length(X), 0, 0.002), 6)
  list(X = X, y = round(86.5 + 4 * (A[, 2] - mean(A[, 2])) - 2.5 * (A[, 4] - mean(A[, 4])) + rnorm(60, 0, 0.25), 1))
})

# Like oliveoil: 16 samples, 5 chemical predictors on very different scales (one near zero) and 6 sensory scores
# (one decimal), both driven by two latent traits, for scaled PLS2.
synTasting <- function() withSeed(107, {
  t <- matrix(rnorm(32), 16)
  Xc <- cbind(0.44 + 0.15 * t[, 1] + 0.03 * rnorm(16), 13.5 + 3 * t[, 1] - 1.5 * t[, 2] + 0.8 * rnorm(16),
              1.75 + 0.2 * t[, 2] + 0.05 * rnorm(16), 0.125 + 0.02 * t[, 2] + 0.005 * t[, 1] + 0.004 * rnorm(16), 0.002 * rnorm(16))
  Ys <- cbind(48 + 14 * t[, 1], 40 - 16 * t[, 1] + 5 * t[, 2], 17 + 5 * t[, 2], 79 + 5 * t[, 1] - 3 * t[, 2], 77 - 6 * t[, 2], 47 + 2.5 * t[, 1])
  Ys <- Ys + matrix(rnorm(96, 0, 2.5), 16)
  list(X = cbind(round(Xc[, 1:2], 2), round(Xc[, 3:5], 3)), Y = round(Ys, 1))
})

# Like OBrienKaiser: 16 subjects, treatment (control, A, B) by gender (F, M) with cells 2, 3 / 2, 2 / 4, 3; 15 integer
# scores (1 to 11) for 3 phases by 5 hours, with a subject effect and treatment-by-phase effects.
synTrial <- function() withSeed(108, {
  trt <- rep(c("control", "control", "A", "A", "B", "B"), c(2, 3, 2, 2, 4, 3)); sex <- rep(c("F", "M", "F", "M", "F", "M"), c(2, 3, 2, 2, 4, 3))
  ph <- rep(1:3, each = 5); hr <- rep(1:5, 3)
  gain <- c(control = 0, A = 1.5, B = 2.5)[trt]
  M <- sapply(1:15, function(k) 4.5 + 0.6 * (sex == "M") + gain * c(0, 1, 1.4)[ph[k]] - 0.25 * (hr[k] - 3)^2 + 0.3 * hr[k])
  Y <- pmin(pmax(round(M + rnorm(16, 0, 1.3) + matrix(rnorm(16 * 15, 0, 0.9), 16)), 1), 11)
  d <- data.frame(treatment = factor(trt, levels = c("control", "A", "B")), gender = factor(sex))
  cbind(d, setNames(as.data.frame(Y), paste0(rep(c("pre", "post", "fup"), each = 5), ".", hr)))
})

# Like boiler: 25 rows of 8 correlated temperatures (integers, about 470 to 545) for a Hotelling chart.
synBoiler <- function() withSeed(109, {
  R <- 0.35 + 0.65 * 0.6^abs(outer(1:8, 1:8, "-"))
  round(MASS::mvrnorm(25, c(522, 513, 536, 521, 503, 512, 477, 476), covOf(c(7, 3, 5, 5, 3, 3, 3, 2.5), R)))
})
