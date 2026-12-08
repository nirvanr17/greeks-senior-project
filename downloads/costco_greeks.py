"""Reproduce the Costco calculations and seven figures in the senior paper.

Run: python costco_greeks.py --outdir costco_results
Dependencies: numpy, scipy, matplotlib (Python 3.10 or newer).
Outputs: five CSV tables, diagnostics.json, and seven PNG/PDF figure pairs.

Inputs are transcribed from the author's FIN 450 draft, dated December 1,
2026. This script does not download or independently authenticate historical
quotes. SIG = 20.29% is the implied volatility Yahoo Finance reported for this put,
retained as a model input; it is not calibrated to the stated midpoint. The 45-day comparison is hypothetical.
Prices and Greeks are per share; a standard contract represents 100 shares.
Theta uses the paper's convention: Theta = -u_t = u_tau, per year.
"""

import argparse
import csv
import json
from pathlib import Path

import numpy as np
from scipy.optimize import brentq
from scipy.stats import norm

S0, K = 1073.06, 1000.0
TAU, TAU_SHORT = 416 / 365, 45 / 365
R, Q, SIG = 0.045686, 0.005480, 0.2029
BID, ASK, MULT = 55.20, 57.60, 100


def d12(x, tau, s=SIG, r=R, q=Q):
    """Black-Scholes-Merton arguments for positive x, tau, and volatility."""
    x = np.asarray(x, dtype=float)
    if np.any(x <= 0) or tau <= 0 or s <= 0:
        raise ValueError("x, tau, and volatility must be positive")
    d1 = (np.log(x / K) + (r - q + 0.5 * s * s) * tau) / (s * np.sqrt(tau))
    return d1, d1 - s * np.sqrt(tau)


def price(x, tau, kind="put", s=SIG, r=R, q=Q):
    d1, d2 = d12(x, tau, s, r, q)
    dq, dr = np.exp(-q * tau), np.exp(-r * tau)
    if kind == "call":
        return x * dq * norm.cdf(d1) - K * dr * norm.cdf(d2)
    if kind != "put":
        raise ValueError("kind must be 'put' or 'call'")
    return K * dr * norm.cdf(-d2) - x * dq * norm.cdf(-d1)


def delta(x, tau, kind="put", s=SIG, r=R, q=Q):
    d1, _ = d12(x, tau, s, r, q)
    dq = np.exp(-q * tau)
    if kind == "call":
        return dq * norm.cdf(d1)
    if kind != "put":
        raise ValueError("kind must be 'put' or 'call'")
    return -dq * norm.cdf(-d1)


def gamma(x, tau, s=SIG, r=R, q=Q):
    d1, _ = d12(x, tau, s, r, q)
    return np.exp(-q * tau) * norm.pdf(d1) / (x * s * np.sqrt(tau))


def theta_course(x, tau, kind="put", s=SIG, r=R, q=Q):
    d1, d2 = d12(x, tau, s, r, q)
    dq, dr = np.exp(-q * tau), np.exp(-r * tau)
    base = x * dq * norm.pdf(d1) * s / (2 * np.sqrt(tau))
    if kind == "call":
        return base + r * K * dr * norm.cdf(d2) - q * x * dq * norm.cdf(d1)
    if kind != "put":
        raise ValueError("kind must be 'put' or 'call'")
    return base - r * K * dr * norm.cdf(-d2) + q * x * dq * norm.cdf(-d1)


def crr(x, tau, steps=200, american=False, s=SIG, r=R, q=Q):
    """CRR put lattice with a continuous dividend yield and constant inputs."""
    if tau <= 0 or s <= 0 or x <= 0 or steps < 1:
        raise ValueError("positive x, tau, volatility, and steps are required")
    dt = tau / steps
    up = np.exp(s * np.sqrt(dt))
    down = 1 / up
    prob = (np.exp((r - q) * dt) - down) / (up - down)
    if not 0 <= prob <= 1:
        raise ValueError("invalid lattice probability; increase steps")
    j = np.arange(steps + 1)
    values = np.maximum(K - x * up**j * down**(steps - j), 0)
    discount = np.exp(-r * dt)
    for n in range(steps - 1, -1, -1):
        values = discount * (prob * values[1:] + (1 - prob) * values[:-1])
        if american:
            j = np.arange(n + 1)
            exercise = np.maximum(K - x * up**j * down**(n - j), 0)
            values = np.maximum(values, exercise)
    return float(values[0])


