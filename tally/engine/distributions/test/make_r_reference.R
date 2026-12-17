# Third reference: the same cases in R (numbers only; R is not shipped, linked or read).
# Run: Rscript test/make_r_reference.R   (reads cases.tsv, writes r_reference.tsv beside it)
args <- commandArgs(trailingOnly = FALSE)
here <- dirname(sub("^--file=", "", args[grep("^--file=", args)]))
lines <- readLines(file.path(here, "cases.tsv"))
one <- function(line) {
  parts <- strsplit(line, "\t")[[1]]
  bits <- strsplit(parts[1], "_")[[1]]; fam <- bits[1]; kind <- bits[2]
  a <- as.numeric(parts[-1]); x <- a[1]
  low <- kind %in% c("cdf", "quantile"); isp <- kind %in% c("cdf", "sf")
  pq <- function(p, q, ...) if (isp) p(x, ..., lower.tail = low) else q(x, ..., lower.tail = low)
  switch(fam,
    norm = pq(pnorm, qnorm),
    t = pq(pt, qt, a[2]),
    f = pq(pf, qf, a[2], a[3]),
    chi2 = pq(pchisq, qchisq, a[2]),
    beta = pq(pbeta, qbeta, a[2], a[3]),
    gamma = pq(pgamma, qgamma, shape = a[2], scale = a[3]),
    nct = pq(pt, qt, a[2], ncp = a[3]),
    ncchi2 = pq(pchisq, qchisq, a[2], ncp = a[3]),
    ncf = pq(pf, qf, a[2], a[3], ncp = a[4]),
    binom = pq(pbinom, qbinom, a[2], a[3]),
    pois = pq(ppois, qpois, a[2]),
    nbinom = pq(pnbinom, qnbinom, a[2], a[3]),
    hyper = pq(phyper, qhyper, a[2], a[4] - a[2], a[3]))
}
vals <- suppressWarnings(vapply(lines, one, numeric(1)))
writeLines(c(paste("# R", getRversion()), sprintf("%.17g", vals)), file.path(here, "r_reference.tsv"))
cat(length(vals), "values written\n")
