# R cross-check numbers for tally/engine/power (18 November 2026; re-run and extended 19 November). Run: Rscript make_r_check.R (writes r_check.json).
# R is GPL: used only to compute reference numbers; no R code is copied into Tally.
# Versions: the meta block of r_check.json (19 November run: R 4.3.3 from Ubuntu's archive; packages from CRAN source).
# Conventions bridged here (not engine differences): PowerTOST n is the TOTAL for parallel and 2x2 designs, the engine's is per group / per
# sequence; PowerTOST's 'paired' CV is per measurement (difference SD = sqrt(2) CV), the engine's sd is the SD of the differences.
suppressMessages({ library(pwr); library(PowerTOST); library(gsDesign); library(jsonlite); library(WebPower); library(kappaSize) })
cases <- list()
add <- function(id, fn, args, expect, tol, source, todo = NULL) {
  cases[[length(cases) + 1]] <<- c(list(id = id, fn = fn, args = args, expect = expect, tol = tol, source = source), if (!is.null(todo)) list(todo = todo))
}
# ---- regression R-squared (pwr.f2.test: lambda = f2 (u + v + 1), v = n - p - 1) ----
rp <- function(id, n, p, u, r2, red = 0, alpha = 0.05) {
  f2 <- (r2 - red) / (1 - r2); pw <- pwr.f2.test(u = u, v = n - p - 1, f2 = f2, sig.level = alpha)$power
  a <- list(n = n, p = p, u = u, r2 = r2, alpha = alpha); if (red > 0) a$r2Reduced <- red
  add(id, "regressionPower", list(a), list(power = pw, f2 = f2), 1e-9, "R pwr::pwr.f2.test")
}
rp("reg.p.1", 60, 4, 4, 0.25); rp("reg.p.2", 60, 4, 1, 0.25, 0.15); rp("reg.p.3", 25, 2, 2, 0.30)
rp("reg.p.4", 120, 6, 2, 0.20, 0.12, 0.01); rp("reg.p.5", 200, 10, 10, 0.08)
rn <- function(id, p, u, r2, red = 0, power = 0.8) {
  f2 <- (r2 - red) / (1 - r2); v <- pwr.f2.test(u = u, f2 = f2, sig.level = 0.05, power = power)$v; n <- ceiling(v) + p + 1
  pw <- pwr.f2.test(u = u, v = n - p - 1, f2 = f2, sig.level = 0.05)$power
  a <- list(p = p, u = u, r2 = r2, power = power); if (red > 0) a$r2Reduced <- red
  add(id, "regressionN", list(a), list(n = n, power = pw), 1e-9, "R pwr::pwr.f2.test solved for v; n = ceiling(v) + p + 1")
}
rn("reg.n.1", 3, 3, 0.20); rn("reg.n.2", 5, 1, 0.20, 0.10, 0.9)
# ---- TOST: PowerTOST exact (Owen's Q) ----
add("tost.par.1", "tostPower", list(list(design = "parallel", diff = 0, margin = 5, sd = 10, n = 40, alpha = 0.05)),
    list(power = power.TOST(alpha = .05, logscale = FALSE, theta0 = 0, theta1 = -5, theta2 = 5, CV = 10, n = 80, design = "parallel", method = "exact")), 1e-8, "R PowerTOST::power.TOST, parallel, total n = 2 x per group")
add("tost.par.2", "tostPower", list(list(design = "parallel", diff = 1, margin = 4, sd = 5, n = 25, alpha = 0.05)),
    list(power = power.TOST(alpha = .05, logscale = FALSE, theta0 = 1, theta1 = -4, theta2 = 4, CV = 5, n = 50, design = "parallel", method = "exact")), 1e-8, "R PowerTOST::power.TOST, parallel")
add("tost.par.unequal", "tostPower", list(list(design = "parallel", diff = 0, margin = 5, sd = 10, n1 = 30, n2 = 50, alpha = 0.05)),
    list(power = power.TOST(alpha = .05, logscale = FALSE, theta0 = 0, theta1 = -5, theta2 = 5, CV = 10, n = c(30, 50), design = "parallel", method = "exact")), 1e-8, "R PowerTOST::power.TOST, parallel with group sizes 30 and 50")
