# R references for the cluster permutation of the robust score test in results/survival.mjs (test/survival-perm.test.mjs).
# MIT, Copyright (c) 2026 Daniel Brady. R survival (LGPL): output numbers only, no code taken.
# Run from this folder:  Rscript make_refs_survival_perm.R      -> refs-survival-perm-r.json
# T = coxph(..., cluster = vial, ties = "efron", iter.max = 0)$rscore for every distinct arrangement of the group labels:
# vials holding one group (and one stratum) are permuted among the vials of their stratum; flies in a vial holding several
# groups are permuted within the vial (and stratum). P = share of arrangements with T* >= T (1e-9 relative), the
# observed one included; smallestP = share reaching the largest T*.
suppressMessages({ library(survival); library(jsonlite) })
L <- fromJSON("refs-survival-ladder-r.json")
d <- L$data
at0 <- coxph.control(iter.max = 0)
rs <- function(dd, g, lev, st) {
  dd$g <- factor(g, levels = lev)
  if (!is.null(st)) dd$permStratum <- st   # a column of its own: the data already hold another column named st
  fo <- if (is.null(st)) Surv(time, event) ~ g else Surv(time, event) ~ g + strata(permStratum)
  as.numeric(coxph(fo, data = dd, cluster = vial, ties = "efron", control = at0)$rscore)
}
# all distinct arrangements of a label vector
mperm <- function(x) {
  if (length(x) <= 1) return(list(x))
  out <- list()
  for (u in unique(x)) { rest <- x[-match(u, x)]; for (r in mperm(rest)) out[[length(out) + 1]] <- c(u, r) }
  out
}
perm_ref <- function(dd, lev, st = NULL) {
  s <- if (is.null(st)) rep("", nrow(dd)) else as.character(dd[[st]])
  blocks <- list()                      # each block: list of row sets and their labels
  single <- list()
  for (v in unique(dd$vial)) {
    rows <- which(dd$vial == v)
    if (length(unique(dd$group[rows])) == 1 && length(unique(s[rows])) == 1) {
      k <- paste0("s", s[rows[1]]); single[[k]] <- c(single[[k]], list(rows))
    } else for (k in unique(s[rows])) { r <- rows[s[rows] == k]; blocks[[length(blocks) + 1]] <- lapply(r, identity) }
  }
  blocks <- c(unname(single), blocks)
  blocks <- Filter(function(b) length(unique(sapply(b, function(r) dd$group[r[1]]))) > 1, blocks)
  lists <- lapply(blocks, function(b) mperm(sapply(b, function(r) dd$group[r[1]])))
  sv <- if (is.null(st)) NULL else dd[[st]]
  obs <- rs(dd, dd$group, lev, sv)
  idx <- expand.grid(lapply(lists, seq_along))
  stat <- numeric(nrow(idx))
  for (a in seq_len(nrow(idx))) {
    g <- dd$group
    for (k in seq_along(blocks)) { lab <- lists[[k]][[idx[a, k]]]; for (j in seq_along(blocks[[k]])) g[blocks[[k]][[j]]] <- lab[j] }
    stat[a] <- rs(dd, g, lev, sv)
  }
  top <- max(stat)
  list(statistic = obs, chisqP = pchisq(obs, length(lev) - 1, lower.tail = FALSE), arrangements = length(stat),
       p = mean(stat >= obs - 1e-9 * max(1, obs)), smallestP = mean(stat >= top - 1e-9 * max(1, top)))
}
out <- list(versions = list(R = R.version.string, survival = as.character(packageVersion("survival"))))
two <- d[d$group != "b", ]
out$vial44 <- perm_ref(two, c("a", "c"))                                  # 4 v 4 vials: 70 arrangements
five <- two[two$vial %in% c("v1", "v2", "v8", "v9", "v10"), ]
out$vial23 <- perm_ref(five, c("a", "c"))                                 # 2 v 3 vials: smallest P 0.1
six <- d[d$vial %in% c("v1", "v2", "v5", "v6", "v9", "v10"), ]
out$vial222 <- perm_ref(six, c("a", "b", "c"))                            # 3 groups, 2 vials each: 90 arrangements
mixed <- two; mixed$vial[mixed$vial == "v7"] <- "v4"                      # vial v4 holds 2 a and 2 c flies
out$mixedData <- mixed$vial
out$mixed <- perm_ref(mixed, c("a", "c"))                                 # 20 x 6 = 120 arrangements
two$st2 <- ifelse(two$vial %in% c("v1", "v2", "v7", "v8"), 1L, 2L)
out$strataData <- two$st2
out$strata <- perm_ref(two, c("a", "c"), "st2")                           # vials within 2 strata: 6 x 6 = 36
if (Sys.getenv("PERM_BIG") == "1") out$mixed3 <- perm_ref(d, c("a", "b", "c"))   # 126,000 arrangements (slow)
writeLines(toJSON(out, auto_unbox = TRUE, digits = NA, pretty = FALSE), "refs-survival-perm-r.json")
