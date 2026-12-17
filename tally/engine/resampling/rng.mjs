// Tally's seeded generator (TA-E-8): every bootstrap, permutation and Monte Carlo draw comes
// from here. Plain JavaScript, 32-bit integer arithmetic only (>>>, ^, <<, Math.imul), so the
// same seed gives the same draws in Node, a browser and Tauri's web views: no floating-point
// function whose last digit may differ between engines is used (no Math.log, sin, cos, pow).
//
// Algorithm (stated, so a result can be reproduced elsewhere):
//   generator  xoshiro128** 1.1 (Blackman and Vigna 2021, ACM Trans Math Softw 47:36; the
//              authors' reference code is public domain, this is written from the description):
//              out = rotl(s1 * 5, 7) * 9; t = s1 << 9; s2 ^= s0; s3 ^= s1; s1 ^= s2; s0 ^= s3;
//              s2 ^= t; s3 = rotl(s3, 11). Period 2^128 - 1.
//   seeding    the four state words are the first four outputs of SplitMix32 started at the
//              seed (a whole number 0 to 2^32 - 1): a += 0x9e3779b9; z = a ^ (a >>> 16);
//              z *= 0x21f0aaad; z ^= z >>> 15; z *= 0x735a2d97; z ^= z >>> 15.
//   streams    stream k is the seed's sequence after k jumps of 2^64 steps (the published jump
//              polynomial 0x8764000b, 0xf542d2d3, 0x6fa035c3, 0x77f2db5b), so streams of one
//              seed never overlap. The test checks the jump against the 2^64th power of the
//              step matrix over GF(2).
//   uniform    53 bits from two outputs: ((a >>> 5) * 2^26 + (b >>> 6)) / 2^53, in [0, 1).
//   integer    below(n): rejection on one output (x >= 2^32 - (2^32 mod n) is drawn again),
//              then x mod n: unbiased, n from 1 to 2^32.
//   shuffle    Fisher-Yates from the last place down, j = below(i + 1).
// No normal or other continuous deviates here yet (they need an inverse CDF whose rounding is
// fixed across engines; see NOTES.md, next tasks).

export const GENERATOR = 'xoshiro128** 1.1, SplitMix32 seeding';
const JUMP = [0x8764000b, 0xf542d2d3, 0x6fa035c3, 0x77f2db5b];
const TWO32 = 4294967296;

function bad(message) { throw new Error('resampling rng: ' + message); }

export function checkSeed(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed >= TWO32) bad('the seed must be a whole number from 0 to 4294967295');
  return seed;
}

function wrap(nextU32, describe) {
  const below = (n) => {
    if (!Number.isInteger(n) || n < 1 || n > TWO32) bad('below(n) needs a whole number from 1 to 2^32');
    const limit = TWO32 - (TWO32 % n);
    let x;
    do { x = nextU32(); } while (x >= limit);
    return x % n;
  };
  const uniform = () => {
    const a = nextU32() >>> 5, b = nextU32() >>> 6;
    return (a * 67108864 + b) / 9007199254740992;
  };
  const shuffle = (array) => {
    for (let i = array.length - 1; i > 0; i--) {
      const j = below(i + 1), t = array[i];
      array[i] = array[j]; array[j] = t;
    }
    return array;
  };
  return { nextU32, below, uniform, shuffle, ...describe };
}

/** createRng(seed, stream = 0) -> { nextU32, below(n), uniform, shuffle(array), seed, stream, generator, state() }. */
export function createRng(seed, stream = 0) {
  checkSeed(seed);
  if (!Number.isInteger(stream) || stream < 0 || stream > 65535) bad('the stream must be a whole number from 0 to 65535');
  let a = seed | 0;
  const split = () => {
    a = (a + 0x9e3779b9) | 0;
    let z = a ^ (a >>> 16);
    z = Math.imul(z, 0x21f0aaad); z ^= z >>> 15;
    z = Math.imul(z, 0x735a2d97); z ^= z >>> 15;
    return z >>> 0;
  };
  let s0 = split(), s1 = split(), s2 = split(), s3 = split();
  const nextU32 = () => {
    const m = Math.imul(s1, 5);
    const out = Math.imul((m << 7) | (m >>> 25), 9) >>> 0;
    const t = s1 << 9;
    s2 ^= s0; s3 ^= s1; s1 ^= s2; s0 ^= s3; s2 ^= t;
    s3 = (s3 << 11) | (s3 >>> 21);
    return out;
  };
  const jump = () => {
    let j0 = 0, j1 = 0, j2 = 0, j3 = 0;
    for (const word of JUMP) {
      for (let b = 0; b < 32; b++) {
        if (word & (1 << b)) { j0 ^= s0; j1 ^= s1; j2 ^= s2; j3 ^= s3; }
        nextU32();
      }
    }
    s0 = j0; s1 = j1; s2 = j2; s3 = j3;
  };
  for (let k = 0; k < stream; k++) jump();
  return wrap(nextU32, {
    seed, stream, generator: GENERATOR,
    state: () => [s0 >>> 0, s1 >>> 0, s2 >>> 0, s3 >>> 0],
    /** For tests only: sets the four state words. */
    setState: (w) => { s0 = w[0] | 0; s1 = w[1] | 0; s2 = w[2] | 0; s3 = w[3] | 0; },
    jump,
  });
}

// The index rule written into the stored reference case G8.sem.1 (and nothing else):
// s <- (1664525 s + 1013904223) mod 2^32 from s = seed; index = floor(n s / 2^32).
// Kept so that case's resamples can be reproduced; not for new work (a 32-bit linear
// congruential generator has a short period and weak low bits).
export const LCG_GENERATOR = 'LCG 1664525, 1013904223, mod 2^32 (reference case G8.sem.1 only)';
export function createLcg32(seed) {
  checkSeed(seed);
  let s = seed >>> 0;
  const nextU32 = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s; };
  const rng = wrap(nextU32, { seed, stream: 0, generator: LCG_GENERATOR });
  rng.below = (n) => {
    if (!Number.isInteger(n) || n < 1 || n > 2097152) bad('this rule needs n from 1 to 2^21'); // n * s stays exact below 2^53
    return Math.floor((n * nextU32()) / TWO32);
  };
  return rng;
}
