// Tally engine, distributions module: thin C wrapper over Boost.Math 1.92.0 (BSL-1.0, see
// BOOST_LICENSE_1_0.txt beside this file), double precision. MIT, Copyright (c) 2026 Daniel Brady.
// Every family exports <name>_cdf, _sf (upper tail, by Boost's complement), _quantile and _isf
// (quantile of the upper tail). Bad input returns NaN; nothing throws. A series that fails to
// converge returns NaN, never a best guess (user_evaluation_error below).
#define BOOST_MATH_STANDALONE
#define BOOST_MATH_DOMAIN_ERROR_POLICY ignore_error
#define BOOST_MATH_POLE_ERROR_POLICY ignore_error
#define BOOST_MATH_OVERFLOW_ERROR_POLICY ignore_error
#define BOOST_MATH_EVALUATION_ERROR_POLICY user_error
#define BOOST_MATH_ROUNDING_ERROR_POLICY ignore_error
#define BOOST_MATH_PROMOTE_DOUBLE_POLICY false
// Discrete quantiles: quantile(p) is the smallest k with cdf(k) >= p; isf(q) is the smallest k
// with sf(k) <= q (the conventions of R's q* functions with lower.tail TRUE and FALSE).
#define BOOST_MATH_DISCRETE_QUANTILE_POLICY integer_round_up

#include <cmath>
#include <climits>
#include <limits>
#include <boost/math/distributions/normal.hpp>
#include <boost/math/distributions/students_t.hpp>
#include <boost/math/distributions/fisher_f.hpp>
#include <boost/math/distributions/chi_squared.hpp>
#include <boost/math/distributions/binomial.hpp>
#include <boost/math/distributions/non_central_t.hpp>
#include <boost/math/distributions/non_central_f.hpp>
#include <boost/math/distributions/non_central_chi_squared.hpp>
#include <boost/math/distributions/beta.hpp>
#include <boost/math/distributions/gamma.hpp>
#include <boost/math/distributions/poisson.hpp>
#include <boost/math/distributions/negative_binomial.hpp>
#include <boost/math/distributions/hypergeometric.hpp>

namespace boost { namespace math { namespace policies {
template <class T> T user_evaluation_error(const char*, const char*, const T&) {
  return std::numeric_limits<T>::quiet_NaN();
}
}}}

using namespace boost::math;
static const double NaN = std::numeric_limits<double>::quiet_NaN();
#define EXPORT(type, name) __attribute__((export_name(#name))) type name

// Documented domain of the noncentral families. Outside it the functions return NaN and
// <name>_check says why: 0 inside, 1 degrees of freedom outside, 2 noncentrality outside.
// The limits are those inside which the tests in test/ hold; see NOTES.md.
static const double NC_DF_MAX = 1e4;       // every noncentral degrees-of-freedom argument
static const double NCT_DELTA_MAX = 100;   // |delta| of the noncentral t
static const double NC_LAMBDA_MAX = 1e4;   // lambda of the noncentral chi-squared and F
static bool df_ok(double v) { return v > 0 && v <= NC_DF_MAX; }  // false for NaN
static int nct_dom(double df, double delta) {
  if (!df_ok(df)) return 1;
  return std::fabs(delta) <= NCT_DELTA_MAX ? 0 : 2;
}
static int ncchi2_dom(double df, double lambda) {
  if (!df_ok(df)) return 1;
  return (lambda >= 0 && lambda <= NC_LAMBDA_MAX) ? 0 : 2;
}
static int ncf_dom(double d1, double d2, double lambda) {
  if (!df_ok(d1) || !df_ok(d2)) return 1;
  return (lambda >= 0 && lambda <= NC_LAMBDA_MAX) ? 0 : 2;
}

// --- Edges where Boost 1.92.0 is wrong or loses digits (found 18 November 2026; tests in test/edge.test.mjs) ---
// (1) Arcsine cases. Boost's incomplete beta takes a shortcut at a = b = 1/2 that forms 1 - x in
// double before asin(sqrt(.)): t with 1 df, F with 1 and 1 df and beta(1/2, 1/2) were off by up to
// 6e-10 relative for small arguments. Their closed forms by atan2 are exact to rounding.
static const double PI = 3.141592653589793238462643383279502884;
static bool t_exact(double x, double df, bool upper, double* r) {   // Cauchy: sf = acot(x) / pi
  if (df != 1) return false;
  *r = std::atan2(1.0, upper ? x : -x) / PI;
  return true;
}
static bool f_exact(double x, double a, double b, bool upper, double* r) {
  if (!(a == 1 && b == 1 && x >= 0 && x <= std::numeric_limits<double>::max())) return false;
  double s = std::sqrt(x);
  *r = 2 * (upper ? std::atan2(1.0, s) : std::atan2(s, 1.0)) / PI;
  return true;
}
static bool beta_exact(double x, double a, double b, bool upper, double* r) {
  if (!(a == 0.5 && b == 0.5 && x >= 0 && x <= 1)) return false;
  double s = std::sqrt(x), c = std::sqrt(1 - x);   // 1 - x is the only subtraction; atan2 keeps both ends
  *r = 2 * (upper ? std::atan2(c, s) : std::atan2(s, c)) / PI;
  return true;
}
// (2) Far upper quantiles of F and noncentral F. Boost solves in the beta variable c = a x / (a x + b),
// which cannot hold x once 1 - c nears 1e-16: the relative error grows as 1e-16 a x / b (4e-5 at
// q = 1e-6 with 1 and 1 df) and ends in a false Infinity. Past a x / b = 100 the answer is polished by
// the secant method on log(upper tail) against log x (close to a straight line there; Boost computes
// the tail itself accurately, its density not). q is the upper tail; a lower-tail request with
// p >= 1/2 is polished at q = 1 - p, which is exact in double. An answer beyond the largest double is
// Infinity (as before). No convergence: Boost's own finite answer, else NaN.
template <class SF, class LSF> static double f_polish(const SF& sf, const LSF& logsf, double x0, double q, double ratio) {
  if (!(q > 0 && q <= 0.5) || std::isnan(x0)) return x0;
  const double fail = std::isinf(x0) ? NaN : x0, top = std::numeric_limits<double>::max();
  double xa = std::isinf(x0) ? 1e15 / ratio : x0;
  if (!(xa * ratio > 100)) return x0;
  const double lq = std::log(q);
  // log(sf / q) near the root: log(sf) - log(q) would lose 1e-16 x |log q| (8e-14 at q = 1e-308)
  auto g = [&](double x) {
    double s = sf(x), t = s / q;
    if (s < 1e-280 || !std::isfinite(s)) {   // Boost's tail, if it agrees with the series, else the series
      double l = logsf(x);
      if (!std::isnan(l) && !(s >= 2.2250738585072014e-308 && std::fabs(std::log(s) - l) < 1e-9)) return l - lq;
    }
    return t > 0 && t < INFINITY ? std::log(t) : std::log(s) - lq;
  };
  double ga = g(xa);
  if (ga == 0) return xa;
  if (!std::isfinite(ga)) return fail;
  double h = ga > 0 ? 0.1 : -0.1;              // tail too heavy at xa: the answer is further out
  double xb = xa * std::exp(h);
  for (int i = 0; i < 200; i++) {
    if (xb > top) return INFINITY;             // the answer is beyond the largest double
    if (!(xb > 0)) return fail;
    double gb = g(xb);
    if (gb == 0) return xb;
    if (!std::isfinite(gb) || gb == ga) return fail;
    double step = -gb * h / (gb - ga);
    if (step >= 700) return INFINITY;
    if (!(step > -700)) return fail;
    xa = xb; ga = gb; h = step;
    xb *= std::exp(step);
    if (std::fabs(step) < 1e-11 && xb > 0 && xb <= top) return xb;   // the error left is far below 1e-15
  }
  return fail;
}

