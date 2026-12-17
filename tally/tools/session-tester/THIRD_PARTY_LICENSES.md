# Third-party licences: Tally session tester

The tester (`tally/tools/session-tester/`) is MIT, Copyright (c) 2026 Daniel Brady (`LICENSE` at the repository root). It is a trial tool, not shipped inside Tally. No npm package or font is bundled in its page. This file lists what the built page (`out/trial.html`) contains from others. Made 12 November 2026 (audit U, finding 4).

## Code

| Item | Where | Licence | Notice |
|---|---|---|---|
| Shapiro-Wilk coefficients (Royston, algorithm AS R94), transcribed from SciPy (`scipy/stats/_ansari_swilk_statistics.pyx`) | `tally/source/web/stats.js`, inlined into the page by `build.mjs` | BSD-3-Clause, SciPy developers | Below, word for word |

### SciPy licence (BSD-3-Clause), word for word from SciPy's `LICENSE.txt`

```
Copyright (c) 2001-2002 Enthought, Inc. 2003, SciPy Developers.
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:

1. Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above
   copyright notice, this list of conditions and the following
   disclaimer in the documentation and/or other materials provided
   with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived
   from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## Quoted text in `sexgender.js`

Each wording is shown with its source, link and the date it was checked (11 November 2026), as `sexgender.js` prints it.

| Source | Used for | Licence or basis |
|---|---|---|
| Government Statistical Service, sex harmonised standard (9 October 2026) and gender identity interim guidance (11 December 2024), analysisfunction.civilservice.gov.uk | The UK sex question and the two census gender questions | Open Government Licence v3.0 (Crown copyright). Attribution: "Contains public sector information licensed under the Open Government Licence v3.0." |
| Independent review of data, statistics and research on sex and gender (Sullivan), executive summary, 19 March 2025, gov.uk | The Sullivan wording | Open Government Licence v3.0 (Crown copyright), attribution as above |
| Central Statistics Office (Ireland), Census 2027 pilot household form, 2024, cso.ie | The Irish pilot wording | CC BY 4.0 (CSO copyright and reuse policy). Attribution: "Source: Central Statistics Office, Ireland." |
| Executive Order 14168, section 3(e), 20 January 2025 | The US federal form rule | US federal government work: not under copyright in the US (17 U.S.C. 105) |
| CDC, 2025 YRBS standard high school questionnaire and data user's guide | The YRBS wording | US federal government work (17 U.S.C. 105) |
| National Academies of Sciences, Engineering, and Medicine (2022), *Measuring Sex, Gender Identity, and Sexual Orientation*, Recommendation 4, National Academies Press | The NASEM two questions | Copyrighted. Short quotation with full citation, for criticism and review (fair dealing, UK CDPA s.30; fair use, 17 U.S.C. 107) |
| The Lancet, Information for Authors, August 2026 | One sentence of author guidance | Copyrighted (Elsevier). Short quotation with citation, as above |
| HBSC, birth-registered sex and gender identity optional package 2022, as shown in Költő, Excellence in Pediatrics, December 2022 (University of Galway presentation) | The HBSC optional wording | Copyrighted; no licence stated. Short quotation with citation, as above. See the HBSC finding below |
| HBSC mandatory item "Are you a boy or a girl?", as cited in Heinz, Költő and others (2023), *Children* 10: 1695 | The boy or girl question | The article is CC BY 4.0; the seven-word question itself is too short to be protected. Cited as above |

### HBSC finding (12 November 2026)

hbsc.org, its survey protocols page and its data page were read. HBSC publishes no terms of use, copyright notice or licence for its questionnaire items, and no page says that permission is needed to quote them. The public 2021/22 protocol "Requires registration to allow us to track use"; its optional packages "are listed by title, but full item descriptions are not given, as they include developing HBSC work"; data are "available for use by agreement with the HBSC International Coordinator and Principal Investigators". The Galway presentation states no licence (only part of the PDF could be read).

Conclusion: permission is not needed for what the tester does now, which is a short, cited quotation of a few questions so a trialist can compare wordings (UK CDPA s.30; US fair use). Permission (info@hbsc.org) would be needed to ship the items as a ready-made questionnaire, or to reuse the whole optional package. The safer course before any public release is to ask HBSC; that is Daniel's decision, as it would be sent in his name.

## Pending Daniel's decision

| Item | Where | State |
|---|---|---|
| System Usability Scale, the ten statements word for word: (c) Digital Equipment Corporation 1986; Brooke, J. (1996) "SUS: a quick and dirty usability scale", in *Usability Evaluation in Industry*, Taylor and Francis. Described by its author as free to use with acknowledgement | `engine.js` (the SUS screen) | Not on the AGENTS.md rule 3 list. Left unchanged, pending Daniel's decision (audit U, finding 2) |
