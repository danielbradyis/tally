# How to use Tally

Tally is in **Public Beta (`v1.0-beta`)** from Oscail Institute. You do not have to pick the statistical test: describe your experiment and your data, and Tally rules out what does not fit.

**Jump to:**
1. [Plan an experiment from the beginning](#1-plan-an-experiment-from-the-beginning)
2. [Analyse data you have already collected](#2-analyse-data-you-have-already-collected)
3. [Generate publication figures directly](#3-generate-publication-figures-directly)
4. [Contribute and send beta feedback](#contribute-and-send-beta-feedback)

---

## 1. Plan an experiment from the beginning

Use this when you have not collected data yet. The plan is fixed before the data exist, so the final analysis cannot be bent to fit the result.

1. **Describe the experiment** in plain words: who or what you study, what you change, what you measure.
2. **Work out the sample size.** Open the **Power Explorer**, set the effect you care about and the power you want, and read off the number per group.
3. **Randomise and blind.** Tally makes the allocation and blinding lists and prints **blank datasheets** for the bench or clinic.
4. **Seal the plan.** Sealing locks the design and the test it names. Only a fingerprint of the plan is used for the optional trusted timestamp, never the plan itself.
5. **Enter your data** on the datasheet or paste it in.
6. **Run the sealed plan.** Tally runs the test the plan named. The report states that the plan was sealed before the data.

## 2. Analyse data you have already collected

Use this when the data are already in a spreadsheet.

1. **Paste or import** a CSV or XLSX file. Tally keeps values as they are: gene names such as `SEPT9` and codes such as `00123` stay unchanged, dates are not rewritten, and blank cells never become zero.
2. **Run Quick analysis.** Choose **Identify my data** and say what you measured and how the rows relate.
3. **Check the structure.** Confirm pairing, shared cages or containers, and what counts as one experimental unit. Counting the wrong unit is the most common error, so take a minute here.
4. **Read Results.** Tally marks the best fit, rules out tests that do not fit, and writes the result as plain sentences. **Supplementary information** holds the assumption checks and the full numbers.
5. **Export.** Download a Word (`.docx`) report. It includes an **ARRIVE 2.0** checklist for animal research where it applies.

## 3. Generate publication figures directly

Use this when you want a figure first.

1. **Make figure** opens a live chart gallery from your data. Pick a chart and it updates as you change the data.
2. **Edit in Figures.** Change colours, labels, order and axes. Colour choices are colour-blind safe by default.
3. **Export** as SVG, PNG or PDF at publication resolution.

---

## Contribute and send beta feedback

In this order (the numbers below are the same groups as on the website Contribute page):

1. **Financial support.** Keeps the software free. [ko-fi.com/oscailoffice](https://ko-fi.com/oscailoffice)
2. **Test Tally.**
   - Run a real test or workflow with **Trial notes** turned on. Export or copy the `.txt` notes at the end.
   - *Optional, very helpful:* record yourself speaking while you test (what confuses you, what breaks, what you like or dislike). Upload or paste the recording into Gemini, ask it to **"Transcribe in full"**, and send us the text.
   - **Please do not send audio or video files.** They are too large and cause upload and email problems. Send the text transcription and the exported `.txt` trial notes.
   - [Tally Public Beta Hub and feedback](https://drive.google.com/drive/folders/1najJSbfggNG818cOqpl8VgxUxNhZNY6T).
3. **UI/UX and design.** Tell us where a screen confused you, a label sounded odd or a chart looked wrong.
4. **Build and share.** You do not need to code: vibe-code Field Patches or tools with your own AI account (Oscail Institute cannot supply AI tokens or API credits). Submit tested tools or Field Patches for Oscail Institute to host and credit, or collaborate with us directly.
5. **Specialist Tally Patches.** Vetted group work. Meaningful contributions to published patches earn co-authorship, with ORCID and CRediT roles. The [Master Patch Registry](https://docs.google.com/spreadsheets/d/1foTpZeksnEtLp2O_ZFp81o46U-f9VnkuuDLwBp6YJ7Y) is read-only and **under construction**: over 50 specialist areas are identified (20 with work started in the repository, 31 open frameworks seeking a lead), and other disciplines and ideas are welcome. Email [tally@oscail.app](mailto:tally@oscail.app) with name, ORCID and field. No institution is needed (independent researchers register as "Independent Researcher" with city and country). We ask for a recognisable name-linked email, one valid and active ORCID iD (multiple are not permitted) and a verifiable digital identity, to protect group documents and keep credit fair. Opt-in public credits (name and ORCID) live on the public registry and in `CITATION.cff`.
6. **Ideas, translations and sharing.** Show Tally to colleagues and students, translate it, or suggest features at [github.com/danielbradyis/tally](https://github.com/danielbradyis/tally).

**Note: Because `@oscail.app` uses a `.app` domain, our replies sometimes land in spam folders. Please check your spam folder for emails from `oscail.app`.**

**Your details (privacy):** for vetted Tally Patch collaborators we collect only the minimum needed to verify them and send folder invites: name, name-linked email, one active ORCID iD, and affiliation or Independent Researcher with city and country. We never publish emails and keep no applicant database. Application emails are deleted after verification. Ask to withdraw or remove your details at any time via tally@oscail.app.

**What contributors get:** a part in free open-source science that removes barriers worldwide, public recognition on the Oscail contributor lists, and co-authorship on published Tally Patch papers.

Every calculation is verified against R and SciPy with automated tests. For results you will publish, check the critical ones yourself and tell us what you find.
