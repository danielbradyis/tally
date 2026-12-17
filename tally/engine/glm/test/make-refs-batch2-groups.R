# Base R only (R 4.3.3): the grouping lines that REFS-NOTES.md gives for ResourceSelection::hoslem.test and
# generalhoslem::logitgof (unique type 7 quantile breaks, cut(include.lowest = TRUE), right-closed), on
# cases the batch 2 package references do not reach: ties that leave fewer than g groups, and g = 7.
# df = groups formed (with at least one row) - 2. Output: refs-batch2-groups.json (numbers only).
hl <- function(y, f, g) {
  qq <- unique(quantile(f, probs = seq(0, 1, 1 / g)))
  ct <- cut(f, breaks = qq, include.lowest = TRUE)
  stopifnot(!anyNA(ct))
  # An interpolated break between two tied blocks can leave an interval with no row (hlGroups.ties6:
  # the packages then return NaN, 0/0). Tally drops the empty interval: it is not a group.
  empty <- sum(table(ct) == 0); ct <- droplevels(ct)
  o <- xtabs(cbind(y0 = 1 - y, y1 = y) ~ ct); e <- xtabs(cbind(e0 = 1 - f, e1 = f) ~ ct)
  chisq <- sum((o - e)^2 / e); df <- nrow(o) - 2
  list(g = g, groups = nrow(o), emptyDropped = empty, chisq = chisq, df = df, p = pchisq(chisq, df, lower.tail = FALSE),
       observed = unname(unclass(o)[, 1:2]), expected = unname(unclass(e)[, 1:2]), groupSizes = as.vector(table(ct)))
}
set.seed(7); x1 <- rep(0:5, each = 15); y1 <- rbinom(90, 1, plogis(-1.2 + 0.5 * x1))
set.seed(8); x2 <- round(rnorm(95), 2); y2 <- rbinom(95, 1, plogis(0.3 + 0.9 * x2))
f1 <- fitted(glm(y1 ~ x1, binomial)); f2 <- fitted(glm(y2 ~ x2, binomial))
cases <- list(
  list(id = "hlGroups.ties6", args = list(y = y1, x = x1, g = 10), expect = hl(y1, f1, 10)),
  list(id = "hlGroups.g7", args = list(y = y2, x = x2, g = 7), expect = hl(y2, f2, 7)),
  list(id = "hlGroups.g4", args = list(y = y2, x = x2, g = 4), expect = hl(y2, f2, 4)))
jsonlite::write_json(list(made_by = "make-refs-batch2-groups.R, base R 4.3.3 (quantile, cut, xtabs, pchisq)", cases = cases), "refs-batch2-groups.json", digits = NA, auto_unbox = TRUE, pretty = 1)
