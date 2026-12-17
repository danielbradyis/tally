// Timing guards scaled to machine speed. A guard allows `limit` ms on the reference machine; on a slower (or busier)
// machine the limit grows by the ratio of a fixed calibration loop, run right after the work being timed. A real
// slowdown of the code (2 to 3 times) still fails; a slow container does not. Nothing numerical depends on this.
export const REF_MS = 30; // best-of-3 time of calibrate() on the machine the limits were set on
function loop() {
  let s = 0;
  for (let i = 1; i < 3e6; i++) s += Math.log(i) * Math.exp(-1 / i) + Math.sqrt(i % 97);
  return s;
}
export function calibrate() {
  let best = Infinity, sink = 0;
  for (let k = 0; k < 3; k++) { const t = performance.now(); sink += loop(); best = Math.min(best, performance.now() - t); }
  if (sink === 0.5) console.log(sink); // keep the loop live
  return best;
}
// Limit in ms for this machine right now (never below `limit`).
export function scaled(limit) { return limit * Math.max(1, calibrate() / REF_MS); }
// assertion helper: elapsed ms against the scaled limit, with a message that shows both
export function within(assert, elapsed, limit, label = '') {
  const lim = scaled(limit);
  assert.ok(elapsed < lim, `${label} ${elapsed.toFixed(0)} ms against ${lim.toFixed(0)} ms (${limit} ms on the reference machine)`);
}

// CPU-time guards. The wall clock counts the time this process waits for a core, so a busy machine (the whole engine
// suite runs many test files at once) made a correct run look slow, even after scaling by a calibration run that met
// a different load (22 and 30 Nov 2026: 5938 ms against 5881 ms). The CPU time of this process (user plus system)
// does not count waiting, so a slow code path still fails and a busy machine does not. Calibration is in CPU time too.
export function cpuNow() { const u = process.cpuUsage(); return (u.user + u.system) / 1000; }
function calibrateCpu() {
  let best = Infinity, sink = 0;
  for (let k = 0; k < 3; k++) { const t = cpuNow(); sink += loop(); best = Math.min(best, cpuNow() - t); }
  if (sink === 0.5) console.log(sink);
  return best;
}
// Limit in ms of CPU time (never below `limit`).
export function scaledCpu(limit) { return limit * Math.max(1, calibrateCpu() / REF_MS); }
// elapsed = cpuNow() - start
export function withinCpu(assert, elapsed, limit, label = '') {
  const lim = scaledCpu(limit);
  assert.ok(elapsed < lim, `${label} ${elapsed.toFixed(0)} ms of CPU time against ${lim.toFixed(0)} ms (${limit} ms on the reference machine)`);
}