// (2b) Near the subnormal range (found 19 November 2026) Boost's incomplete beta underflows to 0 before
// the true tail does (f_isf(1e-308, 5, 3) was 23% off, some noncentral F answers NaN). There the polish
// uses log of the upper tail by the series I_y(p, q) = y^p (1 - y)^q / (p B(p, q)) 2F1(p + q, 1; p + 1; y)
// for small y = df2 / (df2 + df1 x) (Abramowitz and Stegun 26.5.23 with 15.1.1), and for the
// noncentral F its Poisson(lambda / 2) mixture over j, summed on the log scale. NaN (not used) if the
// series would converge slowly.
// log B(p, q) = lgamma(p) + lgamma(q) - lgamma(p + q); for a large shape the last two cancel (4e-12 lost at
// q = 5000, review of round 3), so log Gamma(q) / Gamma(p + q) is taken from Boost's tgamma_delta_ratio.
static double lbeta(double p, double q) {
  if (p > q) std::swap(p, q);
  const double r = boost::math::tgamma_delta_ratio(q, p);
  return r > 0 && std::isfinite(r) ? boost::math::lgamma(p) + std::log(r)
                                   : boost::math::lgamma(p) + boost::math::lgamma(q) - boost::math::lgamma(p + q);
}
static double log_ibeta_small(double y, double p, double q) {   // log I_y(p, q) for y (p + q) < 0.1
  if (!(y > 0 && y * (p + q + 1) < 0.1)) return NaN;
  double term = 1, sum = 1;
  for (int k = 0; k < 60 && term > 1e-17 * sum; k++) { term *= (p + q + k) / (p + 1 + k) * y; sum += term; }
  return p * std::log(y) + q * std::log1p(-y) - std::log(p) - lbeta(p, q) + std::log(sum);
}
static double log_gammap_small(double x, double sc, double a) {   // log P(a, z), z = x / sc < 0.1: z^a e^-z / Gamma(a + 1) sum z^k / (a+1)_k
  const double z = x / sc;   // log z from log x - log sc: x / sc can underflow to 0
  if (!(x > 0 && sc > 0 && z < 0.1)) return NaN;
  double term = 1, sum = 1;
  for (int k = 1; k < 60 && term > 1e-17 * sum; k++) { term *= z / (a + k); sum += term; }
  return a * (std::log(x) - std::log(sc)) - z - boost::math::lgamma(a + 1) + std::log(sum);
}
static double f_logsf(double x, double a, double b) {
  const double r = (b / a) / x;
  return log_ibeta_small(r / (1 + r), b / 2, a / 2);
}
static double ncf_logsf(double x, double a, double b, double l) {   // log of sum_j Poisson(j; l / 2) I_y(b / 2, a / 2 + j)
  const double r = (b / a) / x, y = r / (1 + r), h = l / 2;
  const int jmax = (int)(h + 40 * std::sqrt(h) + 60);
  double top = -INFINITY, sum = 0;
  for (int j = 0; j <= jmax; j++) {
    double t = -h + j * std::log(h) - boost::math::lgamma(j + 1.0) + log_ibeta_small(y, b / 2, a / 2 + j);
    if (std::isnan(t)) return NaN;
    if (t > top) { sum = sum * std::exp(top - t) + 1; top = t; } else sum += std::exp(t - top);
  }
  return top + std::log(sum);
}
// (5) Noncentral t on the side away from delta (found 19 November 2026). Boost's tail there has an
// absolute error near 1e-17 and can be negative (nct_sf(28.32, 50, -10) gave -5e-27; true 1e-34 or so):
// a tail of 1e-12 was 1.5e-5 off. Tails below 1e-3 are computed instead as the integral over S, chi with
// v df, of Q(+-(t S / sqrt(v) - delta)) (T = (Z + delta) / (S / sqrt(v)); Q the normal upper tail), on
// u = log S: a coarse scan finds where the integrand matters (within e^-60 of its top), then 5-point
// Gauss-Legendre panels narrower than its width. Far quantiles are then polished on that tail.
static double nct_tail(double t, double v, double d, bool upper) {
  const double sv = std::sqrt(v), c = (v / 2 - 1) * std::log(2.0) + boost::math::lgamma(v / 2), sg = upper ? 1 : -1;
  auto lh = [&](double u) {   // log of the integrand in u (the chi density times S)
    double s = std::exp(u), z = sg * (t * s / sv - d);
    double qz = 0.5 * std::erfc(z / std::sqrt(2.0));
    return std::log(qz) + v * u - s * s / 2 - c;
  };
  // where Q turns over, S is near sqrt(v) (|delta| + 10) / |t|; below that the integrand falls as S^v
  const double turn = t != 0 ? std::log(sv * (std::fabs(d) + 10) / std::fabs(t)) : 0;
  const double ulo = std::fmax(-740.0, std::fmin(0.0, turn) - 70 / v);
  double uhi = std::log(sv + 14);
  const int NC = 2000;
  double cs = 0, top = -INFINITY; int i0 = -1, i1 = -1;
  static double lv[NC + 1];
  // (7d, referee 3) the upper end must pass the point where the chi density alone is below e^-60 of the top:
  // a deep tail pushes the peak out (nct_cdf(1, 5, 30) peaks near S = 11.5 and was cut at 16.2, 7.4e-8 low)
  for (int pass = 0; pass < 4; pass++) {
    cs = (uhi - ulo) / NC; top = -INFINITY;
    for (int i = 0; i <= NC; i++) { lv[i] = lh(ulo + i * cs); if (lv[i] > top) top = lv[i]; }
    if (!(top > -INFINITY)) return std::isfinite(t) ? 0 : NaN;
    double sm = sv + 10;   // v log S - S^2 / 2 - c = top - 60, S above sqrt(v)
    for (int k = 0; k < 50; k++) sm = std::sqrt(std::fmax(v, 2 * (v * std::log(sm) - c - top + 60)));
    if (!(std::log(sm) > uhi)) break;
    uhi = std::log(sm) + 0.01;
  }
  for (int i = 0; i <= NC; i++) if (lv[i] > top - 60) { if (i0 < 0) i0 = i; i1 = i; }
  const double a = ulo + std::fmax(0, i0 - 1) * cs, b = ulo + std::fmin(NC, i1 + 1) * cs;
  const double du = std::fmin(0.05, 0.25 / std::sqrt(2 * v + (40 + std::fabs(d)) * (40 + std::fabs(d))));
  const int n = (int)std::ceil((b - a) / du);
  const double w = (b - a) / n;
  static const double X[5] = {0, 0.5384693101056831, -0.5384693101056831, 0.9061798459386640, -0.9061798459386640};
  static const double W[5] = {0.5688888888888889, 0.4786286704993665, 0.4786286704993665, 0.2369268850561891, 0.2369268850561891};
  double sum = 0;
  for (int i = 0; i < n; i++) {
    double m = a + (i + 0.5) * w;
    for (int k = 0; k < 5; k++) sum += W[k] * std::exp(lh(m + X[k] * w / 2) - top);
  }
  return std::exp(top) * sum * w / 2;
}
template <class TAIL> static double nct_polish(const TAIL& tail, double x0, double p, bool upper) {
  // secant on log(tail / p) against w = asinh(x) (straight-ish: the tails are powers of |x|)
  if (!std::isfinite(x0)) return x0;
  auto g = [&](double w) { double s = tail(std::sinh(w)); return s > 0 ? std::log(s / p) : NaN; };
  double wa = std::asinh(x0), ga = g(wa), h = (ga > 0) == upper ? 0.05 : -0.05;
  if (!std::isfinite(ga)) return x0;
  if (ga == 0) return x0;
  double wb = wa + h;
  for (int i = 0; i < 100; i++) {
    double gb = g(wb);
    if (gb == 0) return std::sinh(wb);
    if (!std::isfinite(gb) || gb == ga) return x0;
    double step = -gb * (wb - wa) / (gb - ga);
    wa = wb; ga = gb; wb += step;
    if (std::fabs(step) < 1e-14 * std::fmax(1.0, std::fabs(wb))) return std::sinh(wb);
  }
  return x0;
}

