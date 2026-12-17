// Prints the permutations Tally uses, 1-based, one per line (for make_r_distance.R).
// node perms-cli.mjs <n> <B> <seed> [strata as comma-separated labels]
import { permutations } from '../distance-tests.mjs';
const [n, B, seed, strata] = process.argv.slice(2);
const P = permutations(Number(n), Number(B), Number(seed), strata ? strata.split(',') : null);
process.stdout.write(P.map(p => Array.from(p, v => v + 1).join(' ')).join('\n') + '\n');
