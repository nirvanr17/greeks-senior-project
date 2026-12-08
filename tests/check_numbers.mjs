// Compares assets/greeks.js with values produced by the paper's Python script.
// Run from the repository root:  node tests/check_numbers.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const G = require("../assets/greeks.js");
const ref = JSON.parse(readFileSync(new URL("./reference.json", import.meta.url)));
const taus = { long: G.TAU, half: 0.5, short: G.TAU_SHORT };
let worst = 0, failures = 0;
function check(label, got, want, tol = 1e-9) {
  const err = Math.abs(got - want);
  worst = Math.max(worst, err);
  if (err > tol) { failures++; console.log(`FAIL ${label}: js=${got} py=${want} err=${err}`); }
}
for (const p of ref.points) {
  const t = taus[p.tau];
  check(`price ${p.tau} ${p.x}`, G.price(p.x, t), p.price);
  check(`delta ${p.tau} ${p.x}`, G.delta(p.x, t), p.delta);
  check(`gamma ${p.tau} ${p.x}`, G.gamma(p.x, t), p.gamma);
  check(`theta ${p.tau} ${p.x}`, G.thetaCourse(p.x, t), p.theta);
}
for (const k of ["long", "short"]) {
  check(`american ${k}`, G.crr(G.S0, taus[k], 200, true), ref.american_200[k]);
  check(`european lattice ${k}`, G.crr(G.S0, taus[k], 200, false), ref.european_200[k]);
}
check("call price", G.price(G.S0, G.TAU, "call"), ref.call_long.price);
check("call delta", G.delta(G.S0, G.TAU, "call"), ref.call_long.delta);
check("call theta", G.thetaCourse(G.S0, G.TAU, "call"), ref.call_long.theta);
console.log(`${failures === 0 ? "OK" : "FAILED"}: largest absolute difference ${worst.toExponential(2)}`);
process.exit(failures === 0 ? 0 : 1);
