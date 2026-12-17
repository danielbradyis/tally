# Reference numbers for the run-rule ARL, SDRL and run-length percentiles (qc part 7, arl.mjs runs and runsSimulate).
# R 4.3.3 with Matrix 1.6.5 (recommended package). Written from Champ and Woodall 1987 (Technometrics 29:393):
# each rule is its own small automaton (k of w: the last w - 1 classes; runs: a counter), the chain state is the
# tuple of automaton states, built by breadth-first search over the eight zones (cuts 0, +/-1, +/-2, +/-3).
# This is a different construction from the engine (one shared zone history, reduced per reader).
# Part 2: seeded simulation, 1e6 runs per case, vectorised over runs, rules written from their definitions on values.
# Run: Rscript make_refs_qc6.R  (writes refs-qc6.json; about 10 min). No data set is read or stored.
suppressMessages(library(Matrix)); rowSums <- base::rowSums
cuts <- c(-Inf, -3, -2, -1, 0, 1, 2, 3, Inf)
rep_z <- c(-3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5)
cls <- function(z, c) if (z > c) 1L else if (z < -c) -1L else 0L
# automaton: init state (a string), step(state, z, npts) -> list(fire, state); npts = points plotted including z
auto <- function(id, none) {
  kofm <- function(k, w, c) list(init = paste(rep(0L, w - 1), collapse = ","), step = function(s, z, n) {
    h <- as.integer(strsplit(s, ",")[[1]]); x <- cls(z, c); win <- c(h, x)
    fire <- x != 0 && sum(win == x) >= k && (!none || n >= w)
    list(fire = fire, state = paste(tail(win, w - 1), collapse = ","))
  })
  side_run <- function(len) list(init = "0", step = function(s, z, n) {
    r <- as.integer(s); sg <- if (z > 0) 1L else -1L
    r <- if (sign(r) == sg) r + sg else sg
    list(fire = abs(r) >= len, state = as.character(r))
  })
  count_run <- function(len, pred) list(init = "0", step = function(s, z, n) {
    r <- if (pred(z)) as.integer(s) + 1L else 0L
    list(fire = r >= len, state = as.character(r))
  })
  switch(id,
    WE1 = , N1 = , `1_3s` = list(init = "", step = function(s, z, n) list(fire = abs(z) > 3, state = "")),
    WE2 = , N5 = kofm(2, 3, 2), WE3 = , N6 = kofm(4, 5, 1), `2_2s` = kofm(2, 2, 2), `4_1s` = kofm(4, 4, 1),
    R_4s = list(init = "0", step = function(s, z, n) {
      p <- as.integer(s); x <- cls(z, 2); list(fire = x != 0 && p == -x, state = as.character(x)) }),
    WE4 = side_run(8), N2 = side_run(9), `10_x` = side_run(10),
    N7 = count_run(15, function(z) abs(z) < 1), N8 = count_run(8, function(z) abs(z) > 1))
}
build <- function(ids, none = FALSE) {
  A <- lapply(ids, auto, none = none); W <- 15
  s0 <- c(sapply(A, `[[`, "init"), "0"); key <- function(s) paste(s, collapse = "|")
  states <- list(s0); idx <- new.env(); assign(key(s0), 1L, idx); from <- to <- zz <- integer(0); i <- 1L
  while (i <= length(states)) {
    s <- states[[i]]; n <- min(as.integer(s[length(s)]) + 1L, W)
    for (k in 1:8) {
      fire <- FALSE; ns <- character(length(A))
      for (a in seq_along(A)) { r <- A[[a]]$step(s[a], rep_z[k], n); fire <- fire || r$fire; ns[a] <- r$state }
      if (fire) next
      ns <- c(ns, as.character(if (none) n else 0L)); kk <- key(ns)
      j <- get0(kk, idx, inherits = FALSE)
      if (is.null(j)) { states[[length(states) + 1L]] <- ns; j <- length(states); assign(kk, j, idx) }
      from <- c(from, i); to <- c(to, j); zz <- c(zz, k)
    }
    i <- i + 1L
  }
  list(n = length(states), from = from, to = to, zone = zz)
}
measure <- function(ch, mu, ps = c(0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 0.99)) {
  pz <- diff(pnorm(cuts - mu))
  R <- sparseMatrix(i = ch$from, j = ch$to, x = pz[ch$zone], dims = c(ch$n, ch$n))
  M <- Diagonal(ch$n) - R
  x <- as.numeric(solve(M, rep(1, ch$n)))
  m2 <- as.numeric(solve(M, 1 + 2 * as.numeric(R %*% x)))
  q <- sparseVector(1, 1, ch$n); q <- as.numeric(q); out <- numeric(length(ps)); t <- 0; k <- 1
  while (k <= length(ps)) {
    t <- t + 1; q <- as.numeric(q %*% R); cdf <- 1 - sum(q)
    while (k <= length(ps) && cdf >= ps[k] - 1e-12) { out[k] <- t; k <- k + 1 }
  }
  list(shift = mu, arl = x[1], sdrl = sqrt(m2[1] - x[1]^2), percentiles = setNames(as.list(out), ps))
}
sets <- list(
  we = list(ids = c("WE1", "WE2", "WE3", "WE4")), westgard = list(ids = c("1_3s", "2_2s", "R_4s", "4_1s", "10_x")),
  nelsonZone = list(ids = c("N1", "N2", "N5", "N6", "N7", "N8")), n17 = list(ids = c("N1", "N7")),
  n18 = list(ids = c("N1", "N8")), n1256 = list(ids = c("N1", "N2", "N5", "N6")), rule1 = list(ids = "N1"),
  weNone = list(ids = c("WE1", "WE2", "WE3", "WE4"), none = TRUE),
  westgardNone = list(ids = c("1_3s", "2_2s", "R_4s", "4_1s", "10_x"), none = TRUE))
