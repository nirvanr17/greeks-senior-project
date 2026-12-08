/*
 * Black–Scholes–Merton formulas for the COST $1,000 put, ported line for line
 * from downloads/costco_greeks.py (the v3 script that accompanies the paper).
 *
 * Inputs are the values retained from the FIN 450 case study (Dec 1, 2026).
 * They are not live market data and are not independently authenticated.
 * Theta uses the paper's course convention: Theta = -u_t = u_tau, per year.
 */
(function (root) {
  "use strict";

  const S0 = 1073.06;
  const K = 1000.0;
  const TAU = 416 / 365;       // January 21, 2028 contract
  const TAU_SHORT = 45 / 365;  // illustrative 45-day contract (Jan 15, 2027)
  const R = 0.045686;
  const Q = 0.00548;
  const SIG = 0.2029;          // Yahoo Finance implied vol, retained input
  const BID = 55.2;
  const ASK = 57.6;

  // Standard normal density.
  function pdf(z) {
    return Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
  }

  // Standard normal CDF, Hart (1968) double-precision algorithm
  // (as published by G. West, "Better approximations to cumulative normal
  // functions"). Absolute error is below 1e-14, far below the rounding used
  // anywhere on this page.
  function cdf(x) {
    const a = Math.abs(x);
    let c;
    if (a > 37) {
      c = 0;
    } else {
      const e = Math.exp(-a * a / 2);
      if (a < 7.07106781186547) {
        let b = 3.52624965998911e-2 * a + 0.700383064443688;
        b = b * a + 6.37396220353165;
        b = b * a + 33.912866078383;
        b = b * a + 112.079291497871;
        b = b * a + 221.213596169931;
        b = b * a + 220.206867912376;
        c = e * b;
        b = 8.83883476483184e-2 * a + 1.75566716318264;
        b = b * a + 16.064177579207;
        b = b * a + 86.7807322029461;
        b = b * a + 296.564248779674;
        b = b * a + 637.333633378831;
        b = b * a + 793.826512519948;
        b = b * a + 440.413735824752;
        c = c / b;
      } else {
        let b = a + 0.65;
        b = a + 4 / b;
        b = a + 3 / b;
        b = a + 2 / b;
        b = a + 1 / b;
        c = e / b / 2.506628274631;
      }
    }
    return x > 0 ? 1 - c : c;
  }

  function d12(x, tau, s = SIG, r = R, q = Q) {
    if (!(x > 0) || !(tau > 0) || !(s > 0)) {
      throw new Error("x, tau, and volatility must be positive");
    }
    const d1 = (Math.log(x / K) + (r - q + 0.5 * s * s) * tau) / (s * Math.sqrt(tau));
    return [d1, d1 - s * Math.sqrt(tau)];
  }

  function price(x, tau, kind = "put", s = SIG, r = R, q = Q) {
    const [d1, d2] = d12(x, tau, s, r, q);
    const dq = Math.exp(-q * tau);
    const dr = Math.exp(-r * tau);
    if (kind === "call") return x * dq * cdf(d1) - K * dr * cdf(d2);
    return K * dr * cdf(-d2) - x * dq * cdf(-d1);
  }

  function delta(x, tau, kind = "put", s = SIG, r = R, q = Q) {
    const [d1] = d12(x, tau, s, r, q);
    const dq = Math.exp(-q * tau);
    if (kind === "call") return dq * cdf(d1);
    return -dq * cdf(-d1);
  }

  function gamma(x, tau, s = SIG, r = R, q = Q) {
    const [d1] = d12(x, tau, s, r, q);
    return Math.exp(-q * tau) * pdf(d1) / (x * s * Math.sqrt(tau));
  }

  // Course convention: Theta = -u_t = u_tau, per year.
  function thetaCourse(x, tau, kind = "put", s = SIG, r = R, q = Q) {
    const [d1, d2] = d12(x, tau, s, r, q);
    const dq = Math.exp(-q * tau);
    const dr = Math.exp(-r * tau);
    const base = x * dq * pdf(d1) * s / (2 * Math.sqrt(tau));
    if (kind === "call") return base + r * K * dr * cdf(d2) - q * x * dq * cdf(d1);
    return base - r * K * dr * cdf(-d2) + q * x * dq * cdf(-d1);
  }

  // Cox–Ross–Rubinstein put lattice with a continuous dividend yield.
  function crr(x, tau, steps = 200, american = false, s = SIG, r = R, q = Q) {
    const dt = tau / steps;
    const up = Math.exp(s * Math.sqrt(dt));
    const down = 1 / up;
    const prob = (Math.exp((r - q) * dt) - down) / (up - down);
    const disc = Math.exp(-r * dt);
    let values = new Float64Array(steps + 1);
    for (let j = 0; j <= steps; j++) {
      values[j] = Math.max(K - x * Math.pow(up, j) * Math.pow(down, steps - j), 0);
    }
    for (let n = steps - 1; n >= 0; n--) {
      for (let j = 0; j <= n; j++) {
        let v = disc * (prob * values[j + 1] + (1 - prob) * values[j]);
        if (american) {
          const ex = Math.max(K - x * Math.pow(up, j) * Math.pow(down, n - j), 0);
          if (ex > v) v = ex;
        }
        values[j] = v;
      }
    }
    return values[0];
  }

  // Stock price where Gamma peaks: x = K exp[-(r - q + 1.5 sigma^2) tau].
  function gammaPeak(tau, s = SIG, r = R, q = Q) {
    return K * Math.exp(-(r - q + 1.5 * s * s) * tau);
  }

  // Stock price where course Theta changes sign (bisection on [700, 1000]).
  function thetaZero(tau) {
    let lo = 700, hi = 1000;
    let flo = thetaCourse(lo, tau);
    for (let i = 0; i < 200; i++) {
      const mid = 0.5 * (lo + hi);
      const fm = thetaCourse(mid, tau);
      if ((fm < 0) === (flo < 0)) { lo = mid; flo = fm; } else { hi = mid; }
    }
    return 0.5 * (lo + hi);
  }

  const api = {
    S0, K, TAU, TAU_SHORT, R, Q, SIG, BID, ASK,
    pdf, cdf, d12, price, delta, gamma, thetaCourse, crr, gammaPeak, thetaZero,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Greeks = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