add("tost.xo.1", "tostPower", list(list(design = "crossover", ratio = 0.95, cv = 0.25, n = 20, level = 0.9)),
    list(power = power.TOST(alpha = .05, theta0 = 0.95, CV = 0.25, n = 40, design = "2x2", method = "exact")), 1e-8, "R PowerTOST::power.TOST, 2x2 crossover, 20 per sequence")
add("tost.xo.2", "tostPower", list(list(design = "crossover", ratio = 1.05, cv = 0.18, n = 14, level = 0.9)),
    list(power = power.TOST(alpha = .05, theta0 = 1.05, CV = 0.18, n = 28, design = "2x2", method = "exact")), 1e-8, "R PowerTOST::power.TOST, 2x2 crossover")
add("tost.xo.3", "tostPower", list(list(design = "crossover", ratio = 1, cv = 0.3, n = 30, level = 0.95)),
    list(power = power.TOST(alpha = .025, theta0 = 1, CV = 0.3, n = 60, design = "2x2", method = "exact")), 1e-8, "R PowerTOST::power.TOST, 2x2 crossover, 95% interval (alpha 0.025 each side)")
add("tost.paired.1", "tostPower", list(list(design = "paired", diff = 0, margin = 3, sd = 6, n = 30, alpha = 0.05)),
    list(power = power.TOST(alpha = .05, logscale = FALSE, theta0 = 0, theta1 = -3, theta2 = 3, CV = 6 / sqrt(2), n = 30, design = "paired", method = "exact")), 1e-8, "R PowerTOST::power.TOST, paired (CV = SD of differences / sqrt 2)")
add("tost.xo.notes", "tostPower", list(list(design = "crossover", ratio = 0.95, cv = 0.2, n = 10, level = 0.9)),
    list(power = power.TOST(alpha = .05, theta0 = 0.95, CV = 0.2, n = 20, design = "2x2", method = "exact")), 1e-8, "R PowerTOST::power.TOST, 2x2 crossover, 10 per sequence (the example NOTES recalled, now run)")