chain <- list()
for (nm in names(sets)) {
  st <- sets[[nm]]; none <- isTRUE(st$none); ch <- build(st$ids, none)
  cases <- lapply(c(-1, 0, 0.5, 1, 2, 3), function(mu) measure(ch, mu))
  chain[[nm]] <- list(ruleIds = st$ids, history = if (none) "none" else "in-control", states = ch$n, cases = cases)
  cat(nm, ch$n, "states, in-control ARL", cases[[2]]$arl, "\n")
}
# simulation: B runs at once; the last 15 values in a matrix (NaN before the start: such points count for no rule)
simulate <- function(ids, mu, B, seed) {
  set.seed(seed); H <- matrix(NaN, B, 15); rl <- integer(B); act <- seq_len(B); t <- 0L
  gt <- function(M, c) !is.na(M) & M > c; lt <- function(M, c) !is.na(M) & M < -c
  while (length(act)) {
    t <- t + 1L; H <- cbind(H[, -1, drop = FALSE], rnorm(nrow(H), mu)); x <- H[, 15]; f <- rep(FALSE, nrow(H))
    L <- function(w) H[, (16 - w):15, drop = FALSE]
    kk <- function(k, w, c) (x > c & rowSums(gt(L(w), c)) >= k) | (x < -c & rowSums(lt(L(w), c)) >= k)
    rn <- function(l) rowSums(gt(L(l), 0)) == l | rowSums(lt(L(l), 0)) == l
    D <- function(w) { V <- L(w); V[, -1, drop = FALSE] - V[, -w, drop = FALSE] }
    for (id in ids) f <- f | switch(id,
      N1 = abs(x) > 3, N2 = rn(9), N5 = kk(2, 3, 2), N6 = kk(4, 5, 1),
      N3 = { d <- D(6); rowSums(!is.na(d) & d > 0) == 5 | rowSums(!is.na(d) & d < 0) == 5 },
      N4 = { d <- D(14); pr <- d[, -1, drop = FALSE] * d[, -13, drop = FALSE]; rowSums(!is.na(pr) & pr < 0) == 12 },
      N7 = rowSums(!is.na(L(15)) & abs(L(15)) < 1) == 15, N8 = rowSums(!is.na(L(8)) & abs(L(8)) > 1) == 8,
      WE1 = abs(x) > 3, WE2 = kk(2, 3, 2), WE3 = kk(4, 5, 1), WE4 = rn(8))
    f[is.na(f)] <- FALSE
    rl[act[f]] <- t; act <- act[!f]; H <- H[!f, , drop = FALSE]
  }
  n <- length(rl); m <- mean(rl); s <- sd(rl); m4 <- mean((rl - m)^4)
  list(ruleIds = ids, shift = mu, runs = n, seed = seed, arl = m, se = s / sqrt(n), sdrl = s,
       sdrlSe = sqrt((m4 - s^4) / n) / (2 * s), median = as.numeric(quantile(rl, 0.5, type = 1)))
}
nel <- c("N1", "N2", "N3", "N4", "N5", "N6", "N7", "N8")
sim <- list(simulate(nel, 0, 1e6, 601), simulate(nel, 1, 1e6, 602), simulate(c("N1", "N3"), 0, 1e6, 603),
  simulate(c("N1", "N4"), 0, 1e6, 604), simulate(c("WE1", "WE2", "WE3", "WE4"), 0, 1e6, 605),
  simulate(c("N1", "N2", "N5", "N6", "N7", "N8"), 0.5, 1e6, 606))
for (s in sim) cat(paste(s$ruleIds, collapse = ","), s$shift, s$arl, s$se, s$sdrl, "\n")
out <- list(meta = list(r = R.version.string, matrix = as.character(packageVersion("Matrix")),
  rng = "Mersenne-Twister, Inversion (R default)"), chain = chain, sim = sim)
writeLines((function(x) {
  enc <- function(v) {
    if (is.list(v)) {
      if (!is.null(names(v)) && all(names(v) != "")) paste0("{", paste0('"', names(v), '":', sapply(v, enc), collapse = ","), "}")
      else paste0("[", paste(sapply(v, enc), collapse = ","), "]")
    } else if (is.character(v)) { if (length(v) == 1) paste0('"', v, '"') else paste0("[", paste0('"', v, '"', collapse = ","), "]") }
    else if (is.logical(v)) tolower(as.character(v))
    else { s <- formatC(v, digits = 17, format = "g"); if (length(v) == 1) s else paste0("[", paste(s, collapse = ","), "]") }
  }
  enc(x) })(out), "refs-qc6.json")
