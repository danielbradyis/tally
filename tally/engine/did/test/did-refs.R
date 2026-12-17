# Makes did-refs.json: R `did` (GPL: numbers only, nothing copied) on the stored reference panel and on
# simulated panels with covariates. Needs the did package (CRAN). Run in this folder:
#   Rscript did-refs.R /path/to/refdata.csv   (refdata.csv: id,t,g,y of G9.didStaggered.1)
suppressMessages(library(did))
args <- commandArgs(TRUE)
ref <- read.csv(args[1])
js <- function(x) {
  if (is.null(x)) return("null")
  if (is.list(x)) { if (!is.null(names(x))) return(paste0("{", paste0('"', names(x), '":', sapply(x, js), collapse = ","), "}")); return(paste0("[", paste(sapply(x, js), collapse = ","), "]")) }
  if (is.character(x)) { if (length(x) == 1) return(paste0('"', x, '"')); return(paste0("[", paste0('"', x, '"', collapse = ","), "]")) }
  v <- ifelse(is.finite(x), sprintf("%.15g", x), "null")
  if (length(x) == 1) v else paste0("[", paste(v, collapse = ","), "]")
}
sim <- function(seed, n, T, starts, shares) {
  set.seed(seed)
  g <- sample(starts, n, replace = TRUE, prob = shares)
  x1 <- rnorm(n); x2 <- rbinom(n, 1, 0.5)
  a <- rnorm(n)
  rows <- do.call(rbind, lapply(1:n, function(i) data.frame(id = i, t = 1:T, g = g[i], x1 = x1[i], x2 = x2[i],
    y = a[i] + 0.3 * (1:T) + 0.5 * x1[i] * (1:T) / T + 0.4 * x2[i] +
        ifelse(g[i] > 0 & (1:T) >= g[i], 1 + 0.5 * x1[i] + 0.3 * ((1:T) - g[i]), 0) + rnorm(T, 0, 0.8))))
  rows
}
run <- function(data, cg, est, base, ant, xf) {
  r <- att_gt(yname = "y", tname = "t", idname = "id", gname = "g", xformla = xf, data = data, control_group = cg,
              est_method = est, base_period = base, anticipation = ant, bstrap = FALSE, cband = FALSE, print_details = FALSE)
  out <- list(cells = list(g = r$group, t = r$t, att = r$att, se = r$se))
  for (ty in c("simple", "group", "dynamic", "calendar")) {
    a <- aggte(r, type = ty, bstrap = FALSE, cband = FALSE, na.rm = TRUE)
    o <- list(overall = c(a$overall.att, a$overall.se))
    if (ty != "simple") o$key <- a$egt; if (ty != "simple") o$att <- a$att.egt; if (ty != "simple") o$se <- a$se.egt
    out[[ty]] <- o
  }
  out
}
cases <- list()
add <- function(id, data, cg, est, base, ant, xf, xnames) {
  d <- list(id = data$id, t = data$t, g = data$g, y = data$y)
  for (nm in xnames) d[[nm]] <- data[[nm]]
  cases[[length(cases) + 1]] <<- list(id = id, data = d, opts = list(controlGroup = cg, estMethod = est, basePeriod = base, anticipation = ant), use = as.list(all.vars(xf)),
                                     expect = run(data, cg, est, base, ant, xf))
}
add("ref.universal", ref, "notyettreated", "dr", "universal", 0, ~1, c())
add("ref.nevertreated", ref, "nevertreated", "dr", "varying", 0, ~1, c())
add("ref.anticipation1", ref, "notyettreated", "dr", "varying", 1, ~1, c())
d1 <- sim(1, 120, 6, c(0, 3, 4, 5), c(.3, .25, .25, .2))
add("cov.dr.notyet", d1, "notyettreated", "dr", "varying", 0, ~x1 + x2, c("x1", "x2"))
add("cov.reg.never", d1, "nevertreated", "reg", "varying", 0, ~x1 + x2, c("x1", "x2"))
add("cov.dr.universal.never", d1, "nevertreated", "dr", "universal", 0, ~x1, c("x1", "x2"))
d2 <- sim(2, 90, 7, c(0, 3, 5, 6), c(.15, .5, .2, .15))
add("cov.dr.uneven", d2, "notyettreated", "dr", "varying", 0, ~x1, c("x1", "x2"))
d3 <- sim(3, 80, 7, c(3, 4, 6), c(.4, .35, .25))
add("nonever.notyet", d3, "notyettreated", "dr", "varying", 0, ~1, c("x1", "x2"))
writeLines(js(list(source = paste("R", R.version.string, "did", as.character(packageVersion("did")), "(numbers only)"), cases = cases)), "did-refs.json")
cat("cases", length(cases), "\n")
