# R on the central cases of edge2_reference.json (numbers only; R is not shipped, linked or read).
# Run: node -e "for (const c of require('./test/edge2_reference.json').cases) if (/^(f|t|beta)_/.test(c.fn)) console.log([c.fn, ...c.args].join('\t'))" | Rscript test/make_edge2_r_reference.R
# Writes edge2_r_reference.tsv beside this file: the case, then R's value (17 digits).
args <- commandArgs(trailingOnly = FALSE)
here <- dirname(sub("^--file=", "", args[grep("^--file=", args)]))
lines <- readLines(file("stdin"))
one <- function(line) {
  parts <- strsplit(line, "\t")[[1]]
  bits <- strsplit(parts[1], "_")[[1]]; fam <- bits[1]; kind <- bits[2]
  a <- as.numeric(parts[-1]); x <- a[1]
  low <- kind %in% c("cdf", "quantile"); isp <- kind %in% c("cdf", "sf")
  pq <- function(p, q, ...) if (isp) p(x, ..., lower.tail = low) else q(x, ..., lower.tail = low)
  switch(fam, t = pq(pt, qt, a[2]), f = pq(pf, qf, a[2], a[3]), beta = pq(pbeta, qbeta, a[2], a[3]))
}
vals <- suppressWarnings(vapply(lines, one, numeric(1)))
writeLines(c(paste("# R", getRversion()), paste(lines, sprintf("%.17g", vals), sep = "\t")), file.path(here, "edge2_r_reference.tsv"))
cat(length(vals), "values written\n")
