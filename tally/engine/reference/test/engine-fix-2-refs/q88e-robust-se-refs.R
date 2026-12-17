# Q88 e: R reference values for Tally's robust standard errors with a predictor on a large offset.
# Run (in the folder holding tally/): Rscript q88e-robust-se-refs.R <q88e-leverage-offset.json> <output json>
# Needs R with stats, sandwich and jsonlite. Writes reference-case JSON (tally-reference-cases/1).
suppressPackageStartupMessages({ library(sandwich); library(jsonlite) })
args <- commandArgs(trailingOnly = TRUE)
src <- if (length(args) >= 1) args[1] else "tally/engine/reference/test/engine-fix-2-refs/q88e-leverage-offset.json"
out <- if (length(args) >= 2) args[2] else "q88e-robust-se-refs.json"

inp <- fromJSON(src, simplifyVector = TRUE)
base <- inp$cases$data[inp$cases$id == "Q88e.base.c0.HC0", ]
y <- unlist(base$y); x0 <- unlist(base$x)
n <- length(y)
stopifnot(n == 12, !("cluster" %in% names(inp$cases$data)))  # the data carry no cluster column
# Stated clustering: consecutive blocks of 4 rows (3 clusters).
cl <- rep(seq_len(n / 4), each = 4)

ver <- paste0(R.version.string, ", sandwich ", packageVersion("sandwich"))
eps <- .Machine$double.eps
offsets <- list(base = 0, jd = 2460000, e8 = 1e8)
covNames <- c("var((Intercept))", "cov((Intercept),x)", "var(x)")
covRead  <- c("cov.0.0", "cov.0.1", "cov.1.1")
seNames  <- c("se((Intercept))", "se(x)")
seRead   <- c("rows.0.se", "rows.1.se")
model <- list(response = "y", terms = I("x"))
testFile <- "engine/reference/test/engine-fix-2-refs.test.mjs"

vfun <- function(fit, key) switch(key,
  CL.HC0 = vcovCL(fit, cluster = cl, type = "HC0"),                        # sandwich default cadjust = TRUE: G/(G-1)
  CL.HC0.noadj = vcovCL(fit, cluster = cl, type = "HC0", cadjust = FALSE),  # c = 1 (Tally CR0)
  CL.HC1 = vcovCL(fit, cluster = cl, type = "HC1"),                        # G/(G-1) (n-1)/(n-k) (Tally CR1)
  vcovHC(fit, type = key))
fit0 <- lm(y ~ x, data = data.frame(y = y, x = x0))            # unshifted: the exact answer
allKeys <- c("HC0", "HC1", "HC2", "HC3", "CL.HC0", "CL.HC0.noadj", "CL.HC1")
vc0 <- setNames(lapply(allKeys, function(k) vfun(fit0, k)), allKeys)

fmt <- function(c) format(c, scientific = FALSE)
callText <- function(key, c) {
  f <- if (c == 0) "fit <- lm(y ~ x)" else sprintf("fit <- lm(y ~ x)  [x as stored, offset %s]", fmt(c))
  v <- switch(key,
    CL.HC0.noadj = "sandwich::vcovCL(fit, cluster = ~cluster, type = \"HC0\", cadjust = FALSE)",
    CL.HC1 = "sandwich::vcovCL(fit, cluster = ~cluster, type = \"HC1\")  [cadjust = TRUE, the default]",
    sprintf("sandwich::vcovHC(fit, type = \"%s\")", key))
  ex <- if (c == 0) "" else sprintf("; exact answer: A %%*%% V0 %%*%% t(A), V0 the same call on lm(y ~ I(x - %s)) (the subtraction is exact, asserted), A = rbind(c(1, -%s), c(0, 1))", fmt(c), fmt(c))
  paste0(f, "; ", v, "; sqrt(diag(.))", ex)
}
tallyType <- c(HC0 = "HC0", HC1 = "HC1", HC2 = "HC2", HC3 = "HC3", CL.HC0.noadj = "CR0", CL.HC1 = "CR1")
keys <- names(tallyType)