// (6) Far quantiles of the central families (R checks 2, 19 November 2026): Boost's quantile searches
// stop early far out (t_quantile(1e-300, 3.5) gave -Infinity, true -6.1e85; beta_quantile(1e-300, 2, 5)
// gave 4.1e-51, true 2.6e-151; f_quantile(1e-100, 5, 30) was 19 times too large), and an answer below
// the smallest subnormal came back as about 2.2e-308. For p (or q) below 1e-10 the answer is polished
// by the secant method on log(tail / p) against log x (positive support) or asinh x (t), on Boost's
// tail, which is accurate there; an answer below the smallest subnormal is 0.
template <class TAIL> static double far_polish(const TAIL& tail, double x0, double p, bool positive, bool upper) {
  // also any lower-tail start below 1e-300 (Boost clamps near the smallest normal; review round 3)
  if (!(p > 0 && (p < 1e-10 || (positive && !upper && p < 0.5 && x0 >= 0 && x0 < 1e-300)))) return x0;
  if (positive && !upper && tail(5e-324) > p) return 0.0;   // a lower tail already above p at the smallest subnormal
  auto X = [&](double w) { return positive ? std::exp(w) : std::sinh(w); };
  auto g = [&](double w) { double s = tail(X(w)); return s > 0 ? std::log(s / p) : NaN; };
  double wa = std::isfinite(x0) && (!positive || x0 > 0) ? (positive ? std::log(x0) : std::asinh(x0))
              : positive ? 0.0 : (x0 < 0 ? -20.0 : 20.0);
  double ga = g(wa);
  for (int i = 0; i < 60 && !std::isfinite(ga); i++) { wa *= 0.7; ga = g(wa); }   // back off from a tail of 0
  if (!std::isfinite(ga)) return x0;
  if (ga == 0) return X(wa);
  double wb = wa + ((ga > 0) == upper ? 0.05 : -0.05);   // toward the root: a lower tail grows with x
  for (int i = 0; i < 200; i++) {
    double gb = g(wb);
    if (gb == 0) return X(wb);
    if (!std::isfinite(gb)) { wb = (wa + wb) / 2; continue; }   // stepped past the end of the tail: halve
    if (X(wb) == X(wa)) return X(wb);   // the same double (a subnormal answer is coarse)
    if (gb == ga) return x0;
    double step = -gb * (wb - wa) / (gb - ga);
    step = std::fmax(-50.0, std::fmin(50.0, step));
    wa = wb; ga = gb; wb += step;
    if (std::fabs(step) < 1e-15 * std::fmax(1.0, std::fabs(wb))) return X(wb);
  }
  // no convergence: an answer Boost clamped to the smallest normal doubles with a tail still above p is 0
  return positive && !upper && x0 > 0 && x0 <= 4.5e-308 && tail(x0) > p ? 0.0 : x0;
}