tn <- function(id, args, R) add(id, "tostN", list(args), R, 1e-8, "R PowerTOST::sampleN.TOST(method = exact)")
s <- sampleN.TOST(alpha = .05, targetpower = .8, logscale = FALSE, theta0 = 1, theta1 = -5, theta2 = 5, CV = 10, design = "parallel", method = "exact", print = FALSE)
tn("tostN.par.1", list(design = "parallel", diff = 1, margin = 5, sd = 10, power = 0.8, alpha = 0.05), list(n = s[["Sample size"]] / 2, power = s[["Achieved power"]]))
s <- sampleN.TOST(alpha = .05, targetpower = .9, theta0 = 0.95, CV = 0.25, design = "2x2", method = "exact", print = FALSE)
tn("tostN.xo.1", list(design = "crossover", ratio = 0.95, cv = 0.25, power = 0.9, level = 0.9), list(n = s[["Sample size"]] / 2, power = s[["Achieved power"]]))
s <- sampleN.TOST(alpha = .05, targetpower = .8, theta0 = 0.95, CV = 0.25, design = "2x2", method = "exact", print = FALSE)
tn("tostN.xo.2", list(design = "crossover", ratio = 0.95, cv = 0.25, power = 0.8, level = 0.9), list(n = s[["Sample size"]] / 2, power = s[["Achieved power"]]))
s <- sampleN.TOST(alpha = .05, targetpower = .8, logscale = FALSE, theta0 = 0, theta1 = -3, theta2 = 3, CV = 6 / sqrt(2), design = "paired", method = "exact", print = FALSE)
tn("tostN.paired.1", list(design = "paired", diff = 0, margin = 3, sd = 6, power = 0.8, alpha = 0.05), list(n = s[["Sample size"]], power = s[["Achieved power"]]))
# ---- Lachin-Foulkes ----
# (a) the original paper's test on the difference in hazards, written out in base R from the paper's formula (the engine's own method;
#     an independent re-computation, weaker than a package); (b) gsDesign::nSurv, which tests the log hazard ratio (the engine's default
#     since 2026-11-19; each case names its scale).
lf <- function(lc, hr, eta, R, T, ratio = 1, alpha = 0.05, power = 0.8) {
  lt <- lc * hr; psi <- function(l) { s <- l + eta; l / s * (1 - (exp(-s * (T - R)) - exp(-s * T)) / (s * R)) }
  Qc <- 1 / (1 + ratio); Qt <- ratio / (1 + ratio); lb <- Qc * lc + Qt * lt; phi <- function(l) l^2 / psi(l)
  za <- qnorm(1 - alpha / 2); zb <- qnorm(power)
  N <- (za * sqrt(phi(lb) * (1 / Qc + 1 / Qt)) + zb * sqrt(phi(lc) / Qc + phi(lt) / Qt))^2 / (lc - lt)^2
  list(N = N, nC = ceiling(N * Qc - 1e-9), nT = ceiling(N * Qt - 1e-9), eC = ceiling(N * Qc - 1e-9) * psi(lc), eT = ceiling(N * Qt - 1e-9) * psi(lt))
}
lfcase <- function(id, lc, hr, eta, R, T, ratio = 1, power = 0.8) {
  r <- lf(lc, hr, eta, R, T, ratio, 0.05, power)
  add(id, "lachinFoulkesN", list(list(controlHazard = lc, hazardRatio = hr, accrual = R, duration = T, dropoutHazard = eta, ratio = ratio, power = power, scale = "difference")),
      list(nExact = r$N, nControl = r$nC, nTreated = r$nT, eventsControl = r$eC, eventsTreated = r$eT), 1e-9,
      "R base re-computation of Lachin and Foulkes (1986), difference-in-hazards test (not a package)")
  # power at a given n by the same formula
  n <- r$nC + r$nT; Qc <- r$nC / n; Qt <- r$nT / n; lt <- lc * hr
  psi <- function(l) { s <- l + eta; l / s * (1 - (exp(-s * (T - R)) - exp(-s * T)) / (s * R)) }; phi <- function(l) l^2 / psi(l); lb <- Qc * lc + Qt * lt
  zB <- (abs(lc - lt) * sqrt(n) - qnorm(.975) * sqrt(phi(lb) * (1 / Qc + 1 / Qt))) / sqrt(phi(lc) / Qc + phi(lt) / Qt)
  add(paste0(id, ".power"), "lachinFoulkesPower", list(list(controlHazard = lc, hazardRatio = hr, accrual = R, duration = T, dropoutHazard = eta, nControl = r$nC, nTreated = r$nT, scale = "difference")),
      list(power = pnorm(zB)), 1e-9, "R base re-computation of Lachin and Foulkes (1986) power")
}
lfcase("lf.1", 0.1, 0.6, 0.02, 2, 5); lfcase("lf.2", 0.25, 0.5, 0, 1, 3); lfcase("lf.3", 0.05, 0.7, 0.01, 3, 8, 2, 0.9)
gs <- function(id, lc, hr, eta, R, T) {
  x <- nSurv(lambdaC = lc, hr = hr, eta = eta, R = R, T = T, minfup = T - R, ratio = 1, alpha = 0.025, beta = 0.2, sided = 1)
  add(id, "lachinFoulkesN", list(list(controlHazard = lc, hazardRatio = hr, accrual = R, duration = T, dropoutHazard = eta, ratio = 1, power = 0.8, scale = "logHazardRatio")),
      list(nExact = x$n), 1e-4, "R gsDesign::nSurv 3.11.0 (method LachinFoulkes; variance of the LOG hazard ratio)")
}
gs("lf.gsDesign.1", 0.1, 0.6, 0.02, 2, 5); gs("lf.gsDesign.2", 0.25, 0.5, 0, 1, 3)