def finite_differences(x, tau, h):
    u = price(x, tau)
    plus, minus = price(x + h, tau), price(x - h, tau)
    return (plus - minus) / (2 * h), (plus - 2 * u + minus) / h**2


def write_csv(path, header, rows):
    with path.open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow(header)
        writer.writerows(rows)


def tables_and_checks(out):
    u, D, G, Th = price(S0, TAU), delta(S0, TAU), gamma(S0, TAU), theta_course(S0, TAU)
    write_csv(out / "table1_inputs.csv", ["input", "symbol", "value", "basis"], [
        ["Stock price", "x", S0, "Reported FIN 450 / Yahoo snapshot, Dec 1 2026"],
        ["Strike", "K", K, "Reported contract terms"],
        ["Maturity in years", "tau", TAU, "416 / 365"],
        ["Continuous risk-free rate", "r", R, "Interpolated Treasury input; rounded"],
        ["Continuous dividend-yield approximation", "q", Q, "5.88 / 1073.06; rounded"],
        ["Reported implied volatility (Yahoo)", "sigma", SIG, "Retained input; not calibrated to midpoint"],
        ["Reported bid", "", BID, "Historical snapshot not independently authenticated"],
        ["Reported ask", "", ASK, "Historical snapshot not independently authenticated"],
    ])
    write_csv(out / "table2_greeks.csv", ["quantity", "European put", "European call"], [
        ["Price", u, price(S0, TAU, "call")],
        ["Delta", D, delta(S0, TAU, "call")],
        ["Gamma", G, G],
        ["Course Theta per year", Th, theta_course(S0, TAU, "call")],
        ["Course Theta per day", Th / 365, theta_course(S0, TAU, "call") / 365],
        ["Market Theta per day", -Th / 365, -theta_course(S0, TAU, "call") / 365],
    ])
    # The dollar standard-deviation proxy is S * sigma * sqrt(1/12),
    # a first-order conversion from monthly log-return volatility.
    sd = S0 * SIG / np.sqrt(12)
    moves = [("-10%", -.1*S0), ("-5%", -.05*S0), ("-1 s.d.", -sd),
             ("+1 s.d.", sd), ("+5%", .05*S0), ("+10%", .1*S0)]
    rows = []
    for label, h in moves:
        exact = price(S0 + h, TAU) - u
        linear = D * h
        quadratic = linear + .5 * G * h*h
        rows.append([label, h, exact, linear, linear-exact, quadratic, quadratic-exact])
        assert linear <= exact + 1e-10, "Convexity lower bound failed"
    write_csv(out / "table3_taylor.csv", ["move", "h", "exact change", "linear", "linear error", "quadratic", "quadratic error"], rows)
    rows = []
    for h in [10, 1, .1]:
        df, gf = finite_differences(S0, TAU, h)
        rows.append([h, df, df-D, gf, gf-G])
    write_csv(out / "table4_finite_differences.csv", ["h", "Delta FD", "Delta error", "Gamma FD", "Gamma error"], rows)
    def maturity_values(t):
        return [price(S0,t), delta(S0,t), gamma(S0,t), gamma(K,t),
                K*np.exp(-(R-Q+1.5*SIG**2)*t), theta_course(S0,t)/365,
                100*theta_course(S0,t)/365/price(S0,t), theta_course(K,t)/365,
                crr(S0,t,american=True)]
    labels = ["Price", "Delta", "Gamma at spot", "Gamma at strike", "Gamma peak stock price",
              "Course Theta per day", "Daily Theta percent of price", "Course Theta per day at strike", "American CRR value (200 steps)"]
    long, short = maturity_values(TAU), maturity_values(TAU_SHORT)
    write_csv(out / "table5_maturities.csv", ["quantity", "Jan 2028 model", "illustrative 45-day model", "short / long"],
              [[n,a,b,b/a] for n,a,b in zip(labels,long,short)])
    residuals = {}
    for tau in [TAU, TAU_SHORT]:
        for kind in ["put", "call"]:
            residual = (.5*SIG**2*S0**2*gamma(S0,tau) + (R-Q)*S0*delta(S0,tau,kind)
                        - R*price(S0,tau,kind) - theta_course(S0,tau,kind))
            residuals[f"{kind}_{tau:.8f}"] = float(residual)
            assert abs(residual) < 1e-10, "PDE identity failed"
        parity = price(S0,tau,"call")-price(S0,tau) - (S0*np.exp(-Q*tau)-K*np.exp(-R*tau))
        assert abs(parity) < 1e-10, "Put-call parity failed"
        assert crr(S0,tau,american=True) >= crr(S0,tau)-1e-10
    h = -.01*S0
    rate = .0461 + (TAU-1)*(.0469-.0461)
    diagnostics = {
        "source_limit": "Inputs transcribed from draft; historical quotes not independently authenticated.",
        "European_midpoint_calibrated_volatility": brentq(lambda s: price(S0,TAU,s=s)-(BID+ASK)/2,.1,.5),
        "American_200_step_midpoint_calibrated_volatility": brentq(lambda s: crr(S0,TAU,s=s,american=True)-(BID+ASK)/2,.1,.5),
        "continuous_rate_from_semiannual_interpolated_yield": 2*np.log1p(rate/2),
        "monthly_dollar_sd_proxy": sd,
        "PDE_residuals": residuals,
        "one_percent_down_one_day_approx": D*h+.5*G*h*h-Th/365,
        "one_percent_down_one_day_exact": price(S0+h,TAU-1/365)-u,
        "one_day_exact_change": price(S0,TAU-1/365)-u,
        "annual_theta_central_difference_error": (price(S0,TAU+1/365)-price(S0,TAU-1/365))/(2/365)-Th,
        "theta_zero_stock_prices": [brentq(lambda x: theta_course(x,t),700,1000) for t in [TAU,TAU_SHORT]],
        "lattice_convergence": [{"steps":n,"European":crr(S0,TAU,n),"American":crr(S0,TAU,n,True)} for n in [100,200,400,800]],
        "early_exercise_premia_200_step": [crr(S0,t,american=True)-crr(S0,t) for t in [TAU,TAU_SHORT]],
    }
    (out / "diagnostics.json").write_text(json.dumps(diagnostics, indent=2), encoding="utf-8")
    return diagnostics


