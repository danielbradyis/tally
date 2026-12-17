# Tally validation environment

`make_refs.py` computes the reference values Tally's engine must reproduce and writes `../tests/refs.json`
(committed, so the tests run without this folder). SciPy and NumPy (BSD-3-Clause) are installed here only
to check Tally; they are never bundled. R (installed separately on this PC) gives the second reference for
Shapiro-Wilk, Welch's ANOVA, exact rank tests and Holm; no R code is used, only its numbers.

Set up once, from `tally/val/` in PowerShell:

    python -m venv .venv
    .venv\Scripts\python.exe -m pip install scipy numpy

Then from `tally/`: `npm run refs`, then `npm test`.

If R is not at `C:\Program Files\R\R-4.5.1`, the R cases are skipped (the script says so); edit `RSCRIPT`
at the top of `make_refs.py`.