# ---- survival by events with staggered entry and loss (survivalN / survivalPower): gsDesign::nSurv, method Schoenfeld or Freedman ----
# nSurv with T and minfup given solves the accrual rate; n = rate x R, d = expected events. The engine's controlDead is the share of
# controls dead by deadBy, so lambdaC = -log(1 - controlDead) / deadBy; morePer100 is set so the treated hazard is hr x lambdaC.
sv <- function(id, cd, hr, R, T, eta = 0, ratio = 1, method = "Schoenfeld", power = 0.8, deadBy = T) {
  lc <- -log(1 - cd) / deadBy; td <- 1 - (1 - cd)^hr
  x <- nSurv(lambdaC = lc, hr = hr, eta = eta, R = R, T = T, minfup = T - R, ratio = ratio, alpha = 0.025, beta = 1 - power, sided = 1, method = method)
  a <- list(controlDead = cd, morePer100 = 100 * (td - cd), accrual = R, duration = T, dropoutHazard = eta, ratio = ratio, method = tolower(method), power = power)
  if (deadBy != T) a$deadBy <- deadBy
  add(id, "survivalN", list(a), list(nExact = x$n, eventsExact = x$d), 1e-6, paste0("R gsDesign::nSurv(method = '", method, "') ", packageVersion("gsDesign"), "; two-sided 0.05 as one-sided 0.025"))
}
sv("surv.follow.1", 1 - exp(-0.5), 0.6, 2, 5, 0.02); sv("surv.follow.2", 0.5, 0.5, 1, 3)
sv("surv.follow.3", 0.3, 0.7, 3, 8, 0.01, 2, "Schoenfeld", 0.9); sv("surv.follow.4", 0.4, 0.6, 2, 5, 0.05, 1, "Freedman")
sv("surv.follow.5", 0.6, 0.65, 0.5, 2, 0.1, 0.5, "Schoenfeld", 0.8, 1)
# ---- factorial designs: WebPower::wp.kanova (lambda = f^2 N, df2 = N - cells) ----
fk <- function(id, levels, term, f, n) {
  ng <- prod(levels); ndf <- prod(levels[term + 1] - 1)
  add(id, "factorialPower", list(list(levels = levels, term = term, f = f, n = n)), list(power = wp.kanova(n = n * ng, ndf = ndf, f = f, ng = ng, alpha = 0.05)$power), 1e-8, "R WebPower::wp.kanova")
}
fk("fact.p.1", c(2, 3), 0, 0.25, 15); fk("fact.p.2", c(2, 3), c(0, 1), 0.25, 15); fk("fact.p.3", c(3, 4), 1, 0.4, 5)
fk("fact.p.4", c(2, 2, 3), c(0, 1, 2), 0.3, 8); fk("fact.p.5", c(4, 4), c(0, 1), 0.1, 30)
fkn <- function(id, levels, term, f, power = 0.8) {
  ng <- prod(levels); ndf <- prod(levels[term + 1] - 1); N <- wp.kanova(ndf = ndf, f = f, ng = ng, alpha = 0.05, power = power)$n
  add(id, "factorialN", list(list(levels = levels, term = term, f = f, power = power)), list(nExact = N / ng), 1e-5, "R WebPower::wp.kanova solved for N (uniroot tolerance); n per cell = N / cells")
}
fkn("fact.n.1", c(2, 3), c(0, 1), 0.25); fkn("fact.n.2", c(3, 3), 0, 0.4, 0.9)
# ---- kappa, two raters, yes/no: kappaSize::PowerBinary (Donner and Eliasziw 1992) ----
kp <- function(id, k0, k1, p, alpha = 0.05, power = 0.8) {
  r <- PowerBinary(kappa0 = k0, kappa1 = k1, props = p, raters = 2, alpha = alpha, power = power)
  add(id, "kappaN", list(list(kappa0 = k0, kappa1 = k1, prevalence = p, alpha = alpha, power = power)), list(nExact = r$N), 1e-4, "R kappaSize::PowerBinary (real n; its root-finding tolerance; two-sided goodness-of-fit test)")
}
kp("kappa.n.1", 0.4, 0.6, 0.3); kp("kappa.n.2", 0.6, 0.8, 0.5); kp("kappa.n.3", 0.2, 0.5, 0.1, 0.05, 0.9); kp("kappa.n.4", 0.5, 0.7, 0.4, 0.01)
# ---- two variances: base R pf (R's nmath) and a seeded simulation of var.test ----
vr <- function(id, rho, n1, n2) {
  d1 <- n1 - 1; d2 <- n2 - 1; pw <- pf(qf(0.975, d1, d2) / rho, d1, d2, lower.tail = FALSE) + pf(qf(0.025, d1, d2) / rho, d1, d2)
  add(id, "varianceRatioPower", list(list(ratio = rho, n1 = n1, n2 = n2)), list(power = pw), 1e-9, "R base pf / qf re-computation of the exact F power (not a package)")
  set.seed(19); sim <- mean(replicate(20000, var.test(rnorm(n1, sd = sqrt(rho)), rnorm(n2))$p.value < 0.05))
  add(paste0(id, ".sim"), "varianceRatioPower", list(list(ratio = rho, n1 = n1, n2 = n2)), list(power = sim), 0.03, "R var.test, seeded simulation of 20,000 trials (relative 0.03)")
}
vrn <- function(id, rho, k, power = 0.8) { # smallest whole n1 (n2 = ceiling(k n1)) by brute force with base R pf
  pw <- function(n1) { n2 <- max(2, ceiling(k * n1 - 1e-9)); d1 <- n1 - 1; d2 <- n2 - 1; pf(qf(0.975, d1, d2) / rho, d1, d2, lower.tail = FALSE) + pf(qf(0.025, d1, d2) / rho, d1, d2) }
  n1 <- 2; while (pw(n1) < power) n1 <- n1 + 1
  add(id, "varianceRatioN", list(list(ratio = rho, allocation = k, power = power)), list(n1 = n1, n2 = max(2, ceiling(k * n1 - 1e-9)), power = pw(n1)), 1e-9, "R base pf, brute-force search from n1 = 2 (not a package)")
}
vrn("var.n.1", 2, 0.05); vrn("var.n.2", 3, 0.1); vrn("var.n.3", 0.5, 1.5)
vr("var.p.1", 2, 30, 30); vr("var.p.2", 0.5, 20, 40); vr("var.p.3", 3, 12, 15)
# ---- Spearman (Bonett-Wright approximation): seeded simulation of cor.test(method = 'spearman') on bivariate normal data ----
sp <- function(id, rs, n) {
  rp <- 2 * sin(pi * rs / 6); set.seed(19)
  sim <- mean(replicate(20000, { x <- rnorm(n); y <- rp * x + sqrt(1 - rp^2) * rnorm(n); suppressWarnings(cor.test(x, y, method = "spearman", exact = FALSE)$p.value) < 0.05 }))
  add(id, "spearmanPower", list(list(r = rs, n = n)), list(power = sim), 0.02, "R cor.test(method = 'spearman'), seeded simulation of 20,000 trials, bivariate normal (relative 0.02)")
}
sp("spear.sim.1", 0.3, 85); sp("spear.sim.2", 0.5, 30); sp("spear.sim.3", -0.2, 200); sp("spear.sim.4", 0.7, 15); sp("spear.sim.5", 0.8, 10)
# ---- partial correlation: pwr::pwr.r.test at n - q (the engine's Pearson method) ----
pc <- function(id, r, n, q) add(id, "partialCorPower", list(list(r = r, n = n, q = q)), list(power = pwr.r.test(n = n - q, r = r)$power), 1e-9, "R pwr::pwr.r.test at n - q")
pc("pcor.p.1", 0.3, 80, 2); pc("pcor.p.2", 0.25, 150, 5)
out <- list(meta = list(made = "2026-11-19", R = R.version.string, pwr = as.character(packageVersion("pwr")), PowerTOST = as.character(packageVersion("PowerTOST")), gsDesign = as.character(packageVersion("gsDesign")), WebPower = as.character(packageVersion("WebPower")), kappaSize = as.character(packageVersion("kappaSize"))), cases = cases)
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA), "r_check.json"); cat(length(cases), "cases\n")
