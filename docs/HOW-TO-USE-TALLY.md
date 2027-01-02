# How to use Tally

Tally is in **Public Beta (`v1.0.0-beta.4`)** from [Oscail Institute](https://oscail.app). You do not have to pick the statistical test: describe your experiment and your data, and Tally rules out what does not fit.

**Jump to:**
1. [Plan an experiment from the beginning](#1-plan-an-experiment-from-the-beginning)
2. [Analyse data you have already collected](#2-analyse-data-you-have-already-collected)
3. [Generate and combine publication figures](#3-generate-and-combine-publication-figures)
4. [Write your paper and Supporting Information](#4-write-your-paper-and-supporting-information)
5. [Stay offline and check for updates](#5-stay-offline-and-check-for-updates)
6. [Contribute and send beta feedback](#contribute-and-send-beta-feedback)

---

## 1. Plan an experiment from the beginning

Use this when you have not collected data yet. The plan is fixed before the data exist, so the final analysis cannot be bent to fit the result.

1. **Describe the experiment** in plain words: who or what you study, what you change, what you measure, and whether each independent unit is read more than once (such as duplicate or triplicate technical readings).
2. **Work out the sample size.** Open **Sample size**, set the smallest change that matters to you and how sure you want to be of finding it, and read off the number per group: enough for a reliable answer, and no more.
3. **Randomise and blind.** Tally makes the allocation and blinding lists and prints **blank datasheets** (including columns for planned replicate readings) to fill in wherever you collect the data.
4. **Seal the plan.** Sealing locks the design and the test it names with a SHA-256 fingerprint. Only the fingerprint is sent if you request the optional trusted timestamp, never your plan or data.
5. **Enter your data** on the datasheet or paste it in. If your plan specifies technical replicates, Tally averages valid readings within each independent unit automatically and checks your minimum valid-reading threshold so replicates never inflate sample size.
6. **Run the sealed plan.** Tally runs the test the plan named. The report states that the plan was sealed before the data and prints both the plan fingerprint and the 64-character SHA-256 dataset fingerprint.

## 2. Analyse data you have already collected

Use this when the data are already in a spreadsheet.

1. **Paste or import** a CSV or XLSX file. Tally keeps values as they are: codes such as `00123` and names such as `SEPT9` stay unchanged, dates are not rewritten, and blank cells never become zero.
2. **Run Quick analysis.** Choose **Identify my data** and say what you measured and how the rows relate.
3. **Check the structure.** Confirm which rows belong together (the same person twice, plants in one plot, pupils in one class, or multiple technical readings per sample) and what counts as one independent unit. Counting the wrong unit is the most common error, so take a minute here.
4. **Choose your comparison and control where needed.** For multi-group comparisons (such as Dunnett's test or ANCOVA), pick the control group explicitly or choose all-pairs comparisons rather than relying on row order.
5. **Read Results.** Tally marks the best fit with a **Recommended** badge, rules out tests that do not fit, explains why, and writes the result as plain sentences. **Supplementary information** holds the assumption checks, entered vs analysed counts, and full numbers.

## 3. Generate and combine publication figures

Use this when you want publication-ready single graphs or multi-panel layouts.

1. **Make figure** opens a live chart gallery from your data. Pick a chart and it updates automatically as you change the data.
2. **Edit in Figures.** Change colours, labels, group order, axes, units and annotations. Colour choices are colour-blind safe by default.
3. **Assemble multi-panel Layouts.** Combine several graphs into one numbered multi-panel figure or poster layout without redrawing.
4. **Export** as vector SVG, publication-resolution PNG, or PDF.

## 4. Write your paper and Supporting Information

Use **Write** to draft your Methods and Results beside your live analysis without retyping numbers.

1. **Insert linked results and figures.** Numbers and figures stay linked to your analysis, and Write clearly flags when data or figures change.
2. **Keep every warning visible.** Important assumption warnings (such as slope heterogeneity in ANCOVA) and disclosures are kept visible in both the main paper and Supporting Information.
3. **Export publication files.** Export clean **Write PDF**, **Supporting Information (SI) PDF** (carrying the full 64-character SHA-256 dataset fingerprint and complete tables), or **Word (`.docx`)** reports. Where applicable, an **ARRIVE 2.0** checklist is included automatically.

## 5. Stay offline and check for updates

- Tally runs completely offline on Windows, Mac, Linux and in any modern browser (`Tally-1.0.0-beta.4-Mac-and-Web.html`) with no accounts and zero telemetry.
- On the Windows desktop app, click **Tally Updates** whenever you want to check for a newer release. Update checks never run automatically in the background unless you choose to check, and every Windows installer is cryptographically signed.

---

## Verification

Tally's 572 statistical tests, models and checks are verified against R, SciPy, statsmodels and mpmath across more than 20,000 automated test cases (1,700+ test files and 100,000+ checked reference values). See [oscail.app/verified](https://oscail.app/verified) and [oscail.app/tally-tests](https://oscail.app/tally-tests). For results you will publish, confirm critical calculations independently and tell us what you find.

---

## Contribute and send beta feedback

In this order (matching the website Contribute page):

1. **Financial support.** Keeps the software free. [ko-fi.com/oscailoffice](https://ko-fi.com/oscailoffice)
2. **Test Tally.**
   - Run a real test or workflow with **Trial notes** turned on. Export or copy the `.txt` notes at the end.
   - *Optional, very helpful:* record yourself speaking while you test (what confuses you, what breaks, what you like or dislike). Upload or paste the recording into Gemini, ask it to **"Transcribe in full"**, and send us the text.
   - **Please do not send audio or video files.** They are too large and cause upload and email problems. Send the text transcription and the exported `.txt` trial notes.
   - [Tally Public Beta Hub and feedback](https://drive.google.com/drive/folders/1najJSbfggNG818cOqpl8VgxUxNhZNY6T).
3. **UI/UX and design.** Tell us where a screen confused you, a label sounded odd or a chart looked wrong.
4. **Build and share.** You do not need to code: vibe-code Field Patches or tools with your own AI account (Oscail Institute cannot supply AI tokens or API credits). Submit tested tools or Field Patches for Oscail Institute to host and credit, or collaborate with us directly.
5. **Specialist Tally Patches.** Vetted group work across 116 research fields ([oscail.app/tally-patches](https://oscail.app/tally-patches)). Meaningful contributions to published patches earn co-authorship, with ORCID and CRediT roles. See the read-only [Master Patch Registry](https://docs.google.com/spreadsheets/d/1foTpZeksnEtLp2O_ZFp81o46U-f9VnkuuDLwBp6YJ7Y) and email [tally@oscail.app](mailto:tally@oscail.app) with name, ORCID and field. No institution is needed (independent researchers register as "Independent Researcher" with city and country). We ask for a recognisable name-linked email, one valid and active ORCID iD (multiple are not permitted) and a verifiable digital identity, to protect group documents and keep credit fair. Opt-in public credits (name and ORCID) live on the public registry and in `CITATION.cff`.
6. **Ideas, translations and sharing.** Show Tally to colleagues and students, translate it, or suggest features at [github.com/danielbradyis/tally](https://github.com/danielbradyis/tally).

**Note: Because `@oscail.app` uses a `.app` domain, our replies sometimes land in spam folders. Please check your spam folder for emails from `oscail.app`.**

**Your details (privacy):** for vetted Tally Patch collaborators we collect only the minimum needed to verify them and send folder invites: name, name-linked email, one active ORCID iD, and affiliation or Independent Researcher with city and country. We never publish emails and keep no applicant database. Application emails are deleted after verification. Ask to withdraw or remove your details at any time via [tally@oscail.app](mailto:tally@oscail.app).

**What contributors get:** a part in free open-source science that removes barriers worldwide, public recognition on the Oscail contributor lists, and co-authorship on published Tally Patch papers.
