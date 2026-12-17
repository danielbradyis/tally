# 1.2, the median: exact order-statistic interval with its achieved coverage, R DescTools::MedianCI(method = "exact").
from refkit import *
SETS = {'ordinary': [4.1, 5.2, 6.3, 5.5, 4.8, 6.9, 7.4, 3.9, 5.1],
        'n20.skewed': [0.31, 0.42, 0.55, 0.61, 0.78, 1.9, 2.4, 6.5, 14.2, 0.47, 0.52, 3, 4, 5, 6, 7, 8, 9, 10, 11],
        'n6.smallest': [2.5, 9.1, 4.4, 4.4, 7.0, 1.2],                      # edge: the smallest n with a 95% interval, a tie
        'level90': [12, 15, 11, 19, 14, 22, 13, 17, 16, 25, 10, 18]}
V = rver('DescTools')
CASES = []
for tag, x in SETS.items():
    lev = 0.90 if tag == 'level90' else 0.95
    o = r('library(DescTools); m <- MedianCI(x, conf.level = lev, method = "exact"); out <- list(median = unname(m[1]), lo = unname(m[2]), hi = unname(m[3]), cover = attr(m, "conf.level"))', x=x, lev=lev)
    CASES.append(case('median.ci.' + tag, 'median with its exact order-statistic interval (binomial) and the coverage reached', {'values': x, 'level': lev}, 'R', 'R, DescTools', V,
                      'DescTools::MedianCI(x, conf.level, method = "exact")', {'median': o['median'], 'lower': o['lo'], 'upper': o['hi'], 'coverage': o['cover']},
                      'timeSummary', [[{'time': 1, 'values': x}], {'average': 'median', 'level': lev}], {'median': '0.at', 'lower': '0.lo', 'upper': '0.hi', 'coverage': '0.coverage'},
                      module='engine/plotdata/index.mjs', script='batch1_median.py'))
