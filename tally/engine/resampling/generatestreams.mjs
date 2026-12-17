// The streams of the simulated data generators, catalogue 26.5 (review of 26 Nov 2026, finding 8). MIT, Copyright (c)
// 2026 Daniel Brady. Every generator draws from its own block of streams of rng.mjs, so one seed used in two generators
// gives unrelated values:
//   generate (stream 0 unless given) and generateGroups (one stream per group)   0 to 999
//   generateCorrelated          1000 + variable                        (at most 50)
//   generateCorrelatedBinary    1100 + variable                        (at most 50)
//   generateSurvival            2000 + 2 x group (+ 1 for censoring)   (at most 1000 groups)
//   generateRepeated            4000 + 2 x group (+ 1 for the errors)  (at most 1000 groups)
//   generateNested              6000 + group x levels + level          (at most 1000 groups of 5 levels)
// A call of generate with a stream of 1000 or more can meet one of these blocks.
// The blocks start low because rng.mjs reaches stream k by k jumps (128 steps each): streamWalker makes the first
// stream once and then steps from one stream to the next by one jump, so 1000 groups cost 2000 jumps, not 2000 x 3000.
// It returns the same generators as createRng(seed, first), createRng(seed, first + 1), ... (tested).
import { createRng } from './rng.mjs';

export const STREAM_BASE_CORRELATED = 1000, STREAM_BASE_BINARY = 1100, STREAM_BASE_SURVIVAL = 2000, STREAM_BASE_REPEATED = 4000, STREAM_BASE_NESTED = 6000;

/** streamWalker(seed, first) -> next(): the generator of stream first, then first + 1, and so on, each call one stream on. */
export function streamWalker(seed, first) {
  const cursor = createRng(seed, first);   // never drawn from: it only marks the start of the next stream
  return () => {
    const rng = createRng(seed, 0);
    rng.setState(cursor.state());
    cursor.jump();
    return rng;
  };
}
