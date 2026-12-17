# Check (19 November 2026): a time until an event with shared holders, one value per holder (share with the event
# by the end), then Welch's t test. time-shared.csv is the tester's made-up data (spec: 2 sides, 10 holders of 4,
# typical 10, follow-up 15, seed 3). Tester: difference -0.275, 95% interval -0.45818 to -0.09182, t -3.16083,
# df 17.4692, p 0.0055625. Run: python3 -I time-shared.py
import os, pandas as pd
from scipy import stats
d = pd.read_csv(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'time-shared.csv'))
h = d.groupby('holder').agg(side=('side', 'first'), share=('event', 'mean'))
a, b = h[h.side == 'a'].share, h[h.side == 'b'].share
t = stats.ttest_ind(b, a, equal_var=False); ci = t.confidence_interval(0.95)
print(f"difference {b.mean() - a.mean():.6f}, t {t.statistic:.6f}, df {t.df:.4f}, p {t.pvalue:.7f}, interval {ci.low:.5f} to {ci.high:.5f}")
