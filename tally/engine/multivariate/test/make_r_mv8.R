# Set 8: the nearly collinear cases of mv8_mp.json through R (stats::manova, MASS::lda,
# prcomp; car's 835 Ubuntu dependencies did not install here, and one-way type 3 equals type 1).
# Writes r_mv8.json with R's values and R's own error against the 60-digit
# mpmath answers, so the test can use R as the reference wherever R is itself accurate to 1e-9.
# Run from tally/engine/multivariate: Rscript test/make_r_mv8.R   (R 4.3.3, MASS, jsonlite)
suppressMessages({ library(jsonlite); library(MASS) })
ref <- fromJSON("test/mv8_mp.json", simplifyVector = FALSE)
relerr <- function(got, want) max(abs(got - want) / pmax(abs(want), 1e-300))
pcs <- function(cs) { # prcomp with the sign rule (largest |entry| positive)
  pc <- prcomp(do.call(rbind, lapply(cs$Y, unlist))); rot <- pc$rotation
  for (j in seq_len(ncol(rot))) { k <- which.max(abs(rot[, j])); if (rot[k, j] < 0) rot[, j] <- -rot[, j] }
  list(sdev = unname(pc$sdev), rotation = unname(rot))
}
one <- function(cs) {
  Y <- do.call(rbind, lapply(cs$Y, unlist)); g <- factor(unlist(cs$g))
  fit <- manova(Y ~ g)
  st <- sapply(c("Wilks", "Pillai", "Hotelling-Lawley", "Roy"), function(t) summary(fit, test = t)$stats[1, 2])
  ev3 <- summary(fit)$Eigenvalues[1, seq_len(length(unlist(cs$eigenvalues)))]
  l <- lda(Y, g)
  sc <- l$scaling; for (j in seq_len(ncol(sc))) { k <- which.max(abs(sc[, j])); if (sc[k, j] < 0) sc[, j] <- -sc[, j] }
  pc <- prcomp(Y)
  rot <- pc$rotation; for (j in seq_len(ncol(rot))) { k <- which.max(abs(rot[, j])); if (rot[k, j] < 0) rot[, j] <- -rot[, j] }
  want_sc <- do.call(rbind, lapply(cs$scaling, function(r) unlist(r)))
  want_sc <- want_sc[, seq_len(ncol(sc)), drop = FALSE] # MASS drops axes whose singular value is below tol = 1e-4 of the first
  list(id = cs$id, wilks = st[[1]], pillai = st[[2]], hotellingLawley = st[[3]], roy = st[[4]],
       eigenvalues = unname(ev3), ldaScaling = unname(sc), sdev = unname(pc$sdev), rotation = unname(rot),
       rError = list(wilks = relerr(st[[1]], cs$wilks), pillai = relerr(st[[2]], cs$pillai),
                     hotellingLawley = relerr(st[[3]], cs$hotellingLawley),
                     eigenvalues = relerr(ev3, unlist(cs$eigenvalues)),
                     ldaScaling = max(abs(sc - want_sc)) / max(abs(want_sc))))
}
# R refuses some of the cases (summary.manova: "residuals have rank 1 < 2"); recorded as refused.
out <- lapply(ref$cases, function(cs) tryCatch(one(cs), error = function(e) c(list(id = cs$id, refused = conditionMessage(e)), pcs(cs))))
writeLines(toJSON(list(note = paste("R", getRversion(), "MASS", packageVersion("MASS")), cases = out),
                  digits = I(17), auto_unbox = TRUE, pretty = FALSE), "test/r_mv8.json")
for (o in out) if (is.null(o$refused)) cat(o$id, sprintf("%s=%.1e", names(o$rError), unlist(o$rError)), "\n") else cat(o$id, "refused:", o$refused, "\n")