// (3) Overflow at the top of the double range (found 19 November 2026). Boost forms df1 x + df2 (F) and
// x df1 / df2 (noncentral F) before it divides, so once that overflows the upper tail is 0 or NaN
// although it is still a normal double (f_sf(1e308, 2, 2) is 1e-308, Boost gave 0; this is also why
// f_isf(1e-308, 2, 2) gave NaN). There the beta variable is formed from r = (df2 / df1) / x instead:
// 1 - c = r / (1 + r), c = 1 / (1 + r), the same as Boost's but without the overflow. Below that point
// nothing changes.
// (4) Infinite argument. Boost refuses x = Infinity (NaN). For the families on a half line the limits
// are cdf 1, sf 0 (as norm and t already gave, and as R gives); for the noncentral t, also -Infinity:
// cdf 0, sf 1. Bad parameters still give NaN (the limit is returned only if the cdf at 1 is a number).
template <class D> static bool inf_tail(const D& d, double x, bool upper, bool both_ends, double* r) {
  if (!(std::isinf(x) && (x > 0 || both_ends))) return false;
  *r = std::isnan(cdf(d, 1.0)) ? NaN : (x > 0) == upper ? 0.0 : 1.0;
  return true;
}
static double tiny_tail(double r, double l) {   // Boost's tail r, or exp(l) (l = log tail by the series) below 1e-280 where they disagree
  if (!(r < 1e-280) || std::isnan(l) || (r > 0 && std::fabs(std::log(r) - l) < 1e-9)) return r;
  return std::exp(l);
}
// Lower tails at tiny x (review round 2): Boost's F, chi-squared and gamma cdf underflow to 0 while the
// true value is still a double (f_cdf(1e-300, 0.05, 10) is about 1e-8), so a far quantile went wrong.
static double small_cdf(double r, double l) { return r < 1e-280 ? tiny_tail(r, l) : r; }
// x or the scaled x (x df1 / df2, or x / scale) subnormal: the series alone (exact there but for the
// rounding of its logarithms); Boost's value at a subnormal x can be far off without being small (review round 3)
#define SMALLX(xs, l, D) (x > 0 && (x < 2.2250738585072014e-308 || (xs) < 2.2250738585072014e-308) && !std::isnan(cdf(D, 1.0)) && !std::isnan(l))
static double f_logcdf(double x, double a, double b) {
  if (!(x > 0 && a > 0 && b > 0)) return NaN;
  const double c = a * x / (a * x + b);
  if (c > 1e-290) return log_ibeta_small(c, a / 2, b / 2);
  // a x can underflow: there I_c = c^(a/2) / ((a/2) B(a/2, b/2)) to 1e-290 relative, log c = log a + log x - log b
  return a / 2 * (std::log(a) + std::log(x) - std::log(b)) - std::log(a / 2) -
         lbeta(a / 2, b / 2);
}
static bool f_big(double x, double a, double b) { return x > 0 && !std::isfinite(a * x + b); }
static double f_tail(double x, double a, double b, bool upper) {   // F tails at the top of the range
  const double r = (b / a) / x, cp = r / (1 + r);
  return upper ? ibeta(b / 2, a / 2, cp) : ibetac(b / 2, a / 2, cp);
}
static double ncf_tail(double x, double a, double b, double l, bool upper) {
  const double r = (b / a) / x, c = 1 / (1 + r), cp = r / (1 + r);
  return detail::non_central_beta_cdf(c, cp, a / 2, b / 2, l, upper, policies::policy<>());
}

