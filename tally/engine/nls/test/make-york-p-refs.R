# Reference for the York chi-square probability of fit (nls york-p): R pchisq(lower.tail = FALSE).
# Reads S and n from refs-deming.json (made by make-deming-refs.R) and adds direct upper-tail cases.
# Run from tally/engine/nls/test: Rscript make-york-p-refs.R   (R base, jsonlite)
library(jsonlite)
ref <- fromJSON("refs-deming.json", simplifyVector = FALSE)
n3 <- length(ref$data$d3$x); n1 <- length(ref$data$d1$x)
york <- list()
for (k in c("york.r0", "york.r04", "york.rvec")) york[[k]] <- list(S = ref$cases[[k]]$S, df = n3 - 2)
york[["york.equal"]] <- list(S = ref$cases[["york.equal"]]$S, df = n1 - 2)
for (k in names(york)) york[[k]]$p <- pchisq(york[[k]]$S, york[[k]]$df, lower.tail = FALSE)
grid <- list(c(0, 1), c(1e-3, 1), c(3.841458820694124, 1), c(30, 13), c(500, 10), c(1400, 3), c(2000, 3),
             c(1e-10, 50), c(1e5 + 500, 1e5), c(4.2, 2.5), c(0.5, 0.3))
direct <- lapply(grid, function(g) list(x = g[1], df = g[2], p = pchisq(g[1], g[2], lower.tail = FALSE)))
out <- list(note = paste("R", getRversion(), "pchisq(lower.tail = FALSE); make-york-p-refs.R"),
            york = york, direct = direct)
writeLines(toJSON(out, digits = NA, auto_unbox = TRUE, pretty = TRUE), "refs-york-p.json")
