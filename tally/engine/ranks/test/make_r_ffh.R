# Reference P values for the r x c network search (tables.mjs, ffhNetwork): base R stats::fisher.test, exact
# (FEXACT network algorithm, workspace = 2e8), run as a reference only. Tables made by a seeded generator
# (seed 2026, shapes 2 x 4 to 6 x 6, n 30 to 5,000). A case R does not finish in 120 s is left out.
# Run: Rscript test/make_r_ffh.R   (R 4.3.3, Ubuntu's archive; writes test/r_ffh.json)
library(jsonlite)
cases <- list(
  list(id = "ffh.net.1", m = matrix(c(46,53,22,45,48,30,46,84,60,50,54,62), 2, byrow = TRUE)),
  list(id = "ffh.net.2", m = matrix(c(58,35,44,6,58,26,69,27,36,82,89,70), 2, byrow = TRUE)),
  list(id = "ffh.net.3", m = matrix(c(6,15,21,12,10,11,7,13,15,7,19,13,13,6,21,13), 2, byrow = TRUE)),
  list(id = "ffh.net.4", m = matrix(c(6,3,10,16,19,3,22,10,21,9,12,17,10,15,17,10), 2, byrow = TRUE)),
  list(id = "ffh.net.5", m = matrix(c(98,89,241,250,300,236,113,292,117,264), 2, byrow = TRUE)),
  list(id = "ffh.net.6", m = matrix(c(216,151,149,255,259,235,190,84,193,267), 2, byrow = TRUE)),
  list(id = "ffh.net.7", m = matrix(c(32,47,23,40,47,39,21,16,35), 3, byrow = TRUE)),
  list(id = "ffh.net.8", m = matrix(c(47,1,22,42,26,40,46,36,39), 3, byrow = TRUE)),
  list(id = "ffh.net.9", m = matrix(c(14,10,14,13,13,5,11,5,6,15,9,5), 3, byrow = TRUE)),
  list(id = "ffh.net.10", m = matrix(c(6,2,4,7,16,0,18,8,14,13,16,15), 3, byrow = TRUE)),
  list(id = "ffh.net.11", m = matrix(c(3,4,5,3,8,8,5,4,6,9,6,8,7,6,8), 3, byrow = TRUE)),
  list(id = "ffh.net.12", m = matrix(c(5,1,12,2,8,5,12,3,7,11,3,2,4,11,3), 3, byrow = TRUE)),
  list(id = "ffh.net.13", m = matrix(c(3,5,3,4,2,2,5,6,3,7,4,3,4,5,2,3,5,4), 3, byrow = TRUE)),
  list(id = "ffh.net.14", m = matrix(c(6,5,3,9,2,1,3,1,1,6,1,3,1,4,2,9,4,8), 3, byrow = TRUE)),
  list(id = "ffh.net.15", m = matrix(c(5,5,3,3,3,4,4,1,5,3,4,5,2,4,5,5), 4, byrow = TRUE)),
  list(id = "ffh.net.16", m = matrix(c(1,3,3,6,4,1,4,2,4,4,5,3,4,5,6,5), 4, byrow = TRUE)),
  list(id = "ffh.net.17", m = matrix(c(4,9,10,7,5,7,9,5,7,6,3,9,5,7,3,5), 4, byrow = TRUE)),
  list(id = "ffh.net.18", m = matrix(c(5,13,1,3,2,11,6,11,6,10,10,3,5,7,2,4), 4, byrow = TRUE)),
  list(id = "ffh.net.19", m = matrix(c(4,3,2,4,4,1,4,4,1,5,3,5,4,1,1,1,3,2,5,2), 4, byrow = TRUE)),
  list(id = "ffh.net.20", m = matrix(c(1,4,4,1,3,5,2,3,3,2,1,3,5,3,5,5,4,2,2,2), 4, byrow = TRUE)),
  list(id = "ffh.net.21", m = matrix(c(2,1,2,2,1,1,1,2,2,2,2,2,3,1,2,2,1,2,2,1,2,2,2,2), 4, byrow = TRUE)),
  list(id = "ffh.net.22", m = matrix(c(2,1,3,0,4,2,4,1,3,2,0,2,3,3,2,1,1,2,4,1,0,2,1,1), 4, byrow = TRUE)),
  list(id = "ffh.net.23", m = matrix(c(2,2,2,1,1,3,2,1,3,2,2,2,1,2,1,2,1,1,1,2,1,3,2,1,1), 5, byrow = TRUE)),
  list(id = "ffh.net.24", m = matrix(c(2,2,1,2,2,2,3,1,2,2,2,0,2,0,2,3,2,1,0,1,1,1,2,0,1), 5, byrow = TRUE)),
  list(id = "ffh.net.25", m = matrix(c(4,1,1,2,2,1,1,2,2,4,3,3,1,3,2,2,2,2,4,3,3,4,1,3,2), 5, byrow = TRUE)),
  list(id = "ffh.net.26", m = matrix(c(2,1,3,0,4,1,3,1,2,3,4,2,4,1,2,1,3,2,1,4,1,4,4,2,4), 5, byrow = TRUE)),
  list(id = "ffh.net.27", m = matrix(c(51,79,132,81,104,59,143,117,35), 3, byrow = TRUE)),
  list(id = "ffh.net.28", m = matrix(c(82,19,30,122,15,114,135,149,135), 3, byrow = TRUE)),
  list(id = "ffh.net.29", m = matrix(c(5,2,3,3,4,4,4,4,4,3,2,5,5,7,2,6,3,6,5,5), 2, byrow = TRUE)),
  list(id = "ffh.net.30", m = matrix(c(5,4,1,3,8,3,1,2,1,4,7,6,8,5,4,3,8,2,1,6), 2, byrow = TRUE)),
  list(id = "ffh.net.31", m = matrix(c(1,1,1,2,1,2,1,2,1,1,2,1,1,2,1,2,1,1,1,2,2,0,1,1,1,1,1,1,1,1), 5, byrow = TRUE)),
  list(id = "ffh.net.32", m = matrix(c(0,1,2,0,1,0,2,2,0,1,2,2,0,1,2,1,2,2,1,2,2,2,1,0,0,0,1,1,1,1), 5, byrow = TRUE)),
  list(id = "ffh.net.33", m = matrix(c(1,1,1,1,1,1,1,0,1,0,1,1,1,0,1,1,1,1,1,1,0,1,1,1,0,0,1,1,1,1,1,1,1,1,1,1), 6, byrow = TRUE)),
  list(id = "ffh.net.34", m = matrix(c(1,1,1,0,1,1,0,0,1,1,1,1,0,1,1,1,1,1,0,0,1,0,1,1,1,1,1,1,1,1,1,0,0,1,1,1), 6, byrow = TRUE)),
  list(id = "ffh.net.35", m = matrix(c(3,3,2,3,3,2,3,2,3,3,1,2,3,4,3,3,2,2,1,2,2), 3, byrow = TRUE)),
  list(id = "ffh.net.36", m = matrix(c(1,1,1,4,3,3,5,2,4,4,2,1,6,2,5,2,0,1,2,1,3), 3, byrow = TRUE)),
  list(id = "ffh.net.37", m = matrix(c(14,7,11,14,6,3,10,4,8,10,9,14,10,14,9,9), 4, byrow = TRUE)),
  list(id = "ffh.net.38", m = matrix(c(2,17,18,10,2,22,4,19,5,20,5,1,14,5,1,3), 4, byrow = TRUE)),
  list(id = "ffh.net.39", m = matrix(c(508,625,473,702,408,1074,606,605), 2, byrow = TRUE)),
  list(id = "ffh.net.40", m = matrix(c(1121,696,433,27,717,1035,803,168), 2, byrow = TRUE))
)
out <- list()
for (cs in cases) {
  setTimeLimit(elapsed = 120, transient = TRUE)
  t0 <- proc.time()[["elapsed"]]
  p <- tryCatch(fisher.test(cs$m, workspace = 2e8)$p.value, error = function(e) NA)
  setTimeLimit(elapsed = Inf)
  s <- proc.time()[["elapsed"]] - t0
  cat(cs$id, p, s, "\n")
  if (!is.na(p)) out[[length(out) + 1]] <- list(id = cs$id, table = unname(split(cs$m, row(cs$m))), p = p, rSeconds = round(s, 2))
}
# one slow case run once by hand (542 s here; not rerun by this script): 5 x 5, n = 145
out[[length(out) + 1]] <- list(id = "ffh.net.slow5x5", table = list(c(8,3,5,2,4), c(4,9,6,3,2), c(2,5,12,8,3), c(6,2,4,11,5), c(3,4,2,5,9)), p = 0.0081840599451516779, rSeconds = 542)
writeLines(toJSON(list(source = paste(R.version.string, "stats::fisher.test(workspace = 2e8)"), cases = out), digits = NA, auto_unbox = TRUE, pretty = TRUE), "test/r_ffh.json")
