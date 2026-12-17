# Independent R reference for the exact power of Welch's two-sample t test (Moser, Stevens and Watts 1989;
# Moser and Stevens 1992). Written from the definition, not from power.mjs: a double integral over the two
# sample variances (X_i = f_i s_i^2 / sigma_i^2 ~ chi-squared(f_i), independent of the mean difference), with the
# critical value at the Welch-Satterthwaite df of the sample variances; given both variances the rejection
# probability is a normal probability. Plus a seeded simulation of 1e7 trials per case (means and variances drawn
# from their exact sampling distributions). MIT, Copyright (c) 2026 Daniel Brady.
# Run: Rscript test/make_r_welch_exact.R > test/r_welch_exact.json   (base R only; R 4.3.3, about 1 to 2 min)
welch_power <- function(d, n1, n2, r, alpha = 0.05, sides = 2) {
  f1 <- n1 - 1; f2 <- n2 - 1; a <- 1 / n1; b <- r^2 / n2; sdD <- sqrt(a + b)
  # X_i = u_i^2 so the chi-squared density with f_i = 1 is bounded
  lim <- function(f) sqrt(c(qchisq(1e-15, f), qchisq(1e-15, f, lower.tail = FALSE)))
  dens <- function(u, f) 2 * u * dchisq(u^2, f)
  L1 <- lim(f1); L2 <- lim(f2)
  inner <- function(u1) sapply(u1, function(x1) {
    q1 <- a * x1^2 / f1
    g <- function(u2) {
      q2 <- b * u2^2 / f2; se <- sqrt(q1 + q2)
      nu <- (q1 + q2)^2 / (q1^2 / f1 + q2^2 / f2)
      cr <- qt(alpha / sides, nu, lower.tail = FALSE) * se
      p <- pnorm((d - cr) / sdD)
      if (sides == 2) p <- p + pnorm((-d - cr) / sdD)
      dens(u2, f2) * p
    }
    dens(x1, f1) * integrate(g, L2[1], L2[2], rel.tol = 1e-12, abs.tol = 0, subdivisions = 2000L)$value
  })
  integrate(inner, L1[1], L1[2], rel.tol = 1e-11, abs.tol = 0, subdivisions = 2000L)$value
}
welch_sim <- function(d, n1, n2, r, alpha = 0.05, sides = 2, trials = 1e7, seed = 1, chunk = 1e6) {
  set.seed(seed); hits <- 0
  for (k in seq_len(trials / chunk)) {
    m <- rnorm(chunk, d, sqrt(1 / n1 + r^2 / n2))                   # mean difference
    v1 <- rchisq(chunk, n1 - 1) / (n1 - 1); v2 <- r^2 * rchisq(chunk, n2 - 1) / (n2 - 1)
    q1 <- v1 / n1; q2 <- v2 / n2; t <- m / sqrt(q1 + q2)
    nu <- (q1 + q2)^2 / (q1^2 / (n1 - 1) + q2^2 / (n2 - 1))
    cr <- qt(alpha / sides, nu, lower.tail = FALSE)
    hits <- hits + sum(if (sides == 2) abs(t) > cr else t > cr)
  }
  p <- hits / trials
  c(p = p, se = sqrt(p * (1 - p) / trials))
}
cases <- list(
  list(id = "w30_60", d = 0.5, n1 = 30, n2 = 60, r = 2, sim = TRUE),
  list(id = "w6_6", d = 1, n1 = 6, n2 = 6, r = 3, sim = TRUE),
  list(id = "w5_15", d = 1.2, n1 = 5, n2 = 15, r = 3, sim = TRUE),
  list(id = "w20_8", d = 0.8, n1 = 20, n2 = 8, r = 0.5, sim = TRUE),
  list(id = "w2_2", d = 1, n1 = 2, n2 = 2, r = 1, sim = TRUE),
  list(id = "w3_40", d = 2, n1 = 3, n2 = 40, r = 5, sim = TRUE),
  list(id = "w200_100_one", d = 0.3, n1 = 200, n2 = 100, r = 1.5, sides = 1),
  list(id = "w2_50_one", d = 1, n1 = 2, n2 = 50, r = 10, sides = 1),
  list(id = "w12_7_a01", d = 1.5, n1 = 12, n2 = 7, r = 1.8, alpha = 0.01),
  list(id = "w8_8_neg_one", d = -0.9, n1 = 8, n2 = 8, r = 0.7, sides = 1),
  list(id = "w6000_7000", d = 0.045, n1 = 6000, n2 = 7000, r = 1.3),
  # review round 1: n1 = 2 with an extreme SD ratio, below and above f = 1e4 (the sample df steps sharply)
  list(id = "w2_9000_r0.1", d = 0.3, n1 = 2, n2 = 9000, r = 0.1),
  list(id = "w2_20000_r0.1", d = 0.3, n1 = 2, n2 = 20000, r = 0.1),
  list(id = "w2_5000_r20", d = 1.5, n1 = 2, n2 = 5000, r = 20),
  # review round 2: large noncentrality, where h(B) crosses it (a second sharp step)
  list(id = "w2_15000_r50_one", d = 1.5 * 50 / sqrt(2), n1 = 2, n2 = 15000, r = 50, sides = 1, alpha = 0.01),
  list(id = "w2_3000_r20_one", d = 1.5 * 20 / sqrt(2), n1 = 2, n2 = 3000, r = 20, sides = 1, alpha = 0.01)
)
out <- lapply(cases, function(c) {
  alpha <- if (is.null(c$alpha)) 0.05 else c$alpha; sides <- if (is.null(c$sides)) 2 else c$sides
  x <- list(id = c$id, d = c$d, n1 = c$n1, n2 = c$n2, sdRatio = c$r, alpha = alpha, sides = sides,
            power = welch_power(c$d, c$n1, c$n2, c$r, alpha, sides))
  if (isTRUE(c$sim)) { s <- welch_sim(c$d, c$n1, c$n2, c$r, alpha, sides); x$sim <- unname(s["p"]); x$simSe <- unname(s["se"]) }
  x
})
# sample size: real-valued n1 with n2 = ratio n1 reaching the target power (uniroot on the integral)
nref <- function(d, r, ratio, target, alpha = 0.05, sides = 2)
  uniroot(function(n) welch_power(d, n, n * ratio, r, alpha, sides) - target, c(3, 400), tol = 1e-10)$root
ns <- list(list(id = "n_d0.5_r2_ratio2", d = 0.5, sdRatio = 2, ratio = 2, power = 0.8, nExact = nref(0.5, 2, 2, 0.8)),
           list(id = "n_d1_r0.5_ratio1_p0.9", d = 1, sdRatio = 0.5, ratio = 1, power = 0.9, nExact = nref(1, 0.5, 1, 0.9)))
j <- function(v) if (is.character(v)) sprintf('"%s"', v) else formatC(v, digits = 17, format = "g")
obj <- function(x) paste0("{", paste(sprintf('"%s": %s', names(x), sapply(x, j)), collapse = ", "), "}")
cat('{\n "source": "make_r_welch_exact.R, ', R.version.string, ', simulation 1e7 trials, seed 1",\n "power": [\n  ',
    paste(sapply(out, obj), collapse = ",\n  "), '\n ],\n "n": [\n  ', paste(sapply(ns, obj), collapse = ",\n  "), '\n ]\n}\n', sep = "")
