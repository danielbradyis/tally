# R reference for the null-simulation audit (cluster-audit.mjs): the same data sets through R, one cell per method.
#   node test/cluster-audit.mjs dump <method> <cell> <n> > sets.json ; Rscript test/make_refs_cluster_audit.R sets.json
# Prints one JSON line: R's type I error at 0.05 on those data sets, Tally's on the same sets, and (where R has the same
# method) the largest |P(Tally) - P(R)|. R 4.3.3: lme4 1.1-35, pbkrtest 0.5.2, geepack 1.3.10, survival 3.5.8 (Ubuntu
# archive). R is a reference only (GPL): numbers, no code taken. Where R has no such method the nearest standard one is
# run and named in `rMethod` (same: false), so the column is a comparison, not a check of agreement.
suppressPackageStartupMessages({ library(jsonlite); library(lme4); library(pbkrtest); library(geepack); library(survival) })
J <- fromJSON(commandArgs(TRUE)[1], simplifyVector = FALSE); m <- J$method
num <- function(x) as.numeric(unlist(lapply(x, function(v) if (is.null(v)) NA else v))); chr <- function(x) as.character(unlist(x))
# Mancl and DeRouen (2001) by hand on a geepack fit (exchangeable): residuals times (I - H_ii)^-1, t on G - p
md_p <- function(f, d, id, fam, coefName) {
  d <- d[order(d[[id]]), ]; d$.id <- as.integer(factor(d[[id]]))
  g <- geeglm(f, id = .id, data = d, family = fam, corstr = "exchangeable", std.err = "san.se")
  X <- model.matrix(f, d); b <- coef(g); mu <- as.vector(fitted(g)); a <- summary(g)$corr$Estimate; phi <- summary(g)$dispersion$Estimate
  vf <- if (fam$family == "binomial") mu * (1 - mu) else if (fam$family == "poisson") mu else rep(1, length(mu))
  ids <- split(seq_len(nrow(d)), d$.id); p <- ncol(X); Hs <- matrix(0, p, p)
  parts <- lapply(ids, function(r) { n <- length(r); R <- matrix(a, n, n); diag(R) <- 1; A <- diag(sqrt(vf[r]), n)
    list(D = diag(vf[r], n) %*% X[r, , drop = FALSE], Vi = solve(phi * A %*% R %*% A), e = d$.y[r] - mu[r]) })
  for (q in parts) Hs <- Hs + t(q$D) %*% q$Vi %*% q$D
  Hi <- solve(Hs); M <- matrix(0, p, p)
  for (q in parts) { H <- q$D %*% Hi %*% t(q$D) %*% q$Vi; u <- t(q$D) %*% q$Vi %*% solve(diag(nrow(H)) - H, q$e); M <- M + u %*% t(u) }
  se <- sqrt(diag(Hi %*% M %*% Hi)); names(se) <- colnames(X); 2 * pt(-abs(b[coefName] / se[coefName]), length(ids) - p)
}
one <- function(s) {
  i <- s$input
  if (grepl("^holders", m)) { d <- data.frame(y = num(i$y), g = factor(chr(i$g)), h = chr(i$h))
    f1 <- lmer(y ~ g + (1 | h), d, REML = TRUE); f0 <- lmer(y ~ 1 + (1 | h), d, REML = TRUE); c(KRmodcomp(f1, f0)$test["Ftest", "p.value"], 1)
  } else if (grepl("^growth", m)) { d <- data.frame(y = num(i$y), g = factor(chr(i$g)), t = factor(num(i$t)), tn = num(i$t), s = chr(i$s))
    if (isTRUE(J$cell$fitSlope)) { f1 <- lmer(y ~ g * t + (1 + tn | s), d); f0 <- lmer(y ~ g + t + (1 + tn | s), d) } else { f1 <- lmer(y ~ g * t + (1 | s), d); f0 <- lmer(y ~ g + t + (1 | s), d) }
    c(KRmodcomp(f1, f0)$test["Ftest", "p.value"], 1)
  } else if (grepl("^clustered", m)) { r <- i[[1]]$rows; if (is.null(r)) r <- i$rows
    d <- data.frame(.y = num(lapply(r, `[[`, "value")), g = factor(chr(lapply(r, `[[`, "group"))), h = chr(lapply(r, `[[`, "holder")))
    fam <- switch(J$cell$outcome, measure = gaussian(), binary = binomial(), count = poisson()); c(md_p(.y ~ g, d, "h", fam, "gg1"), 1)
  } else if (grepl("^geeslope", m)) { d <- data.frame(.y = num(i$y), g = factor(chr(i$g)), t = num(i$t), s = chr(i$s))
    c(md_p(.y ~ g * t, d, "s", if (J$cell$outcome == "binary") binomial() else poisson(), "gg1:t"), 1)
  } else if (m %in% c("kaplanmeier_cluster", "stratlogrank_cluster")) { d <- data.frame(time = num(i$time), event = num(i$event), g = factor(chr(i$group)), cl = chr(i$cluster))
    f <- if (is.null(i$strata)) coxph(Surv(time, event) ~ g + cluster(cl), d) else { d$st <- chr(i$strata); coxph(Surv(time, event) ~ g + strata(st) + cluster(cl), d) }
    c(summary(f)$coefficients[1, "Pr(>|z|)"], 0)   # robust (Lin-Wei) z: R has no CR2 rule for Cox
  } else if (m == "coxinteraction_cluster") { d <- data.frame(time = num(i$time), event = num(i$event), a = factor(chr(i$treatment)), w = factor(chr(i$within)), cl = chr(i$cluster))
    c(summary(coxph(Surv(time, event) ~ a * w + cluster(cl), d))$coefficients[3, "Pr(>|z|)"], 0)
  } else if (m == "crossovertime_subjects") { d <- data.frame(time = num(i$time), event = num(i$event), co = factor(chr(i$condition)), pe = factor(num(i$period)), s = chr(i$subject))
    f1 <- coxph(Surv(time, event) ~ co + pe + strata(s), d); f0 <- coxph(Surv(time, event) ~ pe + strata(s), d); c(pchisq(2 * (f1$loglik[2] - f0$loglik[2]), 1, lower.tail = FALSE), 1)
  } else if (grepl("^splitsex", m)) { r <- i$rows; d <- data.frame(y = num(lapply(r, `[[`, "value")), side = chr(lapply(r, `[[`, "side")), h = chr(lapply(r, `[[`, "holder")), sex = chr(lapply(r, `[[`, "sex")))
    a <- aggregate(y ~ side + h + sex, d, mean); w <- reshape(a, idvar = c("side", "h"), timevar = "sex", direction = "wide")
    v <- if (m == "splitsex_main") (w$y.f + w$y.m) / 2 else w$y.f - w$y.m; c(t.test(v ~ w$side)$p.value, 1)
  } else if (m %in% c("rmanova", "friedman", "crossover3", "icc")) { Y <- sapply(i, function(g) num(g$values))
    if (m == "friedman") return(c(friedman.test(Y)$p.value, 1))
    d <- data.frame(y = as.vector(Y), s = factor(rep(seq_len(nrow(Y)), ncol(Y))), c = factor(rep(seq_len(ncol(Y)), each = nrow(Y))))
    if (m == "icc") { a <- anova(lm(y ~ s + c, d)); return(c(a["s", "Pr(>F)"], 1)) }
    if (m == "crossover3") return(c(NA, 0))
    a <- anova(lm(Y ~ 1), X = ~ 0, idata = data.frame(c = factor(seq_len(ncol(Y)))), M = ~ c, test = "Spherical"); c(a[1, "H-F Pr"], 0)   # R: Huynh-Feldt (1976); Tally: Lecoutre's correction of it
  } else c(NA, 0)
}
res <- lapply(J$sets, function(s) tryCatch(suppressWarnings(suppressMessages(one(s))), error = function(e) c(NA, NA)))
pr <- sapply(res, `[`, 1); same <- any(sapply(res, `[`, 2) == 1, na.rm = TRUE); pt_ <- num(lapply(J$sets, `[[`, "p")); ok <- !is.na(pr) & !is.na(pt_)
cat(toJSON(list(method = m, cell = J$cell, sets = length(pr), both = sum(ok), rTypeI = round(mean(pr[ok] < 0.05), 4), tallyTypeI = round(mean(pt_[ok] < 0.05), 4),
  mcse = round(sqrt(mean(pt_[ok] < 0.05) * (1 - mean(pt_[ok] < 0.05)) / sum(ok)), 4), same = same, maxAbsPDiff = if (same) signif(max(abs(pr[ok] - pt_[ok])), 3) else NA,
  medianAbsPDiff = if (same) signif(median(abs(pr[ok] - pt_[ok])), 3) else NA), auto_unbox = TRUE), "\n")
