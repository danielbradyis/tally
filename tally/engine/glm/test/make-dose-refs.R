# Reference values for glm/dose.mjs (quantal LDp). Run: Rscript make-dose-refs.R (needs MASS, jsonlite).
# Data: the simulated budworm stand-in G3.budworm.ld50.1 (refs-rules-2.json; seed 20261122 there).
suppressMessages({ library(MASS); library(jsonlite) })
here <- dirname(sub("--file=", "", grep("--file=", commandArgs(FALSE), value = TRUE)))
b <- fromJSON(file.path(here, "../../../docs/research/2026-11-16 R reference values/refs-rules-2.json"))$cases[["G3.budworm.ld50.1"]]$input
dd <- data.frame(sex = b$sex, l = log2(b$dose), n = b$n, dead = b$dead)
dd$M <- as.numeric(dd$sex == "M"); dd$F <- 1 - dd$M
ctl <- glm.control(epsilon = 1e-15, maxit = 100)
out <- list()
for (lk in c("logit", "probit", "cloglog")) for (p in c(0.5, 0.1)) {
  fam <- binomial(link = lk)
  g <- glm(cbind(dead, n - dead) ~ l + M + F - 1, family = fam, data = dd, control = ctl)
  z <- qnorm(0.975); eta0 <- fam$linkfun(p); V <- vcov(g)
  o <- list(link = lk, p = 100 * p, slope = unname(coef(g)[1]), slope.se = unname(sqrt(V[1, 1])), deviance = deviance(g))
  for (sx in c("M", "F")) {
    ia <- if (sx == "M") 2 else 3
    dp <- dose.p(g, cf = c(ia, 1), p = p)                       # MASS: estimate and delta SE
    a <- coef(g)[[ia]]; bb <- coef(g)[[1]]; u <- a - eta0      # Fieller, own code from the formula
    A <- bb^2 - z^2 * V[1, 1]; B <- u * bb - z^2 * V[ia, 1]; C <- u^2 - z^2 * V[ia, ia]
    fl <- sort((-B + c(-1, 1) * sqrt(B^2 - A * C)) / A)
    other <- if (sx == "M") "F" else "M"
    dev_at <- function(v) {                                    # refit with LDp of sx held at v (glm.fit, offset)
      xb <- ifelse(dd[[sx]] == 1, dd$l - v, dd$l); off <- ifelse(dd[[sx]] == 1, eta0, 0)
      glm.fit(cbind(xb, dd[[other]]), cbind(dd$dead, dd$n - dd$dead), family = fam, offset = off, control = ctl)$deviance
    }
    gf <- function(v) dev_at(v) - deviance(g) - z^2
    est <- as.numeric(dp); se <- as.numeric(attr(dp, "SE"))
    edge <- function(dir) { h <- se; a0 <- est; repeat { b0 <- a0 + dir * h; if (gf(b0) > 0) return(sort(c(a0, b0))); a0 <- b0; h <- 2 * h } }
    o[[sx]] <- list(estimate = est, se = se, fieller.lo = fl[1], fieller.hi = fl[2],
      profile.lo = uniroot(gf, edge(-1), tol = 1e-14)$root, profile.hi = uniroot(gf, edge(1), tol = 1e-14)$root)
  }
  out[[paste0("budworm.", lk, ".ld", 100 * p)]] <- o
}
vers <- list(r = R.version.string, MASS = as.character(packageVersion("MASS")))
write(toJSON(list(about = "glm/dose.mjs references; see make-dose-refs.R. log2 dose scale; level 0.95", versions = vers, cases = out), auto_unbox = TRUE, digits = NA, pretty = TRUE), file.path(here, "dose-refs.json"))
cat("done\n")