cases <- list(); summ <- list()
for (on in names(offsets)) {
  c <- offsets[[on]]
  x <- x0 + c
  stopifnot(identical(x - c, x0))                               # exact in binary
  fit <- lm(y ~ x)
  aliased <- any(is.na(coef(fit)))
  Xs <- cbind(1, x); Xs <- sweep(Xs, 2, sqrt(colSums(Xs^2)), "/")
  kap <- kappa(Xs, exact = TRUE)
  tolRel <- max(1e-8, 64 * kap * eps)
  A <- rbind(c(1, -c), c(0, 1))
  dat <- list(y = y, x = x)
  for (key in keys) {
    clustered <- startsWith(key, "CL")
    d <- if (clustered) c(dat, list(cluster = cl)) else dat
    opts <- if (clustered) list(type = tallyType[[key]], cluster = "cluster") else list(type = tallyType[[key]])
    Vd <- vfun(fit, key)                                          # R on the stored (offset) column
    extra <- list()
    if (key == "CL.HC0.noadj") {
      Vdef <- A %*% vc0$CL.HC0 %*% t(A)
      extra$sandwichDefaultHC0 <- list(
        call = "sandwich::vcovCL(fit, cluster = ~cluster, type = \"HC0\")  [cadjust = TRUE, the default; = G/(G-1) = 1.5 x this case; no Tally type gives it]",
        note = if (aliased) "x aliased in R here; value for the intercept-only fit R keeps" else "exact (centred) answer",
        values = if (aliased) list("var((Intercept))" = vfun(fit, "CL.HC0")[1, 1]) else
          setNames(as.list(c(Vdef[1, 1], Vdef[1, 2], Vdef[2, 2], sqrt(diag(Vdef)))), c(covNames, seNames)))
    }
    if (!aliased) {
      V <- A %*% vc0[[key]] %*% t(A)
      cv <- c(V[1, 1], V[1, 2], V[2, 2]); se <- sqrt(diag(V))
      dirRel <- max(abs(c(Vd[1, 1], Vd[1, 2], Vd[2, 2]) - cv) / abs(cv))
      note <- sprintf("Expected outcome: finite numbers within the tolerance. Condition number of the column-scaled stored design: %.1e; tolerance rel = max(1e-8, 64 x condition x machine epsilon) = %.1e. R's lm on the stored column keeps x (default tol 1e-7).%s", kap, tolRel,
        if (c == 0) " Unshifted: these are R's direct values." else sprintf(" Values are the exact answer from the unshifted fit; sandwich called directly on the stored offset column differs from it by up to %.1e relative (digits lost by R itself), which is why the exact answer is the reference.", dirRel))
      ec <- lapply(1:3, function(i) list(name = covNames[i], value = cv[i], tolerance = list(rel = tolRel)))
      es <- lapply(1:2, function(i) list(name = seNames[i], value = se[i], tolerance = list(rel = tolRel)))
      rc <- setNames(as.list(covRead), covNames); rs <- setNames(as.list(seRead), seNames)
      summ[[length(summ) + 1]] <- data.frame(model = on, type = key, aliased = FALSE, se0 = se[1], se1 = se[2], directRelDiff = dirRel)
    } else {
      # R drops x as aliased: that is the expected outcome. sandwich then gives the intercept-only covariance.
      stopifnot(is.na(coef(fit)["x"]), fit$rank == 1, nrow(Vd) == 1)
      Vex <- A %*% vc0[[key]] %*% t(A)
      note <- sprintf("Expected outcome: x aliased. R's lm (default tol 1e-7) drops x on the stored column (rank 1, coefficient NA; condition number of the column-scaled design %.1e), so sandwich gives only the intercept's variance, of the intercept-only fit. Tally should report x aliased (rank 1; cov and se NaN for x, pReason 'aliased') and match the intercept here. The exact full-rank values, from the unshifted fit, are kept under exactIfKept for information only.", kap)
      ec <- list(list(name = "var((Intercept))", value = Vd[1, 1], tolerance = list(rel = 1e-8)),
                 list(name = "rank", value = 1, tolerance = list(abs = 0)))
      es <- list(list(name = "se((Intercept))", value = sqrt(Vd[1, 1]), tolerance = list(rel = 1e-8)))
      rc <- list("var((Intercept))" = "cov.0.0", rank = "P.k"); rs <- list("se((Intercept))" = "rows.0.se")
      extra$exactIfKept <- setNames(as.list(c(Vex[1, 1], Vex[1, 2], Vex[2, 2], sqrt(diag(Vex)))), c(covNames, seNames))
      summ[[length(summ) + 1]] <- data.frame(model = on, type = key, aliased = TRUE, se0 = sqrt(Vd[1, 1]), se1 = NA, directRelDiff = NA)
    }
    lab <- sprintf("%s, %s", if (clustered) sprintf("cluster-robust %s (sandwich vcovCL %s)", tallyType[[key]], if (key == "CL.HC1") "type HC1, cadjust TRUE" else "type HC0, cadjust FALSE") else sprintf("%s sandwich", key),
      if (c == 0) "no offset (exact answer)" else sprintf("x on offset %s", fmt(c)))
    clNote <- if (clustered) " Clusters: the data have no cluster column; the stated clustering is consecutive blocks of 4 rows (column 'cluster', G = 3)." else ""
    ref <- list(kind = "R", tool = "R (stats), sandwich", version = ver, call = callText(key, c))
    idb <- sprintf("Q88e.se.%s.%s", on, tallyType[[key]])
    cases[[length(cases) + 1]] <- c(list(id = paste0(idb, ".cov"), method = paste0(lab, ": covariance"), data = d, reference = ref,
      expected = ec, note = paste0(note, clNote)), extra, list(test = list(file = testFile),
      obtain = list(by = "engine-call", module = "engine/reference/call.mjs", fn = "robustVcov", args = list(model, d, opts), read = rc)))
    cases[[length(cases) + 1]] <- list(id = paste0(idb, ".se"), method = paste0(lab, ": standard errors"), data = d, reference = ref,
      expected = es, note = paste0(note, clNote), test = list(file = testFile),
      obtain = list(by = "engine-call", module = "engine/reference/call.mjs", fn = "robustCoefficients", args = list(model, d, opts), read = rs))
  }
}
res <- list(format = "tally-reference-cases/1", statistic = list(id = "8.2", name = "HC and clustered errors"), cases = cases)
writeLines(toJSON(res, auto_unbox = TRUE, digits = I(17), pretty = TRUE), out)
s <- do.call(rbind, summ); print(s, digits = 6, row.names = FALSE)
