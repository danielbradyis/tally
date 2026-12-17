# Trial walk
One machine walk of the whole trial route (`docs/TRIAL-GUIDE.md`) in the built page, in Chromium. No AI.

Run from `tally/`: `node build.mjs`, then `node tools/trial-walk/walk.mjs`. It prints PASS, FAIL or BLOCKED for each step and ends with exit code 1 if any step failed.

Steps: 1 design and seal; 2 stamp (a real request to Sectigo, DigiCert or FreeTSA: only the fingerprint); 3 save, reopen, check the stamp; 4 paste; 5 label; 6 choose test; 7 result (against a hand-worked Welch answer); 8 edit figure; 9 report; 10 Word file read back as a ZIP; 11 send-back file; 12 the same data with one column per group.

Options: `WALK_OFFLINE=1` sends nothing (step 2 then checks the request and the plain message, and reports BLOCKED); `WALK_NAME="Ann"` types a name on the home screen; `WALK_FROM=4` starts at Tally Stats; `WALK_OUT=<folder>` keeps the pictures and saved files; `WALK_TRACE=1` prints each screen.

A fault in Tally fails its step with a picture; the walk goes on. Faults found so far: `docs/jobs/trial-walk/FAULTS.md`. Not in `npm test`: it takes about two minutes and step 2 uses the internet.
