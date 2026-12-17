# engine-fix-1 job D (item 7): reference numbers for intercept-only-predict.test.mjs. R 4.3.3, nnet 7.3-19, MASS 7.3-60.0.1.
# Run: Rscript intercept-only-refs.R   (numbers only; no package source read)
suppressMessages({ library(nnet); library(MASS) })
y <- factor(c("a","a","a","b","b","c","c","c"))
cat("multinom average:", format(colMeans(fitted(multinom(y ~ 1, trace = FALSE))), digits = 7), "\n")
cat("polr average:", format(colMeans(fitted(polr(y ~ 1))), digits = 7), "\n")
p <- c(3, 2, 3) / 8
cat("model SE of each proportion sqrt(p(1-p)/n):", format(sqrt(p * (1 - p) / 8), digits = 10), "\n")
# nested: 18 larvae in 6 cages
cage <- c(1,1,1, 2,2, 3,3,3,3, 4,4,4, 5,5, 6,6,6,6)
z <- c("a","a","b", "a","c", "b","b","c","c", "a","a","a", "c","c", "a","b","c","c")
n <- length(z); G <- length(unique(cage))
cat("larvae", n, "cages", G, "\n")
for (k in c("a","b","c")) {
  ind <- as.numeric(z == k); pk <- mean(ind)
  r <- tapply(ind - pk, cage, sum)
  cat(k, "p", format(pk, digits = 10), "model SE", format(sqrt(pk * (1 - pk) / n), digits = 10),
      "cluster SE sqrt(G/(G-1) sum r^2)/n", format(sqrt(G / (G - 1) * sum(r^2)) / n, digits = 10), "\n")
}
