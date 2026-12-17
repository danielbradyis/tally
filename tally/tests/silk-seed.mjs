// The silkworm diets project that every new Tally used to start with (project.js seed(), removed 2 Dec 2026 on Daniel's
// words, raw/2026-12-02-daniel-sure-not-done-before-trial-data-labelled-what-can-start-now-split-jobs-session_01UZiJVAZ31SkDs1S9pcysqa.txt:
// nothing sits in a trialer's projects). Page tests that walk that study put it into storage first, only when nothing is stored.
export const SILK_STORE = { v: 1, folders: [{ id: 'f-diets', name: 'Diet studies', open: true }],
  projects: [{ id: 'p-silk', folder: 'f-diets', name: 'Silkworm diets', title: 'Diets and silk productivity', example: 'silkdiets', plan: { answers: {}, sealed: null }, sheet: null, result: null, at: 1764000000000 }] };
export const silkScript = store => { if (!localStorage.getItem('tally.projects')) localStorage.setItem('tally.projects', JSON.stringify(store)); };
export const seedSilk = page => page.addInitScript(silkScript, SILK_STORE);
// The same project put into the loaded store after the page is up (as the old in-memory first start did, before any
// save moves it to the experiments form): for tests that need no experiment marker and an unsaved start.
export const seedSilkLive = async page => {
  await page.waitForFunction(() => window.TallyProjects && window.TallyShell && window.TallyProjects.load());
  await page.evaluate(store => { const st = window.TallyProjects.load(); if (!st.projects.length) { st.folders.push(...store.folders); st.projects.push(...store.projects); } window.TallyShell.home(); }, SILK_STORE);
};