def figures(out):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    plt.rcParams.update({"font.family":"serif", "font.size":11, "axes.spines.top":False,
                         "axes.spines.right":False, "axes.grid":True, "grid.alpha":.25,
                         "savefig.dpi":200})
    x = np.linspace(650,1450,800)
    # One fixed color per maturity, used in every figure
    maturities = [(TAU,"416 days","tab:blue"),(0.5,"0.5 years","tab:orange"),
                  (TAU_SHORT,"45 days (illustrative)","tab:green")]
    def save(fig, number):
        fig.tight_layout()
        fig.savefig(out/f"figure_{number}.png")
        fig.savefig(out/f"figure_{number}.pdf")
        plt.close(fig)
    def markers(ax, strike=True):
        if strike:
            ax.axvline(K,color=".4",ls="--",lw=1,label="strike $1,000")
        ax.axvline(S0,color=".2",ls=":",lw=1,label="spot $1,073.06")
        ax.set_xlabel("COST stock price x ($)")
    fig,ax=plt.subplots(figsize=(7,3.8))
    for t,label,c in maturities: ax.plot(x,price(x,t),color=c,label=label)
    xa=np.linspace(650,1450,25)
    ax.plot(xa,[crr(v,TAU,american=True) for v in xa],"o",ms=3,mfc="none",color="black",label="American, 416 days (200 steps)")
    ax.plot(x,np.maximum(K-x,0),"--",color=".4",label="expiration payoff")
    markers(ax,strike=False);ax.set_ylabel("Put value per share ($)");ax.legend(fontsize=8);save(fig,1)
    fig,ax=plt.subplots(figsize=(7,3.8))
    for t,label,c in maturities: ax.plot(x,delta(x,t),color=c,label=label)
    markers(ax);ax.set_ylabel("Delta");ax.legend(fontsize=8);save(fig,2)
    fig,ax=plt.subplots(figsize=(7,3.8))
    for t,label,c in maturities: ax.plot(x,gamma(x,t),color=c,label=label)
    markers(ax);ax.set_ylabel("Gamma (per dollar)");ax.legend(fontsize=8);save(fig,3)
    fig,ax=plt.subplots(figsize=(7,3.8))
    th=theta_course(x,TAU)/365
    ax.plot(x,th,label="Course Theta = -u_t")
    ax.plot(x,-th,"--",label="Market Theta = u_t")
    ax.axhline(0,color=".4",lw=.7);markers(ax)
    ax.set_ylabel("Theta per share per day ($)");ax.legend(fontsize=8);save(fig,4)
    fig,ax=plt.subplots(figsize=(7,3.8))
    xt=np.linspace(.85*S0,1.15*S0,400);h=xt-S0
    u,D,G=price(S0,TAU),delta(S0,TAU),gamma(S0,TAU)
    ax.plot(xt,price(xt,TAU),color="black",label="Full repricing")
    ax.plot(xt,u+D*h,"--",label="Delta (linear)")
    ax.plot(xt,u+D*h+.5*G*h*h,"-.",label="Delta-Gamma (quadratic)")
    ax.axvline(S0,color=".3",ls=":");ax.set_xlabel("COST stock price x ($)")
    ax.set_ylabel("Put value per share ($)");ax.legend(fontsize=9);save(fig,5)
    fig,ax=plt.subplots(figsize=(7,3.8))
    hs=np.logspace(-4,2,160);df,gf=finite_differences(S0,TAU,hs)
    ax.loglog(hs,np.maximum(abs(df-D),1e-18),label="Delta error")
    ax.loglog(hs,np.maximum(abs(gf-G),1e-18),label="Gamma error")
    ax.loglog(hs,1e-6*hs**2,":",color=".5",label="Reference slope h squared")
    ax.set_xlabel("Step size h ($)");ax.set_ylabel("Absolute error")
    ax.legend(fontsize=9);save(fig,6)
    fig,axs=plt.subplots(1,2,figsize=(10,4))
    for t,label,c in [maturities[0],maturities[2]]:
        axs[0].plot(x,gamma(x,t),color=c,label=label)
        axs[1].plot(x,theta_course(x,t)/365,color=c,label=label)
    for ax in axs: markers(ax);ax.legend(fontsize=7)
    axs[0].set_ylabel("Gamma (per dollar)")
    axs[1].set_ylabel("Course Theta per share per day ($)")
    axs[1].axhline(0,color=".4",lw=.7);save(fig,7)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--outdir",type=Path,default=Path("costco_results"))
    args=parser.parse_args()
    args.outdir.mkdir(parents=True,exist_ok=True)
    diagnostics=tables_and_checks(args.outdir)
    figures(args.outdir)
    print("Saved five CSV tables, seven PNG/PDF figures, and diagnostics to",args.outdir.resolve())
    print("European put:",float(price(S0,TAU)))
    print("American put (200 steps):",crr(S0,TAU,american=True))
    print("All put-call parity, PDE, convexity, and early-exercise checks passed.")
    print("Historical quote provenance is not verified by these numerical checks.")


if __name__ == "__main__":
    main()
