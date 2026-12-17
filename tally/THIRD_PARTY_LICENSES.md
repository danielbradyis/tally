# Tally: third-party licences

Tally itself is MIT licensed, Copyright (c) 2026 Daniel Brady (`LICENSE` at the project root).

## Inside the shipped desktop page (`Tally.html`, packed into `web/index.html` by `prepare-web.mjs`)
This is the page the desktop program displays (`tauri.conf.json`: `frontendDist` `../web`). It holds Tally's own scripts, statistical engine, figures, and stylesheets (MIT, Copyright (c) 2026 Daniel Brady), plus these third-party parts:
| Part | Licence | Notes |
|---|---|---|
| Shapiro-Wilk coefficients (Royston, algorithm AS R94), transcribed from SciPy (`scipy/stats/_ansari_swilk_statistics.pyx`) | BSD-3-Clause, SciPy Developers | Full notice below and in About Tally |
| Inter 4.0 advance widths, vertical metrics (`font-metrics.js`, `equation.js`), and unmodified font files (`source/web/figures/fonts/Inter-Regular.ttf`, `-Bold.ttf`, `-Italic.ttf`, `-BoldItalic.ttf`, from https://github.com/rsms/inter/releases/tag/v4.0) | SIL Open Font License 1.1, Copyright (c) 2016 The Inter Project Authors (https://github.com/rsms/inter) | Embedded for figure display and PDF, PNG, and Word export. Full text: `source/web/figures/fonts/OFL.txt` |
| Lexend 1.007 (font, woff2, weights 300, 400 and 600, embedded as base64 from `source/stats/fonts.css`) | OFL-1.1, Copyright 2019 The Lexend Project Authors (https://github.com/googlefonts/lexend) | Fonts only. Full text: `third_party/Lexend-OFL.txt`, copied into `THIRD_PARTY_NOTICES.txt` |
| Example teaching datasets (`source/web/examples/silkworm.csv`, `silkworm-diets.csv`, `field-examples.json`) | MIT, Copyright (c) 2026 Daniel Brady | Synthetic datasets created for Oscail Tally testing and demonstrations |

No npm package is shipped inside Tally (`@tauri-apps/cli` in `package.json` is a build-time tool only).

## In the Windows installer and desktop shell, beside the page
| Part | Licence | Notes |
|---|---|---|
| Rust standard library (compiled into the program by rustc) | Apache-2.0 OR MIT, The Rust Project Developers; used under MIT | From the Rust toolchain library notice; out-of-tree components keep their own licences |
| Program icons (`src-tauri/icons/`) | MIT, Copyright (c) 2026 Daniel Brady | Generated from `shared/branding/logos/tally.svg` via `npx tauri icon` |
| NSIS installer stub (NSIS 3.13, downloaded by the Tauri bundler to build Setup.exe) | zlib/libpng licence (NSIS project, https://nsis.sourceforge.io/License) | Permitted under `deny.toml`; used unmodified by Tauri NSIS bundler |
| `nsis_tauri_utils` 0.6.1 (`nsis_tauri_utils.dll`, Tauri NSIS plug-in inside Setup.exe) | MIT OR Apache-2.0 (The Tauri Programme, https://github.com/tauri-apps/nsis-tauri-utils); used under MIT | Permitted under `deny.toml` |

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

## Prototype, design-only, and auxiliary files (not packed in the desktop installer)
| Part | Licence | Notes |
|---|---|---|
| Standalone stats preview (`source/stats/`, `start-art.json`, `examples/`) | MIT, Copyright (c) 2026 Daniel Brady | Built separately for engine parity checks (`build-stats.mjs`); inline SVGs in `start-art.json` are Oscail's own work |
| Liberation Sans 2.1.5 (`source/web/figures/fonts/LiberationSans-*.ttf`) | SIL Open Font License 1.1; Copyright (c) 2012 Red Hat, Inc. with Reserved Font Name Liberation. Full text: `source/web/figures/fonts/OFL-LiberationSans.txt` | Used only by the legacy prototype build (`prototype/build.mjs`), not embedded in `Tally.html` or the Windows installer |
| Rubik typeface (letter outlines in `tally/assets/wordmark/`) | OFL-1.1, Copyright 2015 The Rubik Project Authors (https://github.com/googlefonts/rubik) | Outlines only; no font file ships |
| Manrope (woff2 files, weights 300, 400, 600) | OFL-1.1, Copyright 2018 The Manrope Project Authors (https://github.com/sharanda/manrope) | Design trial only (`docs/design/ai-trial-2026-11-16/fonts/`); not shipped |
| IBM Plex Sans (woff2 files, weights 300, 400, 600) | OFL-1.1, Copyright (c) 2017 IBM Corp. with Reserved Font Name "Plex" (https://github.com/IBM/plex) | Design trial only (`docs/design/ai-trial-2026-11-16/fonts/`); not shipped |

## Data sets used for tests, lessons and demonstrations (`test-samples/datasets/`)
| Data | Licence | Source and citation |
|---|---|---|
| NHANES 1999 to 2006, 57 columns of 1,191 | CC0 1.0 (Zenodo record 4998455); the survey itself is US federal public domain | Patel CJ et al., Scientific Data 3:160096 (2016); US National Center for Health Statistics, National Health and Nutrition Examination Survey |
| Mouse strain survey Shockley1 (10 strains, both sexes, two diets) | Mouse Phenome Database terms of use: contributors waive copyright; free reuse with citation of MPD (phenome.jax.org) | Shockley KR et al., Physiological Genomics 39:172 (2009); MPD project Shockley1 |
| CFW outbred mouse phenotypes | CC0 1.0 (Zenodo record 4940972) | Parker CC et al., Nature Genetics 48:919 (2016) |
| Rewilded mice: metadata, blood counts, cytokines, flow cytometry | CC0 1.0 (Zenodo record 10141070, Dryad doi:10.5061/dryad.rjdfn2zjc) | Downie AE et al., Science Advances (2023) |
| Drosophila dietary restriction with injury and infection | CC0 1.0 (Zenodo record 4314006) | Savola E et al., Evolution Letters (2020) |
| DGRP diet and ageing: lifespan and healthspan | CC0 1.0 (Dryad doi:10.5061/dryad.0zpc8679m) | Chen Y et al. (2025), The role of genetic variation in shaping phenotypic responses to diet in aging Drosophila melanogaster |
| Mendel's dihybrid pea cross, four counts (`test-samples/datasets/one-pagers/mendel-dihybrid-peas.csv`) | Public domain by age (published 1866; the author died in 1884); the counts are facts | Mendel G (1866), Versuche über Pflanzen-Hybriden, Verhandlungen des naturforschenden Vereines in Brünn 4:3-47 |
| Drosophila transgenerational diet, F2 longevity | CC0 1.0 (Zenodo record 10836193) | Camilleri TL et al. (2024) |
| Field cricket and traffic noise, F1 assays (`cricket-traffic-noise.csv`, from `20231027_F1_CompleteDataset.csv`) | CC0 1.0 (Zenodo record 10426209, Dryad doi:10.5061/dryad.9w0vt4bnx) | Welsh GT, Anner SC, Westwood ML, et al., Consistent traffic noise impacts few fitness-related traits in a field cricket, BMC Ecology and Evolution |
| Y-linked lifespan in Drosophila (`drosophila-y-lifespan.txt`, from `Final.txt`) | CC0 1.0 (Zenodo record 4969114, Dryad doi:10.5061/dryad.kc33b) | Griffin RM, Le Gall D, Schielzeth H, Friberg U, Within-population Y-linked genetic variation for lifespan in Drosophila melanogaster, Journal of Evolutionary Biology (2015) |
| Life-history evolution in Drosophila, lifespan (`drosophila-life-history-life50Long.csv`, from `life50Long.csv`) | CC0 1.0 (Zenodo record 4940390, Dryad doi:10.5061/dryad.94pv0) | Remolina SC, Chang PL, Leips J, Nuzhdin SV, Hughes KA, Genomic basis of aging and life-history evolution in Drosophila melanogaster, Evolution (2012) |
| Floatation-REST safety and feasibility trial (`floatation-rest-trial.xlsx`, from `Dryad_Data_V2.xlsx`) | CC0 1.0 (Zenodo record 10639669, Dryad doi:10.5061/dryad.0k6djhb75) | Garland M, Wilson R, Thompson W, Stein M, Paulus M, Feinstein J, Khalsa S, A randomized controlled safety and feasibility trial of floatation-REST in anxious and depressed individuals |
| Smart-Kids school tobacco prevention trial, Ghana (`smart-kids-ghana-tobacco.csv`, from `smart_kids_deidentified_replication_dataset.csv`) | CC BY 4.0 (Zenodo record 24159292, doi:10.5281/zenodo.24159292) | Logo DD, Dataset for "School-Based Tobacco Prevention in the Upper East Region of Ghana: A Cluster Randomized Controlled Trial" (ClinicalTrials.gov NCT04891939) |
| Hydrogen-rich water and heart-rate variability in trained athletes (`hydrogen-athletes-hrv.xlsx` and README unchanged; `hydrogen-athletes-hrv.csv`, `hydrogen-athletes-participants.csv` converted by tools/one-pagers/xlsx-to-csv.py: units row moved into the column names, labels filled down) | CC BY 4.0 (Zenodo record 20492716) | Botek M, Krejčí J, Sládečková B. Dataset for "Autonomic cardiac regulation in response to exercise and molecular hydrogen administration in well-trained athletes". Zenodo, doi:10.5281/zenodo.20492716 |
| Hydrogen-rich water in national-level finswimmers (`hydrogen-finswimmers.xlsx` and README unchanged; `hydrogen-finswimmers-rpe.csv`, `hydrogen-finswimmers-participants.csv` converted as above) | CC BY 4.0 (Zenodo record 18184954) | Sládečková B, Krejčí J, Bajgar R, Botek M. Dataset for "Hydrogen-rich water as a performance enhancing aid in national-level finswimmers: A randomized, double-blind, placebo-controlled crossover study". Zenodo, doi:10.5281/zenodo.18184954 |
| On-demand sildenafil for Raynaud phenomenon, n-of-1 trials (`sildenafil-raynaud-profil.tsv` from `PROFIL_DATA.csv`, and its README, unchanged) | CC0 1.0 (Zenodo record 4935051, Dryad doi:10.5061/dryad.c670tq2) | Roustit M, Giai J, Gaget O, et al. Data from: On-demand sildenafil as a treatment for Raynaud phenomenon: a series of n-of-1 trials |
| Lung Flute ECO randomized crossover trial, Cameroon (`lung-flute-eco.csv`, its dictionary and README, unchanged) | CC0 1.0 (Zenodo record 10853589, Dryad doi:10.5061/dryad.b8gtht7m7) | Mbuli C, Vuchas C, Konso J, et al. Data from: Use of the lung flute ECO to assist in sputum collection for tuberculosis testing: a randomized crossover trial |
| Iron supplementation in finishing pigs (`pigs-iron-animals.csv` from `DATA/02_Animal_Records_Deidentified.csv`, `pigs-iron-treatments.csv` from `DATA/01_Treatment_Design.csv`, and the README, unchanged) | CC BY 4.0 (Zenodo record 24283277) | Qiao D, Li Y, Dong Y, Wang R, Chen G, Li J, Chen J, Liu X. Iron-Source and Graded Dietary Iron Supplementation in Finishing Pigs: Growth Performance, Iron Status, Muscle Myoglobin, and Meat Quality. Zenodo, doi:10.5281/zenodo.24283277 |
| Hydrogen-rich water and time to exhaustion in trained runners (`hydrogen-runners-tte.xlsx`, S2 File, unchanged; `hydrogen-runners-tte.csv` converted by tools/one-pagers/xlsx-to-csv.py: time to exhaustion from the minutes:seconds Excel stores as a time of day to seconds, units row moved into the column names) | CC BY 4.0 (PLOS ONE; Europe PMC licence field `cc by`, PMC9767360) | Valenta M, Botek M, Krejčí J, McKune A, Sládečková B, Neuls F, Bajgar R, Klimešová I (2022) Acute pre-exercise hydrogen rich water intake does not improve running performance at maximal aerobic speed in trained track and field runners: A randomized, double-blind, placebo-controlled crossover study. PLoS ONE 17(12): e0279307. https://doi.org/10.1371/journal.pone.0279307 |
| Silk larva and cocoon hydrogels: compressive stress, gelation (`silk-materials/`) | CC BY 4.0 (PLOS ONE supporting files, figshare 30566920 and 30566923) | Yamazaki et al., PLOS ONE 20(11):e0335864 (2025), doi:10.1371/journal.pone.0335864 |
| Silk fibroin sponges with antimicrobial peptides (`silk-materials/`) | CC BY 4.0 (Zenodo record 16742951) | Pennone et al., International Journal of Molecular Sciences 26(16):7775 (2025), doi:10.3390/ijms26167775 |
| Zn0.5Fe2.5O4/SiO2 nanoparticle cytotoxicity (`silk-materials/`) | CC0 1.0 (Zenodo record 4933050, from Dryad doi:10.5061/dryad.sr0g5s1) | Wang et al., Royal Society Open Science (2020), doi:10.1098/rsos.191139 |
| Silkworm probiotic and pathogen, 2 x 2 by tray (`silkworm-public/probiotic-gallinarum/`) | CC BY 4.0 (article licence, Europe PMC PMC13705185) | Terenius and Suraporn, Insects 17:1075 (2026), doi:10.3390/insects17101075 |
| Silkworm leaves enriched with garden cress (`silkworm-public/lepidium-leaf-enrichment/`) | CC BY 4.0 (article licence) | Alfazairy et al., Scientific Reports (2024), doi:10.1038/s41598-024-67128-0 |
| Silkworm traits on five mulberry varieties (`silkworm-public/mulberry-varieties-nepal/`) | CC BY 4.0 (figshare record) | Thapa, figshare dataset (2025), doi:10.6084/m9.figshare.29215694.v1 |
| Many Labs 1, 82 of 382 columns (`social/`) | CC0 1.0 (OSF pqf9r) | Klein RA et al., Social Psychology 45:142 (2014), doi:10.1027/1864-9335/a000178 |
| Project STAR pupils, birth month and day removed (`social/`) | CC0 1.0 (Harvard Dataverse doi:10.7910/DVN/SIWH9F) | Achilles CM et al. (2008); Finn JD and Achilles CM, AERJ 27:557 (1990) |
| Heads Up Girls! football team training (`sports/heads-up-girls/`) | CC BY 4.0 (Zenodo record 15050638) | Hintermann M, Romann M, Fuchslocher J; Frontiers in Sports and Active Living (2025), doi:10.3389/fspor.2025.1602099 |
| Caffeine and placebo crossover (`sports/caffeine-nmes/`) | CC BY 4.0 (Zenodo record 20510676) | Popesco T, Lanfranchi C, Place N; Journal of Neurophysiology 136:94 (2026), doi:10.1152/jn.00611.2025 |
| Daphnia magna resistance to Pasteuria ramosa, backcross and F2 attachment tests (`test-samples/datasets/one-pagers/binomial.csv`, `chisqgof.csv`) | CC0 1.0 (Zenodo record 4989726, Dryad doi:10.5061/dryad.6j1qv1m3) | Luijckx P, Fienberg H, Duneau D, Ebert D; Heredity (2012), doi:10.1038/hdy.2011.122 |
| Delicate skink behaviour before and after tail loss, trial 1 (`one-pagers/mcnemar.csv`, `wilcoxon.csv`) | CC0 1.0 (Zenodo record 4949981, Dryad doi:10.25338/B80K70) | Michelangeli M, Melki-Wegner B, Laskowski KL, Wong BBM, Chapple DG; Animal Behaviour 162 (2020), doi:10.1016/j.anbehav.2020.02.001 |
| Urine nitrite by manual dipstick, point-of-care analyser and laboratory analyser (`one-pagers/cochranq.csv`) | CC0 1.0 (Zenodo record 4995269, Dryad doi:10.5061/dryad.rp65k) | van Delft S, Goedhart A, Spigt M, van Pinxteren B, de Wit N, Hopstaken R; BMJ Open 6:e011230 (2016), doi:10.1136/bmjopen-2016-011230 |
| Six-minute walking distance, rater and FeetMe insoles at hospital baseline (`one-pagers/blandaltman.csv`) | CC BY 4.0 (Zenodo record 8252988) | Mostovov A, Jacobs D, Farid L, Dhellin P, et al.; PLOS Digital Health (2023), doi:10.5281/zenodo.8252988 (data) |
| Horse rostral oral cavity scores, three raters on 15 photographs (`one-pagers/wkappa.csv`) | CC BY 4.0 (Zenodo record 16994565) | Roig-Pons M, Briefer Freymond S; Zenodo (2025), doi:10.5281/zenodo.16994565 |
| Strongyloides rapid test, two readers (IgG test) (`one-pagers/kappa.csv`) | CC BY 4.0 (Zenodo record 14017717) | Scarso S, Tamarozzi F, Degani M, Rizzi E, Tais S, Buonfrate D; Parasites & Vectors (2024), doi:10.1186/s13071-024-06569-y; data doi:10.5281/zenodo.14017717 |

CC0 places no condition on use; CC BY 4.0 requires the attribution shown here, kept with the data and shown in About. The citations are kept as scholarly courtesy and shown in About. Details and the columns kept: `docs/reference/datasets.md`.

## Field names inside the page (`shared/field-chooser/field-tree.json`)
| Data | Licence | Source and credit |
|---|---|---|
| The 28 panel names and the 403 panel descriptors of the European Research Council, used as the list of fields of research (search words; the codes stay out of sight) | CC BY 4.0, under the European Research Council Executive Agency legal notice (https://erc.europa.eu/legal-notice): content owned by the ERCEA or the EU is licensed under CC BY 4.0 unless stated; reuse needs appropriate credit and an indication of changes | ERC Panel structure 2024 calls, European Research Council Executive Agency, https://erc.europa.eu/sites/default/files/2023-03/ERC_panel_structure_2024_calls.pdf. Licence: https://creativecommons.org/licenses/by/4.0/. Changes: panels grouped under three domains, names and descriptors alphabetised, the ERC logo and codes not shown. |

The ERC logo and names covered by industrial property rights are not part of that licence and are not used. The licence terms were read from the ERC legal notice on 1 Dec 2026 (job chooser-a licence research); this is not legal advice.

<!-- rust-crates:start (made by tools/third-party-licences.mjs; do not edit by hand) -->
## Rust crates inside the desktop program

557 crates from `cargo metadata --locked` (every platform: Windows, macOS and Linux). Where a crate offers a choice of licences ("A OR B"), Tally uses it under a permissive one on the allowed list (`deny.toml`). Their licence and notice files, unchanged, are in `THIRD_PARTY_NOTICES.txt` beside the program.

| Crate | Version | Licence | Source |
|---|---|---|---|
| adler2 | 2.0.1 | 0BSD OR MIT OR Apache-2.0 | https://github.com/oyvindln/adler2 |
| aes | 0.9.4 | MIT OR Apache-2.0 | https://github.com/RustCrypto/block-ciphers |
| aho-corasick | 1.1.5 | Unlicense OR MIT | https://github.com/BurntSushi/aho-corasick |
| alloc-no-stdlib | 3.0.0 | BSD-3-Clause | https://github.com/dropbox/rust-alloc-no-stdlib |
| alloc-stdlib | 0.3.0 | BSD-3-Clause | https://github.com/dropbox/rust-alloc-no-stdlib |
| android_log-sys | 0.3.2 | MIT OR Apache-2.0 | https://github.com/rust-mobile/android_log-sys-rs |
| android_logger | 0.15.1 | MIT OR Apache-2.0 | https://github.com/rust-mobile/android_logger-rs |
| android_system_properties | 0.1.6 | MIT OR Apache-2.0 | https://github.com/nical/android_system_properties |
| anyhow | 1.0.104 | MIT OR Apache-2.0 | https://github.com/dtolnay/anyhow |
| apple-native-keyring-store | 1.0.2 | MIT OR Apache-2.0 | https://github.com/open-source-cooperative/apple-native-keyring-store.git |
| arbitrary | 1.5.0 | MIT OR Apache-2.0 | https://github.com/rust-fuzz/arbitrary/ |
| asn1-rs | 0.7.2 | MIT OR Apache-2.0 | https://github.com/rusticata/asn1-rs.git |
| asn1-rs-derive | 0.6.0 | MIT OR Apache-2.0 | https://github.com/rusticata/asn1-rs.git |
| asn1-rs-impl | 0.2.0 | MIT/Apache-2.0 | https://github.com/rusticata/asn1-rs.git |
| async-broadcast | 0.7.2 | MIT OR Apache-2.0 | https://github.com/smol-rs/async-broadcast |
| async-channel | 2.5.0 | Apache-2.0 OR MIT | https://github.com/smol-rs/async-channel |
| async-executor | 1.14.0 | Apache-2.0 OR MIT | https://github.com/smol-rs/async-executor |
| async-io | 2.6.0 | Apache-2.0 OR MIT | https://github.com/smol-rs/async-io |
| async-lock | 3.4.2 | Apache-2.0 OR MIT | https://github.com/smol-rs/async-lock |
| async-process | 2.5.0 | Apache-2.0 OR MIT | https://github.com/smol-rs/async-process |
| async-recursion | 1.2.0 | MIT OR Apache-2.0 | https://github.com/dcchut/async-recursion |
| async-signal | 0.2.14 | Apache-2.0 OR MIT | https://github.com/smol-rs/async-signal |
| async-task | 4.7.1 | Apache-2.0 OR MIT | https://github.com/smol-rs/async-task |
| async-trait | 0.1.92 | MIT OR Apache-2.0 | https://github.com/dtolnay/async-trait |
| atk | 0.18.2 | MIT | https://github.com/gtk-rs/gtk3-rs |
| atk-sys | 0.18.2 | MIT | https://github.com/gtk-rs/gtk3-rs |
| atomic-waker | 1.1.2 | Apache-2.0 OR MIT | https://github.com/smol-rs/atomic-waker |
| autocfg | 1.5.1 | Apache-2.0 OR MIT | https://github.com/cuviper/autocfg |
| base64 | 0.21.7 | MIT OR Apache-2.0 | https://github.com/marshallpierce/rust-base64 |
| base64 | 0.22.1 | MIT OR Apache-2.0 | https://github.com/marshallpierce/rust-base64 |
| base64 | 0.23.1 | MIT OR Apache-2.0 | https://github.com/marshallpierce/rust-base64 |
| bit-set | 0.8.0 | Apache-2.0 OR MIT | https://github.com/contain-rs/bit-set |
| bit-vec | 0.8.0 | Apache-2.0 OR MIT | https://github.com/contain-rs/bit-vec |
| bit-vec | 0.9.1 | Apache-2.0 OR MIT | https://github.com/contain-rs/bit-vec |
| bitflags | 1.3.2 | MIT/Apache-2.0 | https://github.com/bitflags/bitflags |
| bitflags | 2.13.2 | MIT OR Apache-2.0 | https://github.com/bitflags/bitflags |
| block-buffer | 0.10.4 | MIT OR Apache-2.0 | https://github.com/RustCrypto/utils |
| block-buffer | 0.12.1 | MIT OR Apache-2.0 | https://github.com/RustCrypto/utils |
| block-padding | 0.4.2 | MIT OR Apache-2.0 | https://github.com/RustCrypto/utils |
| block2 | 0.6.2 | MIT | https://github.com/madsmtm/objc2 |
| blocking | 1.7.0 | Apache-2.0 OR MIT | https://github.com/smol-rs/blocking |
| brotli | 9.0.0 | BSD-3-Clause AND MIT | https://github.com/dropbox/rust-brotli |
| brotli-decompressor | 6.0.1 | BSD-3-Clause/MIT | https://github.com/dropbox/rust-brotli-decompressor |
| bs58 | 0.5.1 | MIT/Apache-2.0 | https://github.com/Nullus157/bs58-rs |
| bumpalo | 3.20.3 | MIT OR Apache-2.0 | https://github.com/fitzgen/bumpalo |
| bytemuck | 1.25.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/Lokathor/bytemuck |
| byteorder | 1.5.0 | Unlicense OR MIT | https://github.com/BurntSushi/byteorder |
| bytes | 1.12.1 | MIT | https://github.com/tokio-rs/bytes |
| cairo-rs | 0.18.5 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| cairo-sys-rs | 0.18.2 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| camino | 1.2.6 | MIT OR Apache-2.0 | https://github.com/camino-rs/camino |
| cargo_metadata | 0.19.2 | MIT | https://github.com/oli-obk/cargo_metadata |
| cargo_toml | 1.0.1 | Apache-2.0 OR MIT | https://gitlab.com/lib.rs/cargo_toml |
| cargo-platform | 0.1.9 | MIT OR Apache-2.0 | https://github.com/rust-lang/cargo |
| cbc | 0.2.1 | MIT OR Apache-2.0 | https://github.com/RustCrypto/block-modes |
| cc | 1.8.0 | MIT OR Apache-2.0 | https://github.com/rust-lang/cc-rs |
| cesu8 | 1.1.0 | Apache-2.0/MIT | https://github.com/emk/cesu8-rs |
| cfb | 0.14.0 | MIT | https://github.com/mdsteele/rust-cfb |
| cfg-expr | 0.15.8 | MIT OR Apache-2.0 | https://github.com/EmbarkStudios/cfg-expr |
| cfg-if | 1.0.5 | MIT OR Apache-2.0 | https://github.com/rust-lang/cfg-if |
| chrono | 0.4.45 | MIT OR Apache-2.0 | https://github.com/chronotope/chrono |
| cipher | 0.5.2 | MIT OR Apache-2.0 | https://github.com/RustCrypto/traits |
| cmov | 0.5.4 | Apache-2.0 OR MIT | https://github.com/RustCrypto/utils |
| combine | 4.6.9 | MIT | https://github.com/Marwes/combine |
| concurrent-queue | 2.5.0 | Apache-2.0 OR MIT | https://github.com/smol-rs/concurrent-queue |
| const-oid | 0.10.3 | Apache-2.0 OR MIT | https://github.com/RustCrypto/formats |
| cookie | 0.18.2 | MIT OR Apache-2.0 | https://github.com/SergioBenitez/cookie-rs |
| core-foundation | 0.10.1 | MIT OR Apache-2.0 | https://github.com/servo/core-foundation-rs |
| core-foundation-sys | 0.8.7 | MIT OR Apache-2.0 | https://github.com/servo/core-foundation-rs |
| core-graphics | 0.25.0 | MIT OR Apache-2.0 | https://github.com/servo/core-foundation-rs |
| core-graphics-types | 0.2.0 | MIT OR Apache-2.0 | https://github.com/servo/core-foundation-rs |
| cpubits | 0.1.1 | MIT OR Apache-2.0 | https://github.com/RustCrypto/utils |
| cpufeatures | 0.2.17 | MIT OR Apache-2.0 | https://github.com/RustCrypto/utils |
| cpufeatures | 0.3.1 | MIT OR Apache-2.0 | https://github.com/RustCrypto/utils |
| crc32fast | 1.5.2 | MIT OR Apache-2.0 | https://github.com/srijs/rust-crc32fast |
| crossbeam-channel | 0.5.17 | MIT OR Apache-2.0 | https://github.com/crossbeam-rs/crossbeam |
| crossbeam-utils | 0.8.23 | MIT OR Apache-2.0 | https://github.com/crossbeam-rs/crossbeam |
| crypto-common | 0.1.7 | MIT OR Apache-2.0 | https://github.com/RustCrypto/traits |
| crypto-common | 0.2.2 | MIT OR Apache-2.0 | https://github.com/RustCrypto/traits |
| cssparser | 0.37.0 | MPL-2.0 | https://github.com/servo/rust-cssparser |
| cssparser-macros | 0.7.1 | MPL-2.0 | https://github.com/servo/rust-cssparser |
| ctor | 1.0.13 | Apache-2.0 OR MIT | https://github.com/mmastrac/linktime |
| ctutils | 0.4.8 | Apache-2.0 OR MIT | https://github.com/RustCrypto/utils |
| curve25519-dalek | 5.0.0 | BSD-3-Clause | https://github.com/dalek-cryptography/curve25519-dalek/tree/main/curve25519-dalek |
| curve25519-dalek-derive | 0.1.1 | MIT/Apache-2.0 | https://github.com/dalek-cryptography/curve25519-dalek |
| darling | 0.24.1 | MIT | https://github.com/TedDriggs/darling |
| darling_core | 0.24.1 | MIT | https://github.com/TedDriggs/darling |
| darling_macro | 0.24.1 | MIT | https://github.com/TedDriggs/darling |
| data-encoding | 2.11.1 | MIT | https://github.com/ia0/data-encoding |
| dbus | 0.9.12 | Apache-2.0/MIT | https://github.com/diwic/dbus-rs |
| defmt | 1.2.0 | MIT OR Apache-2.0 | https://github.com/knurling-rs/defmt |
| defmt-macros | 1.2.0 | MIT OR Apache-2.0 | https://github.com/knurling-rs/defmt |
| defmt-parser | 1.1.0 | MIT OR Apache-2.0 | https://github.com/knurling-rs/defmt |
| der-parser | 10.0.0 | MIT OR Apache-2.0 | https://github.com/rusticata/der-parser.git |
| deranged | 0.5.9 | MIT OR Apache-2.0 | https://github.com/jhpratt/deranged |
| derive_arbitrary | 1.5.0 | MIT OR Apache-2.0 | https://github.com/rust-fuzz/arbitrary |
| derive_more | 2.1.1 | MIT | https://github.com/JelteF/derive_more |
| derive_more-impl | 2.1.1 | MIT | https://github.com/JelteF/derive_more |
| digest | 0.10.7 | MIT OR Apache-2.0 | https://github.com/RustCrypto/traits |
| digest | 0.11.3 | MIT OR Apache-2.0 | https://github.com/RustCrypto/traits |
| dirs | 7.0.0 | MIT OR Apache-2.0 | https://codeberg.org/dirs/dirs-rs |
| dirs-sys | 0.5.0 | MIT OR Apache-2.0 | https://github.com/dirs-dev/dirs-sys-rs |
| dispatch2 | 0.3.1 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| displaydoc | 0.2.7 | MIT OR Apache-2.0 | https://github.com/yaahc/displaydoc |
| dlopen2 | 0.8.2 | MIT | https://github.com/OpenByteDev/dlopen2 |
| dlopen2_derive | 0.4.3 | MIT | https://github.com/OpenByteDev/dlopen2 |
| dom_query | 0.28.0 | MIT | https://github.com/niklak/dom_query |
| dpi | 0.1.2 | Apache-2.0 AND MIT | https://github.com/rust-windowing/winit |
| dtoa | 1.0.11 | MIT OR Apache-2.0 | https://github.com/dtolnay/dtoa |
| dtoa-short | 0.3.5 | MPL-2.0 | https://github.com/upsuper/dtoa-short |
| dunce | 1.0.5 | CC0-1.0 OR MIT-0 OR Apache-2.0 | https://gitlab.com/kornelski/dunce |
| dyn-clone | 1.0.20 | MIT OR Apache-2.0 | https://github.com/dtolnay/dyn-clone |
| ed25519 | 3.0.0 | Apache-2.0 OR MIT | https://github.com/RustCrypto/signatures |
| ed25519-dalek | 3.0.0 | BSD-3-Clause | https://github.com/dalek-cryptography/curve25519-dalek/tree/main/ed25519-dalek |
| embed_plist | 1.2.2 | MIT OR Apache-2.0 | https://github.com/nvzqz/embed-plist-rs |
| embed-resource | 3.0.12 | MIT | https://github.com/nabijaczleweli/rust-embed-resource |
| endi | 1.1.1 | MIT | https://github.com/zeenix/endi |
| enumflags2 | 0.7.12 | MIT OR Apache-2.0 | https://github.com/meithecatte/enumflags2 |
| enumflags2_derive | 0.7.12 | MIT OR Apache-2.0 | https://github.com/meithecatte/enumflags2 |
| env_filter | 0.1.4 | MIT OR Apache-2.0 | https://github.com/rust-cli/env_logger |
| equivalent | 1.0.3 | Apache-2.0 OR MIT | https://github.com/indexmap-rs/equivalent |
| erased-serde | 0.4.10 | MIT OR Apache-2.0 | https://github.com/dtolnay/erased-serde |
| errno | 0.3.14 | MIT OR Apache-2.0 | https://github.com/lambda-fairy/rust-errno |
| event-listener | 5.4.2 | Apache-2.0 OR MIT | https://github.com/smol-rs/event-listener |
| event-listener-strategy | 0.5.4 | Apache-2.0 OR MIT | https://github.com/smol-rs/event-listener-strategy |
| fastrand | 2.5.0 | Apache-2.0 OR MIT | https://github.com/smol-rs/fastrand |
| fdeflate | 0.3.7 | MIT OR Apache-2.0 | https://github.com/image-rs/fdeflate |
| fern | 0.7.1 | MIT | https://github.com/daboross/fern |
| fiat-crypto | 0.3.0 | MIT OR Apache-2.0 OR BSD-1-Clause | https://github.com/mit-plv/fiat-crypto |
| field-offset | 0.3.6 | MIT OR Apache-2.0 | https://github.com/Diggsey/rust-field-offset |
| find-msvc-tools | 0.1.14 | MIT OR Apache-2.0 | https://github.com/rust-lang/cc-rs |
| flate2 | 1.1.10 | MIT OR Apache-2.0 | https://github.com/rust-lang/flate2-rs |
| fnv | 1.0.7 | Apache-2.0 / MIT | https://github.com/servo/rust-fnv |
| foldhash | 0.2.0 | Zlib | https://github.com/orlp/foldhash |
| foreign-types | 0.5.0 | MIT/Apache-2.0 | https://github.com/sfackler/foreign-types |
| foreign-types-macros | 0.2.4 | MIT/Apache-2.0 | https://github.com/sfackler/foreign-types |
| foreign-types-shared | 0.3.1 | MIT/Apache-2.0 | https://github.com/sfackler/foreign-types |
| form_urlencoded | 1.2.2 | MIT OR Apache-2.0 | https://github.com/servo/rust-url |
| futures-channel | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| futures-core | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| futures-executor | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| futures-io | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| futures-lite | 2.6.1 | Apache-2.0 OR MIT | https://github.com/smol-rs/futures-lite |
| futures-macro | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| futures-sink | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| futures-task | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| futures-util | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| gdk | 0.18.2 | MIT | https://github.com/gtk-rs/gtk3-rs |
| gdk-pixbuf | 0.18.5 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| gdk-pixbuf-sys | 0.18.0 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| gdk-sys | 0.18.2 | MIT | https://github.com/gtk-rs/gtk3-rs |
| gdkwayland-sys | 0.18.2 | MIT | https://github.com/gtk-rs/gtk3-rs |
| gdkx11 | 0.18.2 | MIT | https://github.com/gtk-rs/gtk3-rs |
| gdkx11-sys | 0.18.2 | MIT | https://github.com/gtk-rs/gtk3-rs |
| generic-array | 0.14.7 | MIT | https://github.com/fizyk20/generic-array.git |
| getrandom | 0.2.17 | MIT OR Apache-2.0 | https://github.com/rust-random/getrandom |
| getrandom | 0.3.4 | MIT OR Apache-2.0 | https://github.com/rust-random/getrandom |
| getrandom | 0.4.3 | MIT OR Apache-2.0 | https://github.com/rust-random/getrandom |
| gio | 0.18.4 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| gio-sys | 0.18.1 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| glib | 0.18.5 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| glib-macros | 0.18.5 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| glib-sys | 0.18.1 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| glob | 0.3.4 | MIT OR Apache-2.0 | https://github.com/rust-lang/glob |
| gobject-sys | 0.18.0 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| gtk | 0.18.2 | MIT | https://github.com/gtk-rs/gtk3-rs |
| gtk-sys | 0.18.2 | MIT | https://github.com/gtk-rs/gtk3-rs |
| gtk3-macros | 0.18.2 | MIT | https://github.com/gtk-rs/gtk3-rs |
| hashbrown | 0.12.3 | MIT OR Apache-2.0 | https://github.com/rust-lang/hashbrown |
| hashbrown | 0.17.1 | MIT OR Apache-2.0 | https://github.com/rust-lang/hashbrown |
| heck | 0.4.1 | MIT OR Apache-2.0 | https://github.com/withoutboats/heck |
| heck | 0.5.0 | MIT OR Apache-2.0 | https://github.com/withoutboats/heck |
| hermit-abi | 0.5.3 | MIT OR Apache-2.0 | https://github.com/hermit-os/hermit-rs |
| hex | 0.4.3 | MIT OR Apache-2.0 | https://github.com/KokaKiwi/rust-hex |
| hkdf | 0.13.0 | MIT OR Apache-2.0 | https://github.com/RustCrypto/KDFs/ |
| hmac | 0.13.0 | MIT OR Apache-2.0 | https://github.com/RustCrypto/MACs |
| html5ever | 0.39.0 | MIT OR Apache-2.0 | https://github.com/servo/html5ever |
| http | 1.5.0 | MIT OR Apache-2.0 | https://github.com/hyperium/http |
| http-body | 1.1.0 | MIT | https://github.com/hyperium/http-body |
| http-body-util | 0.1.5 | MIT | https://github.com/hyperium/http-body |
| httparse | 1.10.1 | MIT OR Apache-2.0 | https://github.com/seanmonstar/httparse |
| hybrid-array | 0.4.15 | MIT OR Apache-2.0 | https://github.com/RustCrypto/hybrid-array |
| hyper | 1.12.0 | MIT | https://github.com/hyperium/hyper |
| hyper-util | 0.1.21 | MIT | https://github.com/hyperium/hyper-util |
| iana-time-zone | 0.1.65 | MIT OR Apache-2.0 | https://github.com/strawlab/iana-time-zone |
| iana-time-zone-haiku | 0.1.2 | MIT OR Apache-2.0 | https://github.com/strawlab/iana-time-zone |
| ico | 0.5.0 | MIT | https://github.com/mdsteele/rust-ico |
| icu_collections | 2.3.0 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| icu_locale_core | 2.3.0 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| icu_normalizer | 2.3.0 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| icu_normalizer_data | 2.3.0 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| icu_properties | 2.3.0 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| icu_properties_data | 2.3.0 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| icu_provider | 2.3.1 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| ident_case | 1.0.1 | MIT/Apache-2.0 | https://github.com/TedDriggs/ident_case |
| idna | 1.1.0 | MIT OR Apache-2.0 | https://github.com/servo/rust-url/ |
| idna_adapter | 1.2.2 | Apache-2.0 OR MIT | https://github.com/hsivonen/idna_adapter |
| indexmap | 1.9.3 | Apache-2.0 OR MIT | https://github.com/bluss/indexmap |
| indexmap | 2.14.2 | Apache-2.0 OR MIT | https://github.com/indexmap-rs/indexmap |
| infer | 0.22.0 | MIT | https://github.com/bojand/infer |
| inout | 0.2.6 | MIT OR Apache-2.0 | https://github.com/RustCrypto/utils |
| ipnet | 2.12.2 | MIT OR Apache-2.0 | https://github.com/krisprice/ipnet |
| is-docker | 0.2.0 | MIT | https://github.com/TheLarkInn/is-docker |
| is-wsl | 0.4.0 | MIT | https://github.com/TheLarkInn/is-wsl |
| itoa | 1.0.18 | MIT OR Apache-2.0 | https://github.com/dtolnay/itoa |
| javascriptcore-rs | 1.1.2 | MIT | https://github.com/tauri-apps/javascriptcore-rs |
| javascriptcore-rs-sys | 1.1.1 | MIT | https://github.com/tauri-apps/javascriptcore-rs |
| jiff | 0.2.38 | Unlicense OR MIT | https://github.com/BurntSushi/jiff |
| jiff-core | 0.1.1 | Unlicense OR MIT | https://github.com/BurntSushi/jiff |
| jiff-static | 0.2.38 | Unlicense OR MIT | https://github.com/BurntSushi/jiff |
| jiff-tzdb | 0.1.9 | Unlicense OR MIT | https://github.com/BurntSushi/jiff |
| jiff-tzdb-platform | 0.1.3 | Unlicense OR MIT | https://github.com/BurntSushi/jiff |
| jni | 0.21.1 | MIT/Apache-2.0 | https://github.com/jni-rs/jni-rs |
| jni-sys | 0.3.1 | MIT OR Apache-2.0 | https://github.com/jni-rs/jni-sys |
| jni-sys | 0.4.1 | MIT OR Apache-2.0 | https://github.com/jni-rs/jni-sys |
| jni-sys-macros | 0.4.1 | MIT OR Apache-2.0 | https://github.com/jni-rs/jni-sys |
| js-sys | 0.3.106 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/js-sys |
| json-patch | 4.2.0 | MIT/Apache-2.0 | https://github.com/idubrov/json-patch |
| jsonptr | 0.7.1 | MIT OR Apache-2.0 | https://github.com/chanced/jsonptr |
| keyboard-types | 0.8.3 | MIT OR Apache-2.0 | https://github.com/rust-windowing/keyboard-types |
| keyring | 4.2.0 | MIT OR Apache-2.0 | https://github.com/open-source-cooperative/keyring-rs |
| keyring-core | 1.0.1 | MIT OR Apache-2.0 | https://github.com/open-source-cooperative/keyring-core.git |
| lazy_static | 1.5.1 | MIT OR Apache-2.0 | https://github.com/rust-lang-nursery/lazy-static.rs |
| libappindicator | 0.9.0 | Apache-2.0 OR MIT | crates.io |
| libappindicator-sys | 0.9.0 | Apache-2.0 OR MIT | crates.io |
| libc | 0.2.191 | MIT OR Apache-2.0 | https://github.com/rust-lang/libc |
| libdbus-sys | 0.2.7 | Apache-2.0/MIT | https://github.com/diwic/dbus-rs |
| libloading | 0.7.4 | ISC | https://github.com/nagisa/rust_libloading/ |
| libredox | 0.1.25 | MIT | https://gitlab.redox-os.org/redox-os/libredox.git |
| linux-raw-sys | 0.12.1 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | https://github.com/sunfishcode/linux-raw-sys |
| litemap | 0.8.3 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| lock_api | 0.4.14 | MIT OR Apache-2.0 | https://github.com/Amanieu/parking_lot |
| log | 0.4.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/log |
| markup5ever | 0.39.0 | MIT OR Apache-2.0 | https://github.com/servo/html5ever |
| memchr | 2.8.3 | Unlicense OR MIT | https://github.com/BurntSushi/memchr |
| memoffset | 0.9.1 | MIT | https://github.com/Gilnaa/memoffset |
| mime | 0.3.17 | MIT OR Apache-2.0 | https://github.com/hyperium/mime |
| minimal-lexical | 0.2.1 | MIT/Apache-2.0 | https://github.com/Alexhuszagh/minimal-lexical |
| miniz_oxide | 0.8.9 | MIT OR Zlib OR Apache-2.0 | https://github.com/Frommi/miniz_oxide/tree/master/miniz_oxide |
| miniz_oxide | 0.9.1 | MIT OR Zlib OR Apache-2.0 | https://github.com/Frommi/miniz_oxide/tree/master/miniz_oxide |
| mio | 1.2.4 | MIT | https://github.com/tokio-rs/mio |
| muda | 0.20.0 | Apache-2.0 OR MIT | https://github.com/tauri-apps/muda |
| ndk | 0.9.0 | MIT OR Apache-2.0 | https://github.com/rust-mobile/ndk |
| ndk-context | 0.1.1 | MIT OR Apache-2.0 | https://github.com/rust-windowing/android-ndk-rs |
| ndk-sys | 0.6.0+11769913 | MIT OR Apache-2.0 | https://github.com/rust-mobile/ndk |
| new_debug_unreachable | 1.0.6 | MIT | https://github.com/mbrubeck/rust-debug-unreachable |
| nom | 7.1.3 | MIT | https://github.com/Geal/nom |
| num | 0.4.3 | MIT OR Apache-2.0 | https://github.com/rust-num/num |
| num_enum | 0.7.6 | BSD-3-Clause OR MIT OR Apache-2.0 | https://github.com/illicitonion/num_enum |
| num_enum_derive | 0.7.6 | BSD-3-Clause OR MIT OR Apache-2.0 | https://github.com/illicitonion/num_enum |
| num_threads | 0.1.8 | MIT OR Apache-2.0 | https://github.com/jhpratt/num_threads |
| num-bigint | 0.4.8 | MIT OR Apache-2.0 | https://github.com/rust-num/num-bigint |
| num-complex | 0.4.6 | MIT OR Apache-2.0 | https://github.com/rust-num/num-complex |
| num-conv | 0.2.2 | MIT OR Apache-2.0 | https://github.com/jhpratt/num-conv |
| num-integer | 0.1.47 | MIT OR Apache-2.0 | https://github.com/rust-num/num-integer |
| num-iter | 0.1.46 | MIT OR Apache-2.0 | https://github.com/rust-num/num-iter |
| num-rational | 0.4.2 | MIT OR Apache-2.0 | https://github.com/rust-num/num-rational |
| num-traits | 0.2.19 | MIT OR Apache-2.0 | https://github.com/rust-num/num-traits |
| objc2 | 0.6.5 | MIT | https://github.com/madsmtm/objc2 |
| objc2-app-kit | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| objc2-cloud-kit | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| objc2-core-data | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| objc2-core-foundation | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| objc2-core-graphics | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| objc2-core-image | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| objc2-core-location | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| objc2-core-text | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| objc2-encode | 4.1.0 | MIT | https://github.com/madsmtm/objc2 |
| objc2-exception-helper | 0.1.1 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| objc2-foundation | 0.3.2 | MIT | https://github.com/madsmtm/objc2 |
| objc2-io-surface | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| objc2-local-authentication | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| objc2-quartz-core | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| objc2-ui-kit | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| objc2-user-notifications | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| objc2-web-kit | 0.3.2 | Zlib OR Apache-2.0 OR MIT | https://github.com/madsmtm/objc2 |
| oid-registry | 0.8.1 | MIT OR Apache-2.0 | https://github.com/rusticata/oid-registry.git |
| once_cell | 1.21.4 | MIT OR Apache-2.0 | https://github.com/matklad/once_cell |
| open | 5.4.4 | MIT | https://github.com/Byron/open-rs |
| openssl-probe | 0.2.2 | MIT OR Apache-2.0 | https://github.com/rustls/openssl-probe |
| option-ext | 0.2.0 | MPL-2.0 | https://github.com/soc/option-ext.git |
| ordered-stream | 0.2.0 | MIT OR Apache-2.0 | https://github.com/danieldg/ordered-stream |
| pango | 0.18.3 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| pango-sys | 0.18.0 | MIT | https://github.com/gtk-rs/gtk-rs-core |
| parking | 2.2.1 | Apache-2.0 OR MIT | https://github.com/smol-rs/parking |
| parking_lot | 0.12.5 | MIT OR Apache-2.0 | https://github.com/Amanieu/parking_lot |
| parking_lot_core | 0.9.12 | MIT OR Apache-2.0 | https://github.com/Amanieu/parking_lot |
| percent-encoding | 2.3.2 | MIT OR Apache-2.0 | https://github.com/servo/rust-url/ |
| phf | 0.13.1 | MIT | https://github.com/rust-phf/rust-phf |
| phf_codegen | 0.13.1 | MIT | https://github.com/rust-phf/rust-phf |
| phf_generator | 0.13.1 | MIT | https://github.com/rust-phf/rust-phf |
| phf_macros | 0.13.1 | MIT | https://github.com/rust-phf/rust-phf |
| phf_shared | 0.13.1 | MIT | https://github.com/rust-phf/rust-phf |
| pin-project-lite | 0.2.17 | Apache-2.0 OR MIT | https://github.com/taiki-e/pin-project-lite |
| piper | 0.2.5 | MIT OR Apache-2.0 | https://github.com/smol-rs/piper |
| pkg-config | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/pkg-config-rs |
| plist | 1.10.1 | MIT | https://github.com/ebarnard/rust-plist/ |
| png | 0.17.16 | MIT OR Apache-2.0 | https://github.com/image-rs/image-png |
| png | 0.18.1 | MIT OR Apache-2.0 | https://github.com/image-rs/image-png |
| polling | 3.11.0 | Apache-2.0 OR MIT | https://github.com/smol-rs/polling |
| portable-atomic | 1.15.0 | Apache-2.0 OR MIT | https://github.com/taiki-e/portable-atomic |
| portable-atomic-util | 0.2.8 | Apache-2.0 OR MIT | https://github.com/taiki-e/portable-atomic-util |
| potential_utf | 0.1.6 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| powerfmt | 0.2.1 | MIT OR Apache-2.0 | https://github.com/jhpratt/powerfmt |
| precomputed-hash | 0.1.1 | MIT | https://github.com/emilio/precomputed-hash |
| proc-macro-crate | 1.3.1 | MIT OR Apache-2.0 | https://github.com/bkchr/proc-macro-crate |
| proc-macro-crate | 2.0.2 | MIT OR Apache-2.0 | https://github.com/bkchr/proc-macro-crate |
| proc-macro-crate | 3.5.0 | MIT OR Apache-2.0 | https://github.com/bkchr/proc-macro-crate |
| proc-macro-error | 1.0.4 | MIT OR Apache-2.0 | https://gitlab.com/CreepySkeleton/proc-macro-error |
| proc-macro-error-attr | 1.0.4 | MIT OR Apache-2.0 | https://gitlab.com/CreepySkeleton/proc-macro-error |
| proc-macro2 | 1.0.107 | MIT OR Apache-2.0 | https://github.com/dtolnay/proc-macro2 |
| quick-xml | 0.42.0 | MIT | https://github.com/tafia/quick-xml |
| quote | 1.0.47 | MIT OR Apache-2.0 | https://github.com/dtolnay/quote |
| r-efi | 5.3.0 | MIT OR Apache-2.0 OR LGPL-2.1-or-later | https://github.com/r-efi/r-efi |
| r-efi | 6.0.0 | MIT OR Apache-2.0 OR LGPL-2.1-or-later | https://github.com/r-efi/r-efi |
| raw-window-handle | 0.6.2 | MIT OR Apache-2.0 OR Zlib | https://github.com/rust-windowing/raw-window-handle |
| rcgen | 0.14.10 | MIT OR Apache-2.0 | https://github.com/rustls/rcgen |
| redox_syscall | 0.5.18 | MIT | https://gitlab.redox-os.org/redox-os/syscall |
| redox_users | 0.5.3 | MIT | https://gitlab.redox-os.org/redox-os/users |
| ref-cast | 1.0.27 | MIT OR Apache-2.0 | https://github.com/dtolnay/ref-cast |
| ref-cast-impl | 1.0.27 | MIT OR Apache-2.0 | https://github.com/dtolnay/ref-cast |
| regex | 1.13.1 | MIT OR Apache-2.0 | https://github.com/rust-lang/regex |
| regex-automata | 0.4.18 | MIT OR Apache-2.0 | https://github.com/rust-lang/regex |
| regex-syntax | 0.8.11 | MIT OR Apache-2.0 | https://github.com/rust-lang/regex |
| reqwest | 0.13.5 | MIT OR Apache-2.0 | https://github.com/seanmonstar/reqwest |
| rfd | 0.16.0 | MIT | https://github.com/PolyMeilex/rfd |
| ring | 0.17.14 | Apache-2.0 AND ISC | https://github.com/briansmith/ring |
| rustc_version | 0.4.1 | MIT OR Apache-2.0 | https://github.com/djc/rustc-version-rs |
| rustc-hash | 2.1.3 | Apache-2.0 OR MIT | https://github.com/rust-lang/rustc-hash |
| rusticata-macros | 4.1.0 | MIT/Apache-2.0 | https://github.com/rusticata/rusticata-macros.git |
| rustix | 1.1.5 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | https://github.com/bytecodealliance/rustix |
| rustls | 0.23.46 | Apache-2.0 OR ISC OR MIT | https://github.com/rustls/rustls |
| rustls-native-certs | 0.8.5 | Apache-2.0 OR ISC OR MIT | https://github.com/rustls/rustls-native-certs |
| rustls-pki-types | 1.16.0 | MIT OR Apache-2.0 | https://github.com/rustls/pki-types |
| rustls-webpki | 0.103.17 | ISC | https://github.com/rustls/webpki |
| rustversion | 1.0.23 | MIT OR Apache-2.0 | https://github.com/dtolnay/rustversion |
| same-file | 1.0.6 | Unlicense/MIT | https://github.com/BurntSushi/same-file |
| schannel | 0.1.30 | MIT | https://github.com/steffengy/schannel-rs |
| schemars | 0.8.22 | MIT | https://github.com/GREsau/schemars |
| schemars | 0.9.0 | MIT | https://github.com/GREsau/schemars |
| schemars | 1.2.3 | MIT | https://github.com/GREsau/schemars |
| schemars_derive | 0.8.22 | MIT | https://github.com/GREsau/schemars |
| scopeguard | 1.2.0 | MIT OR Apache-2.0 | https://github.com/bluss/scopeguard |
| secret-service | 5.2.0 | MIT OR Apache-2.0 | https://github.com/hwchen/secret-service-rs.git |
| security-framework | 3.7.0 | MIT OR Apache-2.0 | https://github.com/kornelski/rust-security-framework |
| security-framework-sys | 2.17.0 | MIT OR Apache-2.0 | https://github.com/kornelski/rust-security-framework |
| selectors | 0.38.0 | MPL-2.0 | https://github.com/servo/stylo |
| semver | 1.0.28 | MIT OR Apache-2.0 | https://github.com/dtolnay/semver |
| serde | 1.0.229 | MIT OR Apache-2.0 | https://github.com/serde-rs/serde |
| serde_core | 1.0.229 | MIT OR Apache-2.0 | https://github.com/serde-rs/serde |
| serde_derive | 1.0.229 | MIT OR Apache-2.0 | https://github.com/serde-rs/serde |
| serde_derive_internals | 0.29.1 | MIT OR Apache-2.0 | https://github.com/serde-rs/serde |
| serde_json | 1.0.154 | MIT OR Apache-2.0 | https://github.com/serde-rs/json |
| serde_repr | 0.1.21 | MIT OR Apache-2.0 | https://github.com/dtolnay/serde-repr |
| serde_spanned | 0.6.9 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| serde_spanned | 1.1.2 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| serde_with | 3.24.0 | MIT OR Apache-2.0 | https://github.com/jonasbb/serde_with/ |
| serde_with_macros | 3.24.0 | MIT OR Apache-2.0 | https://github.com/jonasbb/serde_with/ |
| serde-untagged | 0.1.9 | MIT OR Apache-2.0 | https://github.com/dtolnay/serde-untagged |
| serialize-to-javascript | 0.1.2 | MIT OR Apache-2.0 | https://github.com/chippers/serialize-to-javascript |
| serialize-to-javascript-impl | 0.1.2 | MIT OR Apache-2.0 | https://github.com/chippers/serialize-to-javascript |
| servo_arc | 0.4.3 | MIT OR Apache-2.0 | https://github.com/servo/stylo |
| sha2 | 0.10.9 | MIT OR Apache-2.0 | https://github.com/RustCrypto/hashes |
| sha2 | 0.11.1 | MIT OR Apache-2.0 | https://github.com/RustCrypto/hashes |
| shlex | 2.0.1 | MIT OR Apache-2.0 | https://github.com/comex/rust-shlex |
| signal-hook-registry | 1.4.8 | MIT OR Apache-2.0 | https://github.com/vorner/signal-hook |
| signature | 3.0.0 | Apache-2.0 OR MIT | https://github.com/RustCrypto/traits |
| simd-adler32 | 0.3.10 | MIT | https://github.com/mcountryman/simd-adler32 |
| siphasher | 1.0.4 | MIT OR Apache-2.0 | https://github.com/jedisct1/rust-siphash |
| slab | 0.4.12 | MIT | https://github.com/tokio-rs/slab |
| smallvec | 1.16.3 | MIT OR Apache-2.0 | https://github.com/servo/rust-smallvec |
| socket2 | 0.6.5 | MIT OR Apache-2.0 | https://github.com/rust-lang/socket2 |
| softbuffer | 0.4.8 | MIT OR Apache-2.0 | https://github.com/rust-windowing/softbuffer |
| soup3 | 0.5.0 | MIT | https://gitlab.gnome.org/World/Rust/soup3-rs |
| soup3-sys | 0.5.0 | MIT | https://gitlab.gnome.org/World/Rust/soup3-rs |
| stable_deref_trait | 1.2.1 | MIT OR Apache-2.0 | https://github.com/storyyeller/stable_deref_trait |
| static_assertions | 1.1.0 | MIT OR Apache-2.0 | https://github.com/nvzqz/static-assertions-rs |
| static_vcruntime | 3.0.0 | MIT OR Apache-2.0 OR Zlib | https://github.com/ChrisDenton/static_vcruntime |
| string_cache | 0.9.0 | MIT OR Apache-2.0 | https://github.com/servo/string-cache |
| string_cache_codegen | 0.6.1 | MIT OR Apache-2.0 | https://github.com/servo/string-cache |
| strsim | 0.11.1 | MIT | https://github.com/rapidfuzz/strsim-rs |
| subtle | 2.6.1 | BSD-3-Clause | https://github.com/dalek-cryptography/subtle |
| swift-rs | 1.0.9 | MIT OR Apache-2.0 | https://github.com/Brendonovich/swift-rs |
| syn | 1.0.109 | MIT OR Apache-2.0 | https://github.com/dtolnay/syn |
| syn | 2.0.119 | MIT OR Apache-2.0 | https://github.com/dtolnay/syn |
| syn | 3.0.9 | MIT OR Apache-2.0 | https://github.com/dtolnay/syn |
| sync_wrapper | 1.0.2 | Apache-2.0 | https://github.com/Actyx/sync_wrapper |
| synstructure | 0.13.2 | MIT | https://github.com/mystor/synstructure |
| synstructure | 0.14.0 | MIT | https://github.com/mystor/synstructure |
| system-deps | 6.2.2 | MIT OR Apache-2.0 | https://github.com/gdesmott/system-deps |
| tao | 0.37.1 | Apache-2.0 | https://github.com/tauri-apps/tao |
| tao-macros | 0.1.4 | MIT OR Apache-2.0 | https://github.com/tauri-apps/tao |
| target-lexicon | 0.12.16 | Apache-2.0 WITH LLVM-exception | https://github.com/bytecodealliance/target-lexicon |
| tauri | 2.12.4 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| tauri-build | 2.7.3 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| tauri-codegen | 2.7.3 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| tauri-macros | 2.7.3 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| tauri-plugin | 2.7.2 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| tauri-plugin-dialog | 2.8.3 | Apache-2.0 OR MIT | https://github.com/tauri-apps/plugins-workspace |
| tauri-plugin-fs | 2.7.1 | Apache-2.0 OR MIT | https://github.com/tauri-apps/plugins-workspace |
| tauri-plugin-log | 2.10.1 | Apache-2.0 OR MIT | https://github.com/tauri-apps/plugins-workspace |
| tauri-plugin-opener | 2.7.2 | Apache-2.0 OR MIT | https://github.com/tauri-apps/plugins-workspace |
| tauri-plugin-single-instance | 2.5.4 | Apache-2.0 OR MIT | https://github.com/tauri-apps/plugins-workspace |
| tauri-plugin-window-state | 2.5.0 | Apache-2.0 OR MIT | https://github.com/tauri-apps/plugins-workspace |
| tauri-runtime | 2.12.2 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| tauri-runtime-wry | 2.12.2 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| tauri-utils | 2.10.2 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| tauri-winres | 0.3.6 | MIT | https://github.com/tauri-apps/winres |
| tempfile | 3.27.0 | MIT OR Apache-2.0 | https://github.com/Stebalien/tempfile |
| tendril | 0.5.1 | MIT OR Apache-2.0 | https://github.com/servo/html5ever |
| thiserror | 1.0.69 | MIT OR Apache-2.0 | https://github.com/dtolnay/thiserror |
| thiserror | 2.0.21 | MIT OR Apache-2.0 | https://github.com/dtolnay/thiserror |
| thiserror-impl | 1.0.69 | MIT OR Apache-2.0 | https://github.com/dtolnay/thiserror |
| thiserror-impl | 2.0.21 | MIT OR Apache-2.0 | https://github.com/dtolnay/thiserror |
| time | 0.3.55 | MIT OR Apache-2.0 | https://github.com/time-rs/time |
| time-core | 0.1.9 | MIT OR Apache-2.0 | https://github.com/time-rs/time |
| time-macros | 0.2.32 | MIT OR Apache-2.0 | https://github.com/time-rs/time |
| tinystr | 0.8.4 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| tinyvec | 1.13.3 | Zlib OR Apache-2.0 OR MIT | https://github.com/Lokathor/tinyvec |
| tokio | 1.53.3 | MIT | https://github.com/tokio-rs/tokio |
| tokio-util | 0.7.20 | MIT | https://github.com/tokio-rs/tokio |
| toml | 0.8.2 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| toml | 1.1.8+spec-1.1.0 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| toml_datetime | 0.6.3 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| toml_datetime | 1.1.2+spec-1.1.0 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| toml_edit | 0.19.15 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| toml_edit | 0.20.2 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| toml_edit | 0.25.17+spec-1.1.0 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| toml_parser | 1.1.5+spec-1.1.0 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| toml_writer | 1.1.3+spec-1.1.0 | MIT OR Apache-2.0 | https://github.com/toml-rs/toml |
| tower | 0.5.3 | MIT | https://github.com/tower-rs/tower |
| tower-http | 0.6.11 | MIT | https://github.com/tower-rs/tower-http |
| tower-layer | 0.3.3 | MIT | https://github.com/tower-rs/tower |
| tower-service | 0.3.3 | MIT | https://github.com/tower-rs/tower |
| tracing | 0.1.44 | MIT | https://github.com/tokio-rs/tracing |
| tracing-attributes | 0.1.31 | MIT | https://github.com/tokio-rs/tracing |
| tracing-core | 0.1.36 | MIT | https://github.com/tokio-rs/tracing |
| tray-icon | 0.25.1 | MIT OR Apache-2.0 | https://github.com/tauri-apps/tray-icon |
| try-lock | 0.2.5 | MIT | https://github.com/seanmonstar/try-lock |
| typeid | 1.0.3 | MIT OR Apache-2.0 | https://github.com/dtolnay/typeid |
| typenum | 1.20.1 | MIT OR Apache-2.0 | https://github.com/paholg/typenum |
| uds_windows | 1.2.1 | MIT | https://github.com/haraldh/rust_uds_windows |
| unicode-ident | 1.0.27 | (MIT OR Apache-2.0) AND Unicode-3.0 | https://github.com/dtolnay/unicode-ident |
| unicode-segmentation | 1.13.3 | MIT OR Apache-2.0 | https://github.com/unicode-rs/unicode-segmentation |
| untrusted | 0.9.0 | ISC | https://github.com/briansmith/untrusted |
| ureq | 3.5.2 | MIT OR Apache-2.0 | https://github.com/algesten/ureq |
| ureq-proto | 0.7.1 | MIT OR Apache-2.0 | https://github.com/algesten/ureq-proto |
| url | 2.5.8 | MIT OR Apache-2.0 | https://github.com/servo/rust-url |
| urlpattern | 0.6.0 | MIT | https://github.com/denoland/rust-urlpattern |
| utf8_iter | 1.0.4 | Apache-2.0 OR MIT | https://github.com/hsivonen/utf8_iter |
| utf8-zero | 0.8.1 | MIT OR Apache-2.0 | https://github.com/algesten/utf8-zero |
| uuid | 1.28.0 | Apache-2.0 OR MIT | https://github.com/uuid-rs/uuid |
| version_check | 0.9.5 | MIT/Apache-2.0 | https://github.com/SergioBenitez/version_check |
| version-compare | 0.2.1 | MIT | https://gitlab.com/timvisee/version-compare |
| vswhom | 0.1.0 | MIT | https://github.com/nabijaczleweli/vswhom.rs |
| vswhom-sys | 0.1.3 | MIT | https://github.com/nabijaczleweli/vswhom-sys.rs |
| walkdir | 2.5.0 | Unlicense/MIT | https://github.com/BurntSushi/walkdir |
| want | 0.3.2 | MIT | https://github.com/seanmonstar/want |
| wasi | 0.11.1+wasi-snapshot-preview1 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | https://github.com/bytecodealliance/wasi |
| wasip2 | 1.0.4+wasi-0.2.12 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | https://github.com/bytecodealliance/wasi-rs |
| wasm-bindgen | 0.2.129 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen |
| wasm-bindgen-futures | 0.4.79 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/futures |
| wasm-bindgen-macro | 0.2.129 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/macro |
| wasm-bindgen-macro-support | 0.2.129 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen/tree/main/crates/macro-support |
| wasm-bindgen-shared | 0.2.129 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/shared |
| wasm-streams | 0.5.0 | MIT OR Apache-2.0 | https://github.com/MattiasBuelens/wasm-streams/ |
| web_atoms | 0.2.6 | MIT OR Apache-2.0 | https://github.com/servo/html5ever |
| web-sys | 0.3.106 | MIT OR Apache-2.0 | https://github.com/wasm-bindgen/wasm-bindgen/tree/master/crates/web-sys |
| web-time | 1.1.0 | MIT OR Apache-2.0 | https://github.com/daxpedda/web-time |
| webkit2gtk | 2.0.2 | MIT | https://github.com/tauri-apps/webkit2gtk-rs |
| webkit2gtk-sys | 2.0.2 | MIT | https://github.com/tauri-apps/webkit2gtk-rs |
| webview2-com | 0.39.1 | MIT | https://github.com/wravery/webview2-rs |
| webview2-com-macros | 0.8.1 | MIT | https://github.com/wravery/webview2-rs |
| webview2-com-sys | 0.39.1 | MIT | https://github.com/wravery/webview2-rs |
| winapi | 0.3.9 | MIT/Apache-2.0 | https://github.com/retep998/winapi-rs |
| winapi-i686-pc-windows-gnu | 0.4.0 | MIT/Apache-2.0 | https://github.com/retep998/winapi-rs |
| winapi-util | 0.1.11 | Unlicense OR MIT | https://github.com/BurntSushi/winapi-util |
| winapi-x86_64-pc-windows-gnu | 0.4.0 | MIT/Apache-2.0 | https://github.com/retep998/winapi-rs |
| window-vibrancy | 0.8.1 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri-plugin-vibrancy |
| windows | 0.62.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_aarch64_gnullvm | 0.42.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_aarch64_gnullvm | 0.52.6 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_aarch64_gnullvm | 0.53.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_aarch64_msvc | 0.42.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_aarch64_msvc | 0.52.6 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_aarch64_msvc | 0.53.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_i686_gnu | 0.42.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_i686_gnu | 0.52.6 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_i686_gnu | 0.53.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_i686_gnullvm | 0.52.6 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_i686_gnullvm | 0.53.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_i686_msvc | 0.42.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_i686_msvc | 0.52.6 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_i686_msvc | 0.53.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_x86_64_gnu | 0.42.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_x86_64_gnu | 0.52.6 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_x86_64_gnu | 0.53.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_x86_64_gnullvm | 0.42.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_x86_64_gnullvm | 0.52.6 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_x86_64_gnullvm | 0.53.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_x86_64_msvc | 0.42.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_x86_64_msvc | 0.52.6 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows_x86_64_msvc | 0.53.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows-collections | 0.3.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows-core | 0.62.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows-future | 0.3.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows-implement | 0.60.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows-interface | 0.59.3 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows-link | 0.2.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows-native-keyring-store | 1.1.0 | MIT OR Apache-2.0 | https://github.com/open-source-cooperative/windows-native-keyring-store.git |
| windows-numerics | 0.3.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows-result | 0.4.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows-strings | 0.5.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows-sys | 0.45.0 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows-sys | 0.52.0 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows-sys | 0.60.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows-sys | 0.61.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows-targets | 0.42.2 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows-targets | 0.52.6 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows-targets | 0.53.5 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows-threading | 0.2.1 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| windows-version | 0.1.7 | MIT OR Apache-2.0 | https://github.com/microsoft/windows-rs |
| winnow | 0.5.40 | MIT | https://github.com/winnow-rs/winnow |
| winnow | 1.0.4 | MIT | https://github.com/winnow-rs/winnow |
| winreg | 0.56.0 | MIT | https://github.com/gentoo90/winreg-rs |
| wit-bindgen | 0.57.1 | Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT | https://github.com/bytecodealliance/wit-bindgen |
| writeable | 0.6.4 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| wry | 0.57.0 | Apache-2.0 OR MIT | https://github.com/tauri-apps/wry |
| x11 | 2.21.0 | MIT | https://github.com/AltF02/x11-rs.git |
| x11-dl | 2.21.0 | MIT | https://github.com/AltF02/x11-rs.git |
| x509-parser | 0.18.1 | MIT OR Apache-2.0 | https://github.com/rusticata/x509-parser.git |
| yasna | 0.6.0 | MIT OR Apache-2.0 | https://github.com/qnighy/yasna.rs |
| yoke | 0.8.3 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| yoke-derive | 0.8.4 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| zbus | 5.19.0 | MIT | https://github.com/z-galaxy/zbus/ |
| zbus | 6.3.0 | MIT | https://github.com/z-galaxy/zbus/ |
| zbus_macros | 5.19.0 | MIT | https://github.com/z-galaxy/zbus/ |
| zbus_macros | 6.3.0 | MIT | https://github.com/z-galaxy/zbus/ |
| zbus_names | 4.3.5 | MIT | https://github.com/z-galaxy/zbus/ |
| zbus_polkit | 6.0.0 | MIT | https://github.com/z-galaxy/zbus_polkit/ |
| zbus_utils | 6.1.0 | MIT | https://github.com/z-galaxy/zbus/ |
| zbus-secret-service-keyring-store | 1.0.1 | MIT OR Apache-2.0 | https://github.com/open-source-cooperative/zbus-secret-service-keyring-store.git |
| zcheapstr | 1.1.0 | MIT | https://github.com/z-galaxy/zcheapstr/ |
| zerofrom | 0.1.8 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| zerofrom-derive | 0.1.8 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| zeroize | 1.9.2 | Apache-2.0 OR MIT | https://github.com/RustCrypto/utils |
| zerotrie | 0.2.5 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| zerovec | 0.11.8 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| zerovec-derive | 0.11.6 | Unicode-3.0 | https://github.com/unicode-org/icu4x |
| zip | 2.6.1 | MIT | https://github.com/zip-rs/zip2.git |
| zlib-rs | 0.6.8 | Zlib | https://github.com/trifectatechfoundation/zlib-rs |
| zmij | 1.0.23 | MIT | https://github.com/dtolnay/zmij |
| zopfli | 0.8.4 | Apache-2.0 | https://github.com/zopfli-rs/zopfli |
| zruntime | 0.2.3 | MIT | https://github.com/z-galaxy/zruntime |
| zvariant | 5.15.1 | MIT | https://github.com/z-galaxy/zbus/ |
| zvariant_derive | 5.15.1 | MIT | https://github.com/z-galaxy/zbus/ |
| zvariant_utils | 4.2.0 | MIT | https://github.com/z-galaxy/zbus/ |
<!-- rust-crates:end -->

## Oscail's own crates, and notes on two used directly

| Crate | Version | Licence | Source |
|---|---|---|---|
| oscail-format | 0.1.0 | MIT | shared/oscail-format (Oscail Office) |

`icu_normalizer` 2.3.0 (Unicode-3.0) is also used directly since 19 November 2026, with only its `compiled_data` feature, to put names in Unicode NFC before they are signed (`src-tauri/src/seal_key.rs`); it was already in the tree through `url` and `idna`.

`oscail-format` (Oscail's own, MIT, `shared/oscail-format`) is used directly since 29 November 2026 to open and save the project file (`src-tauri/src/project_file.rs`); it brought `zip`, `zopfli`, `arbitrary` and `derive_arbitrary` (the last two are listed by `cargo metadata` but not built: an optional part of `zip`).

### Field examples in the page (`source/web/examples/field-*.csv`, built by `tools/build-field-examples.mjs`)
Small real subsets of the data sets above, shown in the Help menu's example list; each names its source and licence on screen.

| Example | Credit: author, year, title | Licence | Record |
|---|---|---|---|
| Mice: tibia length and gastrocnemius weight, 40 of 1,219 CFW male mice | Parker CC, Gopalakrishnan S, Carbonetto P et al., 2017. Data from: Genome-wide association study of behavioral, physiological and gene expression traits in outbred CFW mice | CC0 1.0 | Zenodo 4940972, doi:10.5061/dryad.2rs41 |
| Flies: lifespan by sex and diet, 40 of 2,829 flies | Camilleri T-L, 2024. Sex-specific transgenerational effects of diet on offspring life history and physiology | CC0 1.0 | Zenodo 10836193, doi:10.5061/dryad.zkh1893h1 |
| People: age and systolic pressure, 40 of 41,474 adults (NHANES, US National Center for Health Statistics) | Patel CJ, Pho N, McDuffie M et al., 2016. Data from: A database of human exposomes and phenomes from the US National Health and Nutrition Examination Survey | CC0 1.0 | Zenodo 4998455, doi:10.5061/dryad.d5h62 |
| Sport: maximal voluntary contraction, caffeine and placebo, 16 people | Popesco T, Lanfranchi C, Place N, 2026. Dataset from paper entitled "Caffeine enhances soleus motoneuron output and preserves torque during repetitive wide-pulse high-frequency stimulation" | CC BY 4.0 | Zenodo 20510676, doi:10.5281/zenodo.20510676 |

## Trusted lists used as test data by the seal (`seal/test/fixtures/trust-lists/`, not in the page)
Kept unchanged, byte for byte (their signatures are checked in the tests). Terms read on the publishers' own pages on 18 November 2026.
| Data | Terms | Source and credit |
|---|---|---|
| EU list of trusted lists, `EU-lotl-2026-10-15.xml` (copied from Gloss) and `EU-lotl-2026-11-09.xml` (sequence 398) | CC BY 4.0, under the Commission's reuse policy (Commission Decision 2011/833/EU of 12 December 2011; https://commission.europa.eu/legal-notice_en: "content owned by the EU ... is licensed under the Creative Commons Attribution 4.0 International (CC BY 4.0) licence"). The list's own legal notice (https://ec.europa.eu/tools/lotl/eu-lotl-legalnotice.html) sets no other terms | © European Union, https://ec.europa.eu/tools/lotl/eu-lotl.xml. Unchanged |
| Spain's trusted list, `ES-2026-11-04.xml` (sequence 190, issued 4 November 2026, fetched 18 November 2026) | Spanish general conditions for reuse of public sector information (Ley 37/2007 and Real Decreto 1495/2011), as stated in the ministry's legal notice https://digital.gob.es/nota-legal (section "Condiciones generales de reutilización"; also datos.gob.es/aviso-legal): reuse for commercial and non-commercial purposes, including copying, distribution and modification; conditions: cite the source, give the date of last update, do not distort the meaning, do not suggest endorsement, keep the metadata. Attribution only, no share-alike or non-commercial term, so allowed (AGENTS.md rule 3) | "Origen de los datos: Ministerio para la Transformación Digital y de la Función Pública" (scheme operator named in the list: Ministerio de Asuntos Económicos y Transformación Digital), https://tsl.digital.gob.es/TSL.xml, last updated 4 November 2026. Unchanged. Not endorsed by the ministry |

## Engine: linear algebra (`engine/linalg`, faer 0.24.4 compiled to `tally_linalg.wasm`)
Source: `engine/linalg/LICENCES.md` (crate list from `cargo tree --target wasm32-unknown-unknown`, 18 November 2026) and `engine/linalg/LICENCES-0.24.md` (audit of all 62 crates in `Cargo.lock`). Dual licences are used under MIT (Zlib for none). Procedural-macro crates (proc-macro2, quote, syn, seq-macro, equator-macro, dyn-stack-macros) run at build time only.
| Crate | Version | Licence (as declared) |
|---|---|---|
| faer | 0.24.4 | MIT, with embedded MPL-2.0 and BSD-3-Clause code (table below) |
| faer-traits | 0.24.0 | MIT |
| gemm, gemm-c32, gemm-c64, gemm-common, gemm-f32, gemm-f64 | 0.19.0 | MIT |
| nano-gemm, nano-gemm-core, nano-gemm-c32, -c64, -f32, -f64 | 0.2.2 / 0.2.1 | MIT |
| pulp | 0.22.3 | MIT |
| pulp-wasm-simd-flag | 0.1.1 | MIT |
| dyn-stack, dyn-stack-macros | 0.13.2 / 0.1.3 | MIT |
| equator, equator-macro | 0.2.x and 0.6.0 | MIT |
| reborrow | 0.5.5 | MIT |
| qd | 0.8.0 | MIT |
| raw-cpuid | 11.6.0 | MIT |
| libm | 0.2.16 | MIT (also carries Sun, FreeBSD and Sibidanov notices) |
| bytemuck | 1.25.2 | Zlib OR Apache-2.0 OR MIT |
| bitflags | 2.13.2 | MIT OR Apache-2.0 |
| cfg-if | 1.0.5 | MIT OR Apache-2.0 |
| generativity | 1.2.1 | MIT OR Apache-2.0 |
| num-complex, num-traits | 0.4.6 / 0.2.19 | MIT OR Apache-2.0 |
| once_cell | 1.21.4 | MIT OR Apache-2.0 |
| paste | 1.0.15 | MIT OR Apache-2.0 |
| proc-macro2, quote, seq-macro, syn | 1.0.107 / 1.0.47 / 0.3.6 / 2.0.119 | MIT OR Apache-2.0, build time only |
| unicode-ident | 1.0.27 | (MIT OR Apache-2.0) AND Unicode-3.0 |

Code inside faer that is not MIT (all unmodified; faer is never patched):
| faer files | Licence | Notice file in the faer 0.24.4 package |
|---|---|---|
| `svd/bidiag_svd.rs`, `evd/tridiag_evd.rs` (ports of Eigen's divide and conquer SVD and tridiagonal eigensolver), compiled in | MPL-2.0 (unmodified use only, rule 3) | `COPYING.EIGEN.MPL2`; source at crates.io, faer 0.24.4 |
| LAPACK ports (Schur, pivoted QR, LLT, Jacobi, Hessenberg), compiled in | BSD-3-Clause: University of Tennessee, University of California Berkeley, University of Colorado Denver | `COPYING.LAPACK.BSD` |
| `sparse/linalg/amd.rs` (SuiteSparse AMD, Davis, Amestoy, Duff) | BSD-3-Clause | `COPYING.SUITE_SPARSE.AMD.BSD` |
| `sparse/linalg/colamd.rs` (SuiteSparse COLAMD, Davis) | BSD-3-Clause | `COPYING.SUITE_SPARSE.COLAMD.BSD` |

**Notice texts (copied 18 November 2026).** The four faer notice files and the licence files of the crates above are copied byte for byte, unedited, from the packages `cargo fetch` downloaded for `engine/linalg/Cargo.lock` (faer 0.24.4, gemm 0.19.0, pulp 0.22.3, equator 0.6.0, reborrow 0.5.5, dyn-stack 0.13.2, qd 0.8.0, libm 0.2.16, raw-cpuid 11.6.0, bytemuck 1.25.2, zerocopy 0.8.63, bitflags, cfg-if, generativity, num-traits, num-complex, once_cell, paste, unicode-ident, proc-macro2, quote, seq-macro, syn) into `engine/linalg/notices/`, one file per notice, named `<crate>-LICENSE...` or `COPYING...`. Sub-crates (gemm-c32, -c64, -f16, -f32, -f64, gemm-common) carry the same LICENSE file as gemm and are covered by `gemm-LICENSE`; equator-macro 0.6.0 by `equator-LICENSE`; dyn-stack-macros by `dyn-stack-LICENSE`; bytemuck_derive and zerocopy-derive by the bytemuck and zerocopy files. Packages with no licence file (nano-gemm and its sub-crates, pulp-wasm-simd-flag, equator 0.2.2, equator-macro 0.2.1): their `Cargo.toml` declares `license = "MIT"` by the same author as gemm and pulp, whose MIT text is stored. The Apache-2.0 halves of the dual-licensed crates are not stored: each is used under its MIT option (or, for bytemuck, MIT). Still to be shown in About before the engine ships in a release.

## Engine: distributions (`engine/distributions`, `tally_dist.wasm`, built with Emscripten)
Source: `engine/distributions/src/NOTICES.md` and `engine/distributions/results/compiled-headers.txt` (756 headers in the build).
| Part | Version | Licence | Notes |
|---|---|---|---|
| Boost.Math (130 headers, standalone, headers only) | 1.92.0 (tag `boost-1.92.0`, commit f12be76) | BSL-1.0 | Notice below; every one of the 130 headers carries the BSL notice. Holders: John Maddock, Paul A. Bristow, Matt Borland, Christopher Kormanyos, Nikhar Agrawal, Johan Rade, Bruno Lalande, Peter Dimov, Thomas Mang, Ryan Elandt (2005-2024). BSL-1.0 does not require the notice in machine-executable object code; it is listed anyway |
| Emscripten (compiler and system library glue) | 7.0.0 | MIT or NCSA (use MIT) | Notice text still to be copied from the Emscripten 7.0.0 `LICENSE`: no Emscripten installation on the cloud machine; copy it from an `emsdk` 7.0.0 install on Daniel's PC (not done) |
| libc++, compiler-rt, clang headers | LLVM, clang 24 | Apache-2.0 WITH LLVM-exception | No notice needed for object code |
| musl libc | as in Emscripten 7.0.0 | MIT | Public headers need no notice |
| dlmalloc, WASI `api.h` | as in Emscripten 7.0.0 | CC0 1.0 | None |

No Boost source is stored in the repository. Development only, never shipped: mpmath (BSD-3-Clause), SciPy (BSD-3-Clause), R (GPL; run as a separate program to print reference numbers, never linked, read or copied).

### Boost Software License 1.0, word for word from `engine/distributions/src/BOOST_LICENSE_1_0.txt`

```
Boost Software License - Version 1.0 - August 17th, 2003

Permission is hereby granted, free of charge, to any person or organization
obtaining a copy of the software and accompanying documentation covered by
this license (the "Software") to use, reproduce, display, distribute,
execute, and transmit the Software, and to prepare derivative works of the
Software, and to permit third-parties to whom the Software is furnished to
do so, all subject to the following:

The copyright notices in the Software and this entire statement, including
the above license grant, this restriction and the following disclaimer,
must be included in all copies of the Software, in whole or in part, and
all derivative works of the Software, unless such copies or derivative
works are solely in the form of machine-executable object code generated by
a source language processor.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE, TITLE AND NON-INFRINGEMENT. IN NO EVENT
SHALL THE COPYRIGHT HOLDERS OR ANYONE DISTRIBUTING THE SOFTWARE BE LIABLE
FOR ANY DAMAGES OR OTHER LIABILITY, WHETHER IN CONTRACT, TORT OR OTHERWISE,
ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
DEALINGS IN THE SOFTWARE.
```

## Seal: Ed25519 signature checks (`seal/vendor/noble-ed25519-3.2.0.mjs`, @noble/ed25519 3.2.0)
Vendored unchanged from the npm package `@noble/ed25519` 3.2.0 (`index.js`, renamed to `.mjs` only so Node reads it as a module; SHA-256 of the file a4f631d1876b5d9e43a86cd71194ca27b5e1451edf4ba4db9a418f40a475569a). Licence MIT (package.json and LICENSE, read 19 November 2026; allowed, AGENTS.md rule 3). Source: https://github.com/paulmillr/noble-ed25519. Used by `seal/keys.mjs` to check personal-key signatures (strict RFC 8032). The licence, word for word, is in `seal/vendor/noble-ed25519-LICENSE`:

```
The MIT License (MIT)

Copyright (c) 2019 Paul Miller (https://paulmillr.com)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the “Software”), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```
