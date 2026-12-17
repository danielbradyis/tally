/* Brute-force reference for exact Spearman counts (make_spearman_counts.py compiles and runs it).
   Reads n, then n integers a[i] (x ranks, doubled) and n integers b[i] (y ranks, doubled); visits all n! orders p of
   b (Heap's algorithm) and prints, for every value v of sum (a[i] - b[p(i)])^2 that occurs, "v count". */
#include <stdio.h>
#include <stdlib.h>
int main(void) {
  int n, a[16], b[16], c[16] = {0};
  if (scanf("%d", &n) != 1 || n < 1 || n > 13) return 1;
  for (int i = 0; i < n; i++) if (scanf("%d", &a[i]) != 1) return 1;
  for (int i = 0; i < n; i++) if (scanf("%d", &b[i]) != 1) return 1;
  long max = 0; for (int i = 0; i < n; i++) max += 4L * (2 * n) * (2 * n);
  unsigned long long *cnt = calloc(max + 1, sizeof *cnt);
#define VISIT { long s = 0; for (int k = 0; k < n; k++) { long d = a[k] - b[k]; s += d * d; } cnt[s]++; }
  VISIT
  for (int i = 1; i < n;) {
    if (c[i] < i) { int j = i % 2 ? c[i] : 0, t = b[j]; b[j] = b[i]; b[i] = t; VISIT c[i]++; i = 1; } else { c[i] = 0; i++; }
  }
  for (long v = 0; v <= max; v++) if (cnt[v]) printf("%ld %llu\n", v, cnt[v]);
  return 0;
}
