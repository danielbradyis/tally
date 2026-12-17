# References for crossover3 (paired.mjs): the Greenhouse-Geisser corrected F and the pair intervals on each pair's own error.
# R 4.3.3, base R only (stats). Run: Rscript make_refs_crossover3.R > refs-crossover3.json   (from tally/engine/results/test)
# Independent of the engine: lm and anova for the F; the epsilon from the residual matrix with polynomial contrasts (the engine
# uses Helmert) and, for the balanced cases, R's own mauchly/anova.mlm "Spherical" code on the period-adjusted readings; the
# pair variances from the hat-matrix weights (all cases) and from the pair's own adjusted differences (balanced cases).
num <- function(x) if (length(x) == 1) sprintf("%.17g", x) else paste0("[", paste(sprintf("%.17g", x), collapse = ", "), "]")
perm <- function(k) sample.int(k) - 1L
one <- function(name, seed, n, k, sds, orders = NULL, log = FALSE, effect = 0) {
  set.seed(seed)
  ord <- if (is.null(orders)) t(replicate(n, perm(k))) else orders          # ord[i, p] = condition (0-based) in period p
  u <- rnorm(n, 0, 1)
  y <- matrix(NA, n, k)                                                      # y[i, c]
  for (i in 1:n) for (p in 1:k) { c <- ord[i, p] + 1; y[i, c] <- round(10 + u[i] + 0.4 * p + effect * (c - 1) + sds[c] * rnorm(1), 4) }
  d <- data.frame(unit = factor(rep(1:n, each = k)), period = factor(rep(1:k, n)), cond = factor(as.vector(t(ord))))
  d$y <- sapply(1:nrow(d), function(r) y[as.integer(d$unit[r]), as.integer(d$cond[r])]); if (log) d$y <- log(d$y)
  fit <- lm(y ~ unit + period + cond, d); a <- anova(lm(y ~ unit + period, d), fit)
  Fv <- a$F[2]; df1 <- a$Df[2]; df2 <- a$Res.Df[2]; nu <- df2 / (k - 1)
  R <- matrix(NA, n, k); for (r in 1:nrow(d)) R[as.integer(d$unit[r]), as.integer(d$cond[r])] <- resid(fit)[r]
  S <- crossprod(R) / nu
  C <- contr.poly(k); M <- t(C) %*% S %*% C; eps <- sum(diag(M))^2 / ((k - 1) * sum(M * M)); eps <- min(1, max(1 / (k - 1), eps))
  p <- pf(Fv, eps * df1, eps * df2, lower.tail = FALSE)
  X <- model.matrix(fit); XtXi <- solve(crossprod(X)); b <- coef(fit)
  pairs <- list()
  for (i in 0:(k - 2)) for (j in (i + 1):(k - 1)) {
    cc <- rep(0, length(b)); names(cc) <- names(b); if (i > 0) cc[paste0("cond", i)] <- -1; cc[paste0("cond", j)] <- 1
    est <- sum(cc * b); w <- as.vector(X %*% XtXi %*% cc); v <- 0
    for (s in 1:n) { a_i <- rep(0, k); rows <- which(as.integer(d$unit) == s); a_i[as.integer(d$cond[rows])] <- w[rows]; v <- v + as.numeric(t(a_i) %*% S %*% a_i) }
    se <- sqrt(v); t <- est / se; q <- qt(0.975, nu); sp <- sqrt(as.numeric(t(cc) %*% vcov(fit) %*% cc))
    pairs[[length(pairs) + 1]] <- sprintf('{ "of": [%d, %d], "est": %s, "se": %s, "df": %s, "p": %s, "ci": %s, "sePooled": %s, "pPooled": %s }', j, i, num(est), num(se), num(nu), num(2 * pt(-abs(t), nu)), num(c(est - q * se, est + q * se)), num(sp), num(2 * pt(-abs(est / sp), df2)))
  }
  ph <- p.adjust(sapply(pairs, function(s) as.numeric(sub('.*"p": ([^,]+),.*', "\\1", s))), "holm")
  extra <- ""
  balanced <- all(table(d$period, d$cond) == n / k)
  if (balanced) {   # R's own sphericity code on the readings less the fitted period effects, and the pair's own differences
    pe <- c(0, b[paste0("period", 2:k)]); Y <- matrix(NA, n, k)
    for (r in 1:nrow(d)) Y[as.integer(d$unit[r]), as.integer(d$cond[r])] <- d$y[r] - pe[as.integer(d$period[r])]
    m <- lm(Y ~ 1); an <- anova(m, X = ~1, test = "Spherical"); gg <- attr(an, "heading"); gg <- as.numeric(sub(".*Greenhouse-Geisser epsilon: *", "", gg[grep("Greenhouse-Geisser", gg)]))
    dd <- R[, 2] - R[, 1]; extra <- sprintf(', "ggStats": %s, "seOwnDifferences10": %s', num(gg), num(sqrt(sum(dd^2) / nu / n)))
  }
  sprintf('"%s": { "n": %d, "k": %d, "log": %s, "order": [%s], "values": [%s],\n  "F": %s, "df": %s, "epsilon": %s, "p": %s, "pUncorrected": %s, "mse": %s, "pHolm": %s%s,\n  "pairs": [%s] }', name, n, k, tolower(log),
    paste(apply(ord, 1, function(o) paste0("[", paste(o, collapse = ", "), "]")), collapse = ", "), paste(apply(y, 2, num), collapse = ", "),
    num(Fv), num(c(df1, df2)), num(eps), num(p), num(a$`Pr(>F)`[2]), num(summary(fit)$sigma^2), num(ph), extra, paste(pairs, collapse = ",\n    "))
}
six <- rbind(c(0, 1, 2), c(1, 2, 0), c(2, 0, 1), c(0, 2, 1), c(1, 0, 2), c(2, 1, 0)); will <- rbind(c(0, 1, 3, 2), c(1, 2, 0, 3), c(2, 3, 1, 0), c(3, 0, 2, 1))
cat("{\n", paste(c(
  one("balanced3", 11, 12, 3, c(0.5, 1, 2.5), six[rep(1:6, 2), ], effect = 0.8),
  one("balanced4", 12, 8, 4, c(0.5, 1, 1.5, 2.5), will[rep(1:4, 2), ], effect = 0.5),
  one("random4", 13, 7, 4, c(0.5, 1, 1.5, 2.5)),
  one("random3", 14, 5, 3, c(1, 1, 1), effect = 1),
  one("log3", 15, 9, 3, c(0.3, 1, 2), six[c(1:6, 1:3), ], log = TRUE),
  one("three_units", 16, 3, 3, c(0.5, 1, 2.5), six[1:3, ], effect = 1)), collapse = ",\n"), "\n}\n")
