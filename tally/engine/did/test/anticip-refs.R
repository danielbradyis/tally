# Makes anticip-refs.json: the anticipation option against R (numbers only, no code read or copied) on
# synthetic seeded staggered panels whose effects start before g. Run in this folder:
#   R_LIBS=/tmp/Rlib Rscript anticip-refs.R
# Callaway-Sant'Anna: did::att_gt(anticipation = a). Sun-Abraham: fixest::sunab(g, t, ref.p = -1 - a) on the
# panel with Tally's cohort rules (units with g - a at or before the first period left out; last cohort as
# control loses periods from g - a). Imputation and pre-trends: didimputation with g shifted to g - a
# (the untreated sample is then t < g - a); horizons relabelled e = e' - a; the overall over t >= g only
# through didimputation's wtr weights; the joint F from fixest::wald as in pretrend-refs.R.
suppressMessages({ library(did); library(fixest); library(didimputation) })
js <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) { if (!is.null(names(x))) return(paste0("{", paste0('"', names(x), '":', sapply(x, js), collapse = ","), "}")); return(paste0("[", paste(sapply(x, js), collapse = ","), "]")) }
  if (is.character(x)) { if (length(x) == 1) return(paste0('"', x, '"')); return(paste0("[", paste0('"', x, '"', collapse = ","), "]")) }
  v <- ifelse(is.finite(x), sprintf("%.15g", x), "null")
  if (length(x) == 1) v else paste0("[", paste(v, collapse = ","), "]")
}
sim <- function(seed, n, T, starts, shares, a) {   # effects start a periods before g
  set.seed(seed)
  g <- sample(starts, n, replace = TRUE, prob = shares)
  al <- rnorm(n)
  do.call(rbind, lapply(1:n, function(i) data.frame(id = i, t = 1:T, g = g[i],
    y = al[i] + 0.3 * (1:T) + 0.1 * (1:T)^1.5 / T +
        ifelse(g[i] > 0 & (1:T) >= g[i] - a, 0.5 + 0.2 * g[i] + 0.4 * ((1:T) - g[i]), 0) + rnorm(T, 0, 1))))
}
cs <- function(d, cg, a) {
  r <- att_gt(yname = "y", tname = "t", idname = "id", gname = "g", data = d, control_group = cg, anticipation = a,
              bstrap = FALSE, cband = FALSE, print_details = FALSE)
  out <- list(controlGroup = cg, cells = list(g = r$group, t = r$t, att = r$att, se = r$se))
  for (ty in c("simple", "group", "dynamic", "calendar")) {
    ag <- aggte(r, type = ty, bstrap = FALSE, cband = FALSE, na.rm = TRUE)
    o <- list(overall = c(ag$overall.att, ag$overall.se))
    if (ty != "simple") { o$key <- ag$egt; o$att <- ag$att.egt; o$se <- ag$se.egt }
    out[[ty]] <- o
  }
  out
}
lastAsControl <- function(d, a) { gmax <- max(d$g); d <- d[d$t < gmax - a, ]; d$g[d$g == gmax] <- 0; d }
sa <- function(d, a, shifted = FALSE) {   # shifted: a cohort with g after the last period, so sunab gets g - a and ref.p = -1
  f <- if (shifted) feols(y ~ sunab(ifelse(g > 0, g - a, 0), t) | id + t, data = d, cluster = ~id)
       else feols(y ~ sunab(g, t, ref.p = -1 - a) | id + t, data = d, cluster = ~id)
  cs <- summary(f, agg = FALSE); cc <- coef(cs)
  per <- summary(f); pc <- coef(per)
  # Overall over e >= 0 only: with g - a given, those are e' >= a (single digits suffice here).
  att <- if (shifted) summary(f, agg = c(ATT = paste0("^t::[", a, "-9]:cohort"))) else summary(f, agg = "ATT")
  list(cells = list(name = names(cc), est = unname(cc), se = unname(se(cs))),
       byPeriod = list(name = names(pc), est = unname(pc), se = unname(se(per))),
       overall = c(unname(coef(att)["ATT"]), unname(se(att)["ATT"])))
}
shift <- function(d, a) { d$gs <- ifelse(d$g > 0, d$g - a, 0); d$post <- as.numeric(d$g > 0 & d$t >= d$g); d }
bjs <- function(d, a) {
  d <- shift(d, a)
  o <- did_imputation(d, yname = "y", gname = "gs", tname = "t", idname = "id", wtr = "post")
  h <- did_imputation(d, yname = "y", gname = "gs", tname = "t", idname = "id", horizon = TRUE)
  list(overall = c(o$estimate, o$std.error), byPeriod = list(e = as.numeric(h$term) - a, est = h$estimate, se = h$std.error))
}
pt <- function(d, a) {
  d <- shift(d, a)
  o <- did_imputation(d, "y", "gs", "t", "id", pretrends = TRUE)
  o <- o[o$term != "treat", ]
  u <- d[d$gs == 0 | d$t < d$gs, ]
  e <- ifelse(u$gs > 0, u$t - u$gs, -1e6)
  keep <- as.numeric(o$term)
  u$lead <- ifelse(e %in% keep, e, -1e6)
  f <- feols(y ~ i(lead, ref = -1e6) | id + t, u, cluster = ~id)
  w <- wald(f, print = FALSE)
  list(e = keep - a, est = o$estimate, se = o$std.error, waldF = w$stat, df1 = w$df1, df2 = w$df2, p = w$p)
}
cases <- list(
  list(id = "a1.never", seed = 11, n = 80, T = 9, starts = c(0, 4, 6, 8), shares = c(.3, .25, .25, .2), a = 1, ctl = "never"),
  list(id = "a2.dropcohort", seed = 12, n = 90, T = 10, starts = c(0, 3, 5, 8), shares = c(.25, .25, .25, .25), a = 2, ctl = "never"),
  list(id = "a1.nonever", seed = 13, n = 80, T = 9, starts = c(4, 6, 8), shares = c(.4, .3, .3), a = 1, ctl = "auto"),
  list(id = "a1.last", seed = 14, n = 90, T = 9, starts = c(0, 4, 6, 8), shares = c(.25, .25, .25, .25), a = 1, ctl = "last"),
  list(id = "a2.latecohort", seed = 15, n = 90, T = 9, starts = c(0, 5, 10), shares = c(.35, .35, .3), a = 2, ctl = "never", shifted = TRUE))
out <- lapply(cases, function(c) {
  a <- c$a
  d <- sim(c$seed, c$n, c$T, c$starts, c$shares, a)
  dr <- d[!(d$g > 0 & d$g - a <= 1), ]   # no period before g - a: left out (as Tally does)
  ds <- if (c$ctl == "never") dr else lastAsControl(dr, a)
  db <- if (c$ctl == "auto") lastAsControl(dr, a) else dr
  csr <- list(cs(d, "notyettreated", a))
  if (c$ctl != "auto") csr[[2]] <- cs(d, "nevertreated", a)
  list(id = c$id, anticipation = a, controlGroup = if (c$ctl == "last") "lasttreated" else "nevertreated",
       shifted = isTRUE(c$shifted),
       data = list(id = d$id, t = d$t, g = d$g, y = d$y), did = csr, sunab = sa(ds, a, isTRUE(c$shifted)), imputation = bjs(db, a), pretrends = pt(db, a))
})
cat(paste0('{"tool":"R ', R.version$major, ".", R.version$minor, "; did ", packageVersion("did"), "; fixest ", packageVersion("fixest"),
  "; didimputation ", packageVersion("didimputation"), '","cases":', js(out), "}\n"), file = "anticip-refs.json")