// (7) R checks 2 tally faults (19 November 2026, branch claude/tally-engine-dist-edges-3).
// (7a) Gamma tails with a large shape lose digits in the prefix z^a e^-z / Gamma(a): Boost forms
// a log(z / agh) and agh - z in double, each near 1e3 for chi2_sf(8000, 5000), and their difference
// carries 1.5e-13 (the tail is 9.6e-144). Here the exponent a (lambda - 1 - log lambda), lambda = z / a,
// is formed in double-double (log by its atanh series), Gamma(a) by Stirling with its correction series
// (a >= 20), then the continued fraction (upper, z > a + 1) or series (lower, z < a) in double.
struct dd { double hi, lo; };
static dd dd_fast(double a, double b) { double s = a + b; return {s, b - (s - a)}; }
static dd dd_sum(double a, double b) { double s = a + b, v = s - a; return {s, (a - (s - v)) + (b - v)}; }
static dd dd_prod(double a, double b) {   // exact product by Veltkamp splitting (no fma in wasm)
  const double C = 134217729.0, p = a * b, ca = C * a, cb = C * b;
  const double ah = ca - (ca - a), al = a - ah, bh = cb - (cb - b), bl = b - bh;
  return {p, ((ah * bh - p) + ah * bl + al * bh) + al * bl};
}
static dd dd_add(dd x, dd y) { dd s = dd_sum(x.hi, y.hi); s.lo += x.lo + y.lo; return dd_fast(s.hi, s.lo); }
static dd dd_mul(dd x, dd y) { dd p = dd_prod(x.hi, y.hi); p.lo += x.hi * y.lo + x.lo * y.hi; return dd_fast(p.hi, p.lo); }
static dd dd_div(dd x, dd y) {
  double q1 = x.hi / y.hi; dd r = dd_add(x, dd_mul(y, {-q1, 0}));
  double q2 = r.hi / y.hi; r = dd_add(r, dd_mul(y, {-q2, 0}));
  return dd_add(dd_fast(q1, q2), {r.hi / y.hi, 0});
}
static dd dd_log(dd x) {   // x.hi > 0, finite: k ln 2 + 2 atanh((m - 1) / (m + 1)), m in [0.707, 1.414)
  int k; double m = std::frexp(x.hi, &k);
  if (m < 0.70710678118654752) { m *= 2; k--; }
  const dd mm = {m, std::ldexp(x.lo, -k)};
  const dd u = dd_div(dd_add(mm, {-1, 0}), dd_add(mm, {1, 0})), u2 = dd_mul(u, u);
  dd sum = u, term = u;
  for (int n = 3; n < 99; n += 2) {
    term = dd_mul(term, u2);
    dd t = dd_div(term, {(double)n, 0});
    sum = dd_add(sum, t);
    if (std::fabs(t.hi) < 1e-34 * std::fabs(sum.hi) || t.hi == 0) break;
  }
  const dd LN2 = {0.6931471805599453094, 2.319046813846299558e-17};
  return dd_add(dd_mul(sum, {2, 0}), dd_mul(LN2, {(double)k, 0}));
}
// log(z^a e^-z / Gamma(a)) as a double-double; z > 0 finite, a > 0. a >= 20: Stirling, error near 1e-17
// absolute; a < 20: a log z - z in double-double, minus Boost's lgamma (|lgamma| < 40, so about 1e-15).
static dd log_gprefix(double a, double z, double alo = 0) {   // shape a + alo (alo: the rounding of k / 2 + j)
  if (a >= 20) {
    const dd L = dd_log(dd_div({z, 0}, {a, alo}));
    const dd D = dd_add(dd_add(dd_sum(z, -a), {-alo, 0}), dd_mul(L, {-a, -alo}));     // a (lambda - 1 - log lambda)
    const double i = 1 / a, i2 = i * i;
    const double mu = i * (1.0 / 12 - i2 * (1.0 / 360 - i2 * (1.0 / 1260 - i2 * (1.0 / 1680 - i2 / 1188))));
    return dd_add({-D.hi, -D.lo}, {0.5 * std::log(a / (2 * PI)) - mu, 0});
  }
  const dd L = dd_log({z, 0});
  return dd_add(dd_add(dd_mul(L, {a, alo}), {-z, 0}), {-boost::math::lgamma(a) - alo * boost::math::digamma(a), 0});
}
// log of the smaller gamma tail: upper Q(a, z) for z > a + 1 (continued fraction, modified Lentz),
// lower P(a, z) for z < a (series z^k / (a + 1)_k). NaN otherwise or without convergence.
static dd log_gtail(double a, double z, bool upper, double alo = 0) {
  if (!(a > 0 && z > 0 && std::isfinite(z))) return {NaN, 0};
  double f;
  if (upper) {
    if (!(z > a + 1)) return {NaN, 0};
    double b = z + 1 - a, c = 1e300, d = 1 / b, h = d; int i = 1;
    for (; i < 20000; i++) {
      const double an = -i * (i - a); b += 2;
      d = an * d + b; if (d == 0) d = 1e-300; d = 1 / d;
      c = b + an / c; if (c == 0) c = 1e-300;
      const double del = d * c; h *= del;
      if (std::fabs(del - 1) < 1e-17) break;
    }
    if (i == 20000) return {NaN, 0};
    f = std::log(h);
  } else {
    if (!(z < a)) return {NaN, 0};
    double term = 1, sum = 1; int k = 1;
    for (; k < 20000 && term > 1e-17 * sum; k++) { term *= z / (a + k); sum += term; }
    if (k == 20000) return {NaN, 0};
    f = std::log(sum / a);
  }
  return dd_add(log_gprefix(a, z, alo), {f, 0});
}
static double ex(dd l) { return std::exp(l.hi) * (1 + l.lo); }
// chi-squared tails with df / 2 >= 20 on the small side; -1 when this path does not apply
static double chi2_big(double x, double df, bool upper) {
  const double a = df / 2, z = x / 2;
  if (!(a >= 20 && x > 0 && std::isfinite(x)) || !(upper ? z > a + 1 : z < a)) return -1;
  const dd l = log_gtail(a, z, upper);
  return std::isnan(l.hi) ? -1 : ex(l);
}
// (7b) Noncentral chi-squared far tails. Boost's upper tail is 0 or wrong below about 1e-280
// (ncchi2_isf(1e-300, 4, 10) was 1562.6, true 1625.07) and its lower tail at large lambda underflows long
// before the true value does (ncchi2_cdf(30, 2, 1000) gave 0, true 2.3e-151). Below 1e-3 (either tail; and
// where Boost gives NaN) the tail is the Poisson(lambda / 2) mixture of central chi-squared tails,
// sum_j Pois(j; h) Q(k / 2 + j, x / 2) (P for the lower tail), each term on the log scale; Boost's
// central tail and Poisson weight are used as they are where they are well inside the double range.
// Each term is kept as m 2^e (exact for Boost's values; from the double-double logarithm otherwise), so
// a sum near 1e-224 keeps its digits (a plain log scale would lose |log| x 1e-16 = 6e-14).
struct sx { double m; int e; };   // m 2^e
static sx sx_of(double v) { sx r; r.m = std::frexp(v, &r.e); return r; }
static sx sx_log(dd l) {   // exp(l)
  const dd LN2 = {0.6931471805599453094, 2.319046813846299558e-17};
  const int e = (int)std::floor(l.hi / LN2.hi);
  const dd r = dd_add(l, dd_mul(LN2, {(double)-e, 0}));
  return {std::exp(r.hi) * (1 + r.lo), e};
}
static sx gtail_any(double s0, int j, double x, bool upper) {   // P or Q (s0 + j, x / 2), any side
  const dd sd = dd_sum(s0, j); const double s = sd.hi, z = x / 2;
  if (!upper && x < 1e-300 && x > 0) {   // P(s, z) = z^s / Gamma(s + 1) (1 + O(z)); z from log x - log 2 (x / 2 can round to 0)
    const dd LN2 = {0.6931471805599453094, 2.319046813846299558e-17};
    return sx_log(dd_add(dd_mul(dd_add(dd_log({x, 0}), {-LN2.hi, -LN2.lo}), {s, 0}), {-boost::math::lgamma(s + 1), 0}));
  }
  const double v = upper ? boost::math::gamma_q(s, z) : boost::math::gamma_p(s, z);
  if (v > 1e-280 && !(s >= 20 && (upper ? z > s + 1 : z < s))) return sx_of(v);
  const dd l = log_gtail(s, z, upper, sd.lo);
  return std::isnan(l.hi) ? (v > 0 ? sx_of(v) : sx{NaN, 0}) : sx_log(l);
}
static sx pois_w(double j, double h) {   // h^j e^-h / j!
  const double v = pdf(poisson_distribution<double>(h), j);
  if (v > 1e-280) return sx_of(v);
  return sx_log(dd_add(log_gprefix(j + 1, h), {-std::log(h), 0}));
}
// sum over j of pois_w(j, h) times term(j); terms are unimodal in j: go up from 0 until past the mode
// (and past h) and below 2^-62 of the sum. NaN if a term is NaN or the sum does not end.
template <class TERM> static double pois_mix(double h, const TERM& term) {
  double sm = 0; int se = INT_MIN / 2; double prev = -INFINITY;
  for (int j = 0; j < 200000; j++) {
    const sx w = pois_w(j, h), t = term(j);
    if (std::isnan(w.m) || std::isnan(t.m)) return NaN;
    const double m = w.m * t.m; const int e = w.e + t.e;
    if (m == 0) { if (j > h && (sm > 0 || j > h + 40 * std::sqrt(h) + 100)) return sm > 0 ? std::ldexp(sm, se) : 0.0; continue; }
    if (sm == 0 || e > se) { sm = std::ldexp(sm, se - e) + m; se = e; } else sm += std::ldexp(m, e - se);
    const double lg = e + std::log2(m);   // log2 of the term
    if (j > h && lg < prev && lg < se + std::log2(sm) - 62) return std::ldexp(sm, se);
    prev = lg;
  }
  return NaN;
}
static const double UP_SW = 1e-3, LO_SW = 1e-3;   // Boost is off by 1e-12 below 1e-3 at lambda 1e4, and by up to 1e-2 near 1e-200 at lambda 100 (review of round 3)
static double ncchi2_fix(double r, double x, double k, double l, bool upper) {   // Boost's tail r, or the mixture
  if (!(r < (upper ? UP_SW : LO_SW) || std::isnan(r)) || !(x > 0 && std::isfinite(x) && l > 0)) return r;   // Boost's NaN at tiny x too
  const double v = pois_mix(l / 2, [=](int j) { return gtail_any(k / 2, j, x, upper); });
  return std::isnan(v) ? r : v;
}
// (7c) Noncentral F lower tail at tiny x: Boost's beta variable underflows, the cdf comes back as 0 and a
// far lower quantile as 4.6e-310 (ncf_quantile(1e-300, 1, 5, 200), true 0: the cdf at the smallest
// subnormal is near 1e-209). Below 1e-280 it is the mixture sum_j Pois(j; h) I_c(df1 / 2 + j, df2 / 2),
// c = df1 x / (df1 x + df2) small, each I_c by the series of (2b) on the log scale (c from logs if it underflows).
static double log_ibeta_lo(double x, double a, double b, double p, double q) {   // log I_c(p, q), c = a x / (a x + b)
  const double c = a * x / (a * x + b);
  if (c > 1e-290) return log_ibeta_small(c, p, q);
  return p * (std::log(a) + std::log(x) - std::log(b)) - std::log(p) -
         lbeta(p, q);
}
static double ncf_cdf_tiny(double r, double x, double a, double b, double l) {   // Boost's lower tail r, or the mixture below 1e-280
  if (!(r < 1e-280 || std::isnan(r)) || !(x > 0 && l > 0)) return r;   // Boost's NaN at tiny x too (df 1 and 1)
  const double v = pois_mix(l / 2, [=](int j) { double t = log_ibeta_lo(x, a, b, a / 2 + j, b / 2); return std::isnan(t) ? sx{NaN, 0} : sx_log({t, 0}); });
  return std::isnan(v) ? r : v;
}

