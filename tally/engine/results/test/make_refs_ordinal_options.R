# R route for the data of test/refs-ordinal-options.json (ordinal2 with a covariate, a start value, a block, holders).
# Run from tally/engine/results:  Rscript test/make_refs_ordinal_options.R > test/r-ordinal-options.json
# Needs ordinal, sandwich, jsonlite (reference tools only, no code copied). Compared in test/ordinal-options.test.mjs.
# Independent rows (cov_block, start_3x2), logit and probit: log-likelihood, the interaction likelihood-ratio test
# (clm with and without A:B), each further term's likelihood-ratio test (the term dropped), and for each level of the
# factor against the control at each level of B (B releveled to that level): estimate, SE, exact profile limits (clm
# with an offset and uniroot) and the one-coefficient likelihood-ratio P (the model refitted without that column).
# Holders: sandwich::vcovCL(fit, cluster = holder, type = 'HC0', cadjust = TRUE) on the clm fit: the engine's
# `cluster.cov` (thresholds, then slopes). The reported rule (CR2 in score space, Bell-McCaffrey df, HTZ) has no R
# package for clm; its reference is the brute force of make_refs_ordinal_options.py.
suppressMessages({ library(ordinal); library(sandwich); library(jsonlite) })
ref <- fromJSON("test/refs-ordinal-options.json", simplifyVector = FALSE)$cases
ctl <- clm.control(gradTol = 1e-11, relTol = 1e-13)
ll <- function(f) as.numeric(logLik(f))
frame <- function(d) {
  df <- data.frame(y = factor(unlist(d$y), levels = unlist(d$levels), ordered = TRUE), A = unlist(d$A), B = unlist(d$B), x = unlist(d$x), blk = unlist(d$blk), stringsAsFactors = FALSE)
  if (!is.null(d$holder)) df$holder <- unlist(d$holder)
  df$A <- factor(df$A, levels = c(d$control, sort(setdiff(unique(df$A), d$control)))); df$B <- factor(df$B, levels = sort(unique(df$B)))
  df
}
out <- list()
for (name in names(ref)) {
  d <- ref[[name]]$data; df <- frame(d); lvA <- levels(df$A); lvB <- levels(df$B)
  extra <- c(if (length(d$covariates)) "x", if (length(d$blocks)) "blk")
  form <- function(main, drop = NULL) as.formula(paste("y ~", paste(c(main, setdiff(extra, drop)), collapse = " + ")))
  res <- list()
  for (link in c("logit", "probit")) {
    full <- clm(form("A * B"), data = df, link = link, control = ctl)
    one <- list(logLik = ll(full), gradMax = max(abs(full$gradient)))
    if (!is.null(d$holder)) {
      V <- vcovCL(full, cluster = df$holder, type = "HC0", cadjust = TRUE)
      one$plainCov <- unname(V); one$covNames <- rownames(V); one$holders <- length(unique(df$holder))
    } else {
      add <- clm(form("A + B"), data = df, link = link, control = ctl); lr <- 2 * (ll(full) - ll(add)); k <- (length(lvA) - 1) * (length(lvB) - 1)
      one$interaction <- list(statistic = lr, df = k, p = pchisq(lr, k, lower.tail = FALSE))
      one$adjustedFor <- lapply(extra, function(e) { s <- clm(form("A * B", e), data = df, link = link, control = ctl); v <- 2 * (ll(full) - ll(s)); k2 <- length(coef(full)) - length(coef(s))
        list(term = e, statistic = v, df = k2, p = pchisq(v, k2, lower.tail = FALSE)) })
      rows <- list()
      for (r in lvB) {
        dr <- transform(df, B = relevel(B, ref = r))
        X <- model.matrix(~ A * B, dr)[, -1, drop = FALSE]; colnames(X) <- make.names(colnames(X)); dd <- cbind(dr, X); cols <- colnames(X)
        f <- clm(form(cols), data = dd, link = link, control = ctl); se <- sqrt(diag(vcov(f)))
        for (t in lvA[-1]) {
          cn <- make.names(paste0("A", t)); small <- clm(form(setdiff(cols, cn)), data = dd, link = link, control = ctl); s <- 2 * (ll(f) - ll(small))
          # exact profile limits: the coefficient held at v through an offset, the root of the deviance (confint.clm interpolates)
          dev <- function(v) { dd$off <- v * dd[[cn]]; 2 * (ll(f) - ll(clm(update(form(setdiff(cols, cn)), . ~ . + offset(off)), data = dd, link = link, control = ctl))) - qchisq(0.95, 1) }
          b <- unname(coef(f)[cn]); w <- 6 * unname(se[cn])
          ci <- c(uniroot(dev, c(b - w, b), tol = 1e-12)$root, uniroot(dev, c(b, b + w), tol = 1e-12)$root)
          rows[[length(rows) + 1]] <- list(of = c(t, d$control), at = r, logEstimate = b, se = unname(se[cn]), lower = ci[1], upper = ci[2], lr = s, p = pchisq(s, 1, lower.tail = FALSE))
        }
      }
      one$simple <- rows
    }
    res[[link]] <- one
  }
  out[[name]] <- res
}
cat(toJSON(list(tools = list(R = R.version.string, ordinal = as.character(packageVersion("ordinal")), sandwich = as.character(packageVersion("sandwich"))), cases = out), auto_unbox = TRUE, digits = 15))
