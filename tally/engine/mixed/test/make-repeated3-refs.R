# Reference numbers for repeated.mjs, third block: ante-dependence, covariances separate by group and
# empirical (sandwich) covariances. Run from this folder:
#   Rscript test/make-repeated3-refs.R     -> test/repeated3-refs.json
# R 4.3.3, mmrm (Apache 2.0; run as a reference only, no code taken). Sets A and B are read from
# repeated-refs.json (made by make-repeated-refs.R); set D is simulated here with a fixed seed and stored.
suppressMessages({ library(mmrm); library(jsonlite) })
set.seed(20261120)
old <- fromJSON("test/repeated-refs.json", simplifyVector = TRUE)

asData <- function(S) {
  d <- as.data.frame(S$data, stringsAsFactors = FALSE)
  d$id <- factor(d$id); d$visit <- factor(d$visit, levels = S$levels); d$arm <- factor(d$arm); d
}
# Set D: two arms with different covariance matrices (arm B: larger SDs, weaker correlation), 70 subjects,
# 4 visits, drop-out.
simD <- function(nsub = 70, T = 4) {
  SA <- outer(1:T, 1:T, function(i, j) 0.7^abs(i - j)) * outer(1 + 0.2 * (1:T), 1 + 0.2 * (1:T))
  SB <- outer(1:T, 1:T, function(i, j) 0.3^abs(i - j)) * outer(2 + 0.5 * (1:T), 2 + 0.5 * (1:T))
  rows <- list()
  for (s in seq_len(nsub)) {
    arm <- if (s %% 2) "A" else "B"; base <- round(rnorm(1, 10, 2), 3)
    e <- as.vector(t(chol(if (arm == "A") SA else SB)) %*% rnorm(T))
    y <- 3 + 0.5 * base + (arm == "B") * 0.4 * (1:T) + 0.2 * (1:T) + e
    keep <- cumprod(c(1, runif(T - 1) > 0.12)) == 1
    for (v in which(keep)) rows[[length(rows) + 1]] <- data.frame(id = sprintf("D%02d", s), arm = arm, base = base,
      visit = sprintf("V%d", v), vi = v, t = v, y = round(y[v], 4))
  }
  d <- do.call(rbind, rows)
  d$id <- factor(d$id); d$visit <- factor(d$visit, levels = sprintf("V%d", 1:T)); d$arm <- factor(d$arm); d
}
sets <- list(A = list(data = asData(old$sets$A), rhs = "base + arm * visit", levels = old$sets$A$levels),
             B = list(data = asData(old$sets$B), rhs = "arm + visit", levels = old$sets$B$levels),
             D = list(data = simD(), rhs = "base + arm * visit", levels = sprintf("V%d", 1:4)))
# Cases: name -> mmrm covariance term. Ante-dependence alone; group-separate patterns on set D.
casesOf <- list(
  A = c(antedependence = "ad(visit | id)", "antedependence-heterogeneous" = "adh(visit | id)"),
  B = c(antedependence = "ad(visit | id)", "antedependence-heterogeneous" = "adh(visit | id)"),
  D = c("unstructured|arm" = "us(visit | arm / id)", "ar1-heterogeneous|arm" = "ar1h(visit | arm / id)",
        "compound-symmetry|arm" = "cs(visit | arm / id)", "antedependence-heterogeneous|arm" = "adh(visit | arm / id)",
        unstructured = "us(visit | id)"))
# Empirical covariances: on these (set, case) pairs, both "Empirical" and "Empirical-Bias-Reduced".
empOf <- list(A = c("antedependence-heterogeneous"), B = c("antedependence"), D = c("unstructured|arm", "unstructured"))
out <- list(meta = list(R = R.version.string, mmrm = as.character(packageVersion("mmrm"))), sets = list())
for (nm in names(sets)) {
  d <- sets[[nm]]$data; rhs <- sets[[nm]]$rhs
  X <- model.matrix(as.formula(paste("y ~", rhs)), d); p <- ncol(X)
  cols <- if (nm == "B") grep("^visit", colnames(X)) else grep("^armB:visit", colnames(X))
  Lm <- matrix(0, length(cols), p); for (k in seq_along(cols)) Lm[k, cols[k]] <- 1
  cases <- list()
  for (cn in names(casesOf[[nm]])) {
    f <- as.formula(paste("y ~", rhs, "+", casesOf[[nm]][[cn]]))
    polish <- function(method, reml, vcov = NULL) {
      a <- mmrm(f, data = d, control = mmrm_control(method = method, vcov = vcov), reml = reml)
      mmrm(f, data = d, control = mmrm_control(method = method, vcov = vcov, start = a$theta_est, optimizer = "nlminb"), reml = reml)
    }
    tests <- function(fit) {
      one <- lapply(seq_len(p), function(j) { l <- numeric(p); l[j] <- 1; a <- df_1d(fit, l); list(se = a$se, df = a$df, t = a$t_stat) })
      md <- df_md(fit, Lm)
      list(one = one, multi = list(ndf = md$num_df, ddf = md$denom_df, F = md$f_stat, p = md$p_val))
    }
    kr <- polish("Kenward-Roger", TRUE, "Kenward-Roger-Linear"); kr2 <- polish("Kenward-Roger", TRUE, "Kenward-Roger")
    sat <- polish("Satterthwaite", TRUE); ml <- polish("Satterthwaite", FALSE)
    vc <- VarCorr(kr); Sig <- if (is.list(vc)) lapply(vc, function(m) unname(as.matrix(m))) else list(unname(as.matrix(vc)))
    case <- list(coefficients = unname(coef(kr)), seUnadj = unname(sqrt(diag(component(sat, "beta_vcov")))),
      vcovAdj = unname(as.matrix(kr$beta_vcov_adj)), vcovAdj2 = unname(as.matrix(kr2$beta_vcov_adj)),
      theta = unname(kr$theta_est), Sigma = Sig, m2logLikREML = -2 * as.numeric(logLik(kr)),
      m2logLikML = -2 * as.numeric(logLik(ml)), mlCoefficients = unname(coef(ml)), multiCols = cols - 1,
      kr = tests(kr), kr2 = tests(kr2), sat = tests(sat))
    if (cn %in% empOf[[nm]]) {
      emp <- polish("Satterthwaite", TRUE, "Empirical"); br <- polish("Satterthwaite", TRUE, "Empirical-Bias-Reduced")
      case$empirical <- c(list(vcov = unname(as.matrix(vcov(emp)))), tests(emp))
      case$biasReduced <- c(list(vcov = unname(as.matrix(vcov(br)))), tests(br))
    }
    cases[[cn]] <- case
    cat(nm, cn, "done\n")
  }
  dd <- d; dd$id <- as.character(dd$id); dd$visit <- as.character(dd$visit); dd$arm <- as.character(dd$arm)
  out$sets[[nm]] <- list(rhs = rhs, names = colnames(X), levels = sets[[nm]]$levels, cases = cases,
    data = if (nm == "D") as.list(dd[c("id", "arm", "base", "visit", "vi", "t", "y")]) else NULL)
}
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, null = "null"), "test/repeated3-refs.json")