// FAMn(name, distribution, guard): the four functions of a continuous family with n parameters.
#define FAM0(N, D) \
  EXPORT(double, N##_cdf)(double x) { return cdf(D, x); } \
  EXPORT(double, N##_sf)(double x) { return cdf(complement(D, x)); } \
  EXPORT(double, N##_quantile)(double p) { return quantile(D, p); } \
  EXPORT(double, N##_isf)(double q) { return quantile(complement(D, q)); }
#define FAM1(N, D, G) \
  EXPORT(double, N##_cdf)(double x, double a) { if (!(G)) return NaN; double r; return inf_tail(D, x, false, false, &r) ? r : cdf(D, x); } \
  EXPORT(double, N##_sf)(double x, double a) { if (!(G)) return NaN; double r; return inf_tail(D, x, true, false, &r) ? r : cdf(complement(D, x)); } \
  EXPORT(double, N##_quantile)(double p, double a) { if (!(G)) return NaN; return quantile(D, p); } \
  EXPORT(double, N##_isf)(double q, double a) { if (!(G)) return NaN; return quantile(complement(D, q)); }
#define FAM2(N, D, G) \
  EXPORT(double, N##_cdf)(double x, double a, double b) { if (!(G)) return NaN; double r; return inf_tail(D, x, false, false, &r) ? r : cdf(D, x); } \
  EXPORT(double, N##_sf)(double x, double a, double b) { if (!(G)) return NaN; double r; return inf_tail(D, x, true, false, &r) ? r : cdf(complement(D, x)); } \
  EXPORT(double, N##_quantile)(double p, double a, double b) { if (!(G)) return NaN; return quantile(D, p); } \
  EXPORT(double, N##_isf)(double q, double a, double b) { if (!(G)) return NaN; return quantile(complement(D, q)); }
// FAM1Q, FAM2Q: as FAM1, FAM2 with the far-quantile polish (chi-squared and gamma); FAM1Q (chi-squared
// only) also takes the large-df tails of (7a)
#define FAM1Q(N, D, G) \
  EXPORT(double, N##_cdf)(double x, double a) { if (!(G)) return NaN; double r; return inf_tail(D, x, false, false, &r) ? r : (r = chi2_big(x, a, false)) >= 0 ? r : SMALLX(x / 2, LP1, D) ? std::exp(LP1) : small_cdf(cdf(D, x), LP1); } \
  EXPORT(double, N##_sf)(double x, double a) { if (!(G)) return NaN; double r; return inf_tail(D, x, true, false, &r) ? r : (r = chi2_big(x, a, true)) >= 0 ? r : cdf(complement(D, x)); } \
  EXPORT(double, N##_quantile)(double p, double a) { if (!(G)) return NaN; return far_polish([=](double x) { return N##_cdf(x, a); }, quantile(D, p), p, true, false); } \
  EXPORT(double, N##_isf)(double q, double a) { if (!(G)) return NaN; return far_polish([=](double x) { return N##_sf(x, a); }, quantile(complement(D, q)), q, true, true); }
#define FAM2Q(N, D, G) \
  EXPORT(double, N##_cdf)(double x, double a, double b) { if (!(G)) return NaN; double r; return inf_tail(D, x, false, false, &r) ? r : SMALLX(x / b, LP2, D) ? std::exp(LP2) : small_cdf(cdf(D, x), LP2); } \
  EXPORT(double, N##_sf)(double x, double a, double b) { if (!(G)) return NaN; double r; return inf_tail(D, x, true, false, &r) ? r : cdf(complement(D, x)); } \
  EXPORT(double, N##_quantile)(double p, double a, double b) { if (!(G)) return NaN; return far_polish([=](double x) { return N##_cdf(x, a, b); }, quantile(D, p), p, true, false); } \
  EXPORT(double, N##_isf)(double q, double a, double b) { if (!(G)) return NaN; return far_polish([=](double x) { return N##_sf(x, a, b); }, quantile(complement(D, q)), q, true, true); }
#define FAM3(N, D, G) \
  EXPORT(double, N##_cdf)(double x, double a, double b, double c) { if (!(G)) return NaN; return cdf(D, x); } \
  EXPORT(double, N##_sf)(double x, double a, double b, double c) { if (!(G)) return NaN; return cdf(complement(D, x)); } \
  EXPORT(double, N##_quantile)(double p, double a, double b, double c) { if (!(G)) return NaN; return quantile(D, p); } \
  EXPORT(double, N##_isf)(double q, double a, double b, double c) { if (!(G)) return NaN; return quantile(complement(D, q)); }

// Discrete families: k is floored (as R does); below the support cdf = 0 and sf = 1, at or
// above its top (HI; the number of trials for the binomial) cdf = 1 and sf = 0.
#define DISC_CDF(D, k, HI) (std::isnan(k) ? NaN : (k) < 0 ? 0.0 : (k) >= (HI) ? 1.0 : cdf(D, std::floor(k)))
#define DISC_SF(D, k, HI) (std::isnan(k) ? NaN : (k) < 0 ? 1.0 : (k) >= (HI) ? 0.0 : cdf(complement(D, std::floor(k))))
// OK is the parameter test; Boost's own discrete quantiles do not all return on bad parameters
// (the Poisson one never returns for a negative, infinite or NaN mean), so every function tests first.
#define PROB(p) ((p) >= 0 && (p) <= 1)
#define DFAM1(N, D, HI, OK) \
  EXPORT(double, N##_cdf)(double k, double a) { return (OK) ? DISC_CDF(D, k, HI) : NaN; } \
  EXPORT(double, N##_sf)(double k, double a) { return (OK) ? DISC_SF(D, k, HI) : NaN; } \
  EXPORT(double, N##_quantile)(double p, double a) { return (OK) && PROB(p) ? quantile(D, p) : NaN; } \
  EXPORT(double, N##_isf)(double q, double a) { return (OK) && PROB(q) ? quantile(complement(D, q)) : NaN; }
#define DFAM2(N, D, HI, OK) \
  EXPORT(double, N##_cdf)(double k, double a, double b) { return (OK) ? DISC_CDF(D, k, HI) : NaN; } \
  EXPORT(double, N##_sf)(double k, double a, double b) { return (OK) ? DISC_SF(D, k, HI) : NaN; } \
  EXPORT(double, N##_quantile)(double p, double a, double b) { return (OK) && PROB(p) ? quantile(D, p) : NaN; } \
  EXPORT(double, N##_isf)(double q, double a, double b) { return (OK) && PROB(q) ? quantile(complement(D, q)) : NaN; }

// Hypergeometric: k marked items in a sample of n drawn without replacement from N items of
// which r are marked. All three must be whole numbers with r <= N, n <= N, N <= 1,000,000 (the
// quantile searches step by step: 15 ms at a million; Boost gives NaN near 2^31).
static bool hyper_ok(double r, double n, double N) {
  return r >= 0 && n >= 0 && N >= 0 && r <= N && n <= N && N <= 1e6 &&
         r == std::floor(r) && n == std::floor(n) && N == std::floor(N);
}
#define HYP hypergeometric_distribution<double>((std::uint64_t)r, (std::uint64_t)n, (std::uint64_t)N)

extern "C" {
FAM0(norm, normal_distribution<double>())
#define LP1 log_gammap_small(x, 2.0, a / 2)   // chi-squared: P(df / 2, x / 2)
#define LP2 log_gammap_small(x, b, a)   // gamma: P(shape, x / scale)
FAM1Q(chi2, chi_squared_distribution<double>(a), true)             // a = degrees of freedom
FAM2Q(gamma, gamma_distribution<double>(a, b), true)               // a = shape, b = scale
// t, F and beta by hand: the closed forms and the polish above. a, b as in the comments.
#define TD students_t_distribution<double>(a)
EXPORT(double, t_cdf)(double x, double a) { double r; return t_exact(x, a, false, &r) ? r : cdf(TD, x); }        // a = degrees of freedom
EXPORT(double, t_sf)(double x, double a) { double r; return t_exact(x, a, true, &r) ? r : cdf(complement(TD, x)); }
EXPORT(double, t_quantile)(double p, double a) { return far_polish([=](double x) { return t_cdf(x, a); }, quantile(TD, p), p, false, false); }
EXPORT(double, t_isf)(double q, double a) { return far_polish([=](double x) { return t_sf(x, a); }, quantile(complement(TD, q)), q, false, true); }
#define FD fisher_f_distribution<double>(a, b)
EXPORT(double, f_cdf)(double x, double a, double b) { double r; return f_exact(x, a, b, false, &r) || inf_tail(FD, x, false, false, &r) ? r : f_big(x, a, b) && !std::isnan(cdf(FD, 1.0)) ? f_tail(x, a, b, false) : SMALLX(a * (x / b), f_logcdf(x, a, b), FD) ? std::exp(f_logcdf(x, a, b)) : small_cdf(cdf(FD, x), f_logcdf(x, a, b)); }   // a, b = degrees of freedom
EXPORT(double, f_sf)(double x, double a, double b) { double r; if (f_exact(x, a, b, true, &r) || inf_tail(FD, x, true, false, &r)) return r;
  r = f_big(x, a, b) && !std::isnan(cdf(FD, 1.0)) ? f_tail(x, a, b, true) : cdf(complement(FD, x)); return r < 1e-280 && x > 0 ? tiny_tail(r, f_logsf(x, a, b)) : r; }
EXPORT(double, f_quantile)(double p, double a, double b) { double x0 = quantile(FD, p);
  if (p < 1e-10 || (p < 0.5 && x0 >= 0 && x0 < 1e-300)) return far_polish([=](double x) { return f_cdf(x, a, b); }, x0, p, true, false); return f_polish([=](double x) { return f_sf(x, a, b); }, [=](double x) { return f_logsf(x, a, b); }, quantile(FD, p), 1 - p, a / b); }
EXPORT(double, f_isf)(double q, double a, double b) { return f_polish([=](double x) { return f_sf(x, a, b); }, [=](double x) { return f_logsf(x, a, b); }, quantile(complement(FD, q)), q, a / b); }
#define BD beta_distribution<double>(a, b)
EXPORT(double, beta_cdf)(double x, double a, double b) { double r; return beta_exact(x, a, b, false, &r) ? r : cdf(BD, x); }   // a, b = shape
EXPORT(double, beta_sf)(double x, double a, double b) { double r; return beta_exact(x, a, b, true, &r) ? r : cdf(complement(BD, x)); }
// Boost returns the smallest normal double (2.2e-308) for an answer below the smallest subnormal; that is 0.
EXPORT(double, beta_quantile)(double p, double a, double b) {
  double r = far_polish([=](double x) { return beta_cdf(x, a, b); }, quantile(BD, p), p, true, false);
  return r > 0 && r <= 2.2250738585072014e-308 && cdf(BD, 5e-324) > p ? 0.0 : r;   // Boost's clamp to the smallest normal, at any p
}
// isf(q; a, b) = 1 - quantile(q; b, a) far out (Boost gave NaN for beta_isf(1e-300, 2, 5); the answer rounds to 1)
// (1 - y keeps its digits only when the answer is above 1/2; otherwise polish on the upper tail itself)
EXPORT(double, beta_isf)(double q, double a, double b) {
  if (!(q > 0 && q < 1e-10)) {   // Boost's clamp to the smallest normal: the answer is 0 if the upper tail at 5e-324 is already below q
    double r = quantile(complement(BD, q));
    return r > 0 && r <= 2.2250738585072014e-308 && beta_sf(5e-324, a, b) < q ? 0.0 : r;
  }
  double y = beta_quantile(q, b, a);
  return y < 0.5 ? 1 - y : far_polish([=](double x) { return beta_sf(x, a, b); }, quantile(complement(BD, q)), q, true, true);
}
// Noncentral families. Noncentrality exactly 0 is the central family, so it is handed to the central
// functions above: Boost's noncentral F upper tail at lambda = 0 returned minus the cdf (its
// non_central_beta_cdf negates the l == 0 branch when inverted), and this also keeps all twelve
// zero-noncentrality functions bit-identical to the central ones.
#define NCTD non_central_t_distribution<double>(a, b)
double nct_isf(double q, double a, double b);   // each quantile hands p > 1/2 to the other tail (1 - p is exact)
double ncf_isf(double q, double a, double b, double c);
EXPORT(double, nct_cdf)(double x, double a, double b) { if (nct_dom(a, b)) return NaN; double r; if (b == 0) return t_cdf(x, a); if (std::isnan(x)) return NaN; if (inf_tail(NCTD, x, false, true, &r)) return r; r = cdf(NCTD, x); return r > 1e-3 ? r : nct_tail(x, a, b, false); }   // df, delta
EXPORT(double, nct_sf)(double x, double a, double b) { if (nct_dom(a, b)) return NaN; double r; if (b == 0) return t_sf(x, a); if (std::isnan(x)) return NaN; if (inf_tail(NCTD, x, true, true, &r)) return r; r = cdf(complement(NCTD, x)); return r > 1e-3 ? r : nct_tail(x, a, b, true); }
EXPORT(double, nct_quantile)(double p, double a, double b) { if (nct_dom(a, b)) return NaN; if (b == 0) return t_quantile(p, a); if (p > 0.5) return nct_isf(1 - p, a, b);
  double x = quantile(NCTD, p); return p < 1e-3 ? nct_polish([=](double t) { return nct_cdf(t, a, b); }, x, p, false) : x; }
EXPORT(double, nct_isf)(double q, double a, double b) { if (nct_dom(a, b)) return NaN; if (b == 0) return t_isf(q, a); if (q > 0.5) return nct_quantile(1 - q, a, b);
  double x = quantile(complement(NCTD, q)); return q < 1e-3 ? nct_polish([=](double t) { return nct_sf(t, a, b); }, x, q, true) : x; }
#define NCXD non_central_chi_squared_distribution<double>(a, b)
EXPORT(double, ncchi2_cdf)(double x, double a, double b) { if (ncchi2_dom(a, b)) return NaN; double r; return b == 0 ? chi2_cdf(x, a) : inf_tail(NCXD, x, false, false, &r) ? r : ncchi2_fix(cdf(NCXD, x), x, a, b, false); }   // df, lambda
EXPORT(double, ncchi2_sf)(double x, double a, double b) { if (ncchi2_dom(a, b)) return NaN; double r; return b == 0 ? chi2_sf(x, a) : inf_tail(NCXD, x, true, false, &r) ? r : ncchi2_fix(cdf(complement(NCXD, x)), x, a, b, true); }
EXPORT(double, ncchi2_quantile)(double p, double a, double b) { if (ncchi2_dom(a, b)) return NaN; return b == 0 ? chi2_quantile(p, a) : p > 0.5 ? quantile(complement(NCXD, 1 - p)) : far_polish([=](double x) { return ncchi2_cdf(x, a, b); }, quantile(NCXD, p), p, true, false); }
EXPORT(double, ncchi2_isf)(double q, double a, double b) { if (ncchi2_dom(a, b)) return NaN; return b == 0 ? chi2_isf(q, a) : q > 0.5 ? quantile(NCXD, 1 - q) : far_polish([=](double x) { return ncchi2_sf(x, a, b); }, quantile(complement(NCXD, q)), q, true, true); }
#define NCFD non_central_f_distribution<double>(a, b, c)
EXPORT(double, ncf_cdf)(double x, double a, double b, double c) { if (ncf_dom(a, b, c)) return NaN; double r; return c == 0 ? f_cdf(x, a, b) : inf_tail(NCFD, x, false, false, &r) ? r : f_big(x, a, b) ? ncf_tail(x, a, b, c, false) : ncf_cdf_tiny(cdf(NCFD, x), x, a, b, c); }   // df1, df2, lambda
EXPORT(double, ncf_sf)(double x, double a, double b, double c) { if (ncf_dom(a, b, c)) return NaN; double r; return c == 0 ? f_sf(x, a, b) : inf_tail(NCFD, x, true, false, &r) ? r : (r = f_big(x, a, b) ? ncf_tail(x, a, b, c, true) : cdf(complement(NCFD, x))) < 1e-280 && x > 0 ? tiny_tail(r, ncf_logsf(x, a, b, c)) : r; }
EXPORT(double, ncf_quantile)(double p, double a, double b, double c) { if (ncf_dom(a, b, c)) return NaN; return c == 0 ? f_quantile(p, a, b) : p > 0.5 ? ncf_isf(1 - p, a, b, c) :
  far_polish([=](double x) { return ncf_cdf(x, a, b, c); }, quantile(NCFD, p), p, true, false); }
// far lower quantiles as for F (7c). Boost's own search is the start: 0.8 s at ncf_quantile(1e-150, 1, 1, 1),
// where its cdf is NaN (a start from the central F quantile failed at large lambda)
EXPORT(double, ncf_isf)(double q, double a, double b, double c) { if (ncf_dom(a, b, c)) return NaN; return c == 0 ? f_isf(q, a, b) : q > 0.5 ? ncf_quantile(1 - q, a, b, c) : f_polish([=](double x) { return ncf_sf(x, a, b, c); }, [=](double x) { return ncf_logsf(x, a, b, c); }, quantile(complement(NCFD, q)), q, a / b); }
// Binomial: a = trials (a whole number, at most 2^31 - 1), b = success probability.
DFAM2(binom, binomial_distribution<double>(a, b), a, a >= 0 && a <= 2147483647.0 && a == std::floor(a) && b >= 0 && b <= 1)
// Poisson: a = mean, above 0 and at most 1e9 (0 is refused; at 1e300 Boost's upper quantile does not return).
DFAM1(pois, poisson_distribution<double>(a), INFINITY, a > 0 && a <= 1e9)
// Negative binomial: k failures before the a-th success (a > 0, need not be whole, at most 1e5), success
// probability b in [1e-3, 1]. Boost's quantile search steps one k at a time in the far tail: it took 21 s at
// a = 1e6, b = 1e-6, and does not return once the answer passes 2^53 (b = 1e-300; a = 1e9 with b = 1e-12).
DFAM2(nbinom, negative_binomial_distribution<double>(a, b), INFINITY, a > 0 && a <= 1e5 && b >= 1e-3 && b <= 1)

EXPORT(int, nct_check)(double df, double delta) { return nct_dom(df, delta); }
EXPORT(int, ncchi2_check)(double df, double lambda) { return ncchi2_dom(df, lambda); }
EXPORT(int, ncf_check)(double d1, double d2, double lambda) { return ncf_dom(d1, d2, lambda); }

EXPORT(double, hyper_cdf)(double k, double r, double n, double N) {
  if (!hyper_ok(r, n, N) || std::isnan(k)) return NaN;
  double lo = std::fmax(0.0, n + r - N), hi = std::fmin(r, n);
  k = std::floor(k);
  return k < lo ? 0.0 : k >= hi ? 1.0 : cdf(HYP, k);
}
EXPORT(double, hyper_sf)(double k, double r, double n, double N) {
  if (!hyper_ok(r, n, N) || std::isnan(k)) return NaN;
  double lo = std::fmax(0.0, n + r - N), hi = std::fmin(r, n);
  k = std::floor(k);
  return k < lo ? 1.0 : k >= hi ? 0.0 : cdf(complement(HYP, k));
}
EXPORT(double, hyper_quantile)(double p, double r, double n, double N) {
  if (!hyper_ok(r, n, N) || !PROB(p)) return NaN;
  if (p == 0) return std::fmax(0.0, n + r - N);   // the ends of the support, whatever underflows
  if (p == 1) return std::fmin(r, n);
  return quantile(HYP, p);
}
EXPORT(double, hyper_isf)(double q, double r, double n, double N) {
  if (!hyper_ok(r, n, N) || !PROB(q)) return NaN;
  if (q == 1) return std::fmax(0.0, n + r - N);
  if (q == 0) return std::fmin(r, n);
  return quantile(complement(HYP, q));
}
}
