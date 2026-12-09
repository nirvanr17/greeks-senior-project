"""Write tests/reference.json from the paper's script (downloads/costco_greeks.py).

Run from the repository root:  python tests/make_reference.py
"""
import importlib.util
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("cg", root / "downloads" / "costco_greeks.py")
cg = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cg)

points = []
for tau_name, tau in [("long", cg.TAU), ("half", 0.5), ("short", cg.TAU_SHORT)]:
    for x in [650, 796.16, 850, 950, 965.75, 975.64, 1000, 1019.41, 1073.06, 1126.71, 1180.37, 1300, 1450]:
        points.append({
            "tau": tau_name, "x": x,
            "price": float(cg.price(x, tau)), "delta": float(cg.delta(x, tau)),
            "gamma": float(cg.gamma(x, tau)), "theta": float(cg.theta_course(x, tau)),
        })
american = {name: cg.crr(cg.S0, tau, american=True) for name, tau in [("long", cg.TAU), ("short", cg.TAU_SHORT)]}
european_lattice = {name: cg.crr(cg.S0, tau) for name, tau in [("long", cg.TAU), ("short", cg.TAU_SHORT)]}
put = {"price": float(cg.price(cg.S0, cg.TAU, "put")), "delta": float(cg.delta(cg.S0, cg.TAU, "put")),
       "theta": float(cg.theta_course(cg.S0, cg.TAU, "put"))}
out = {"points": points, "american_200": american, "european_200": european_lattice, "put_long": put}
(root / "tests" / "reference.json").write_text(json.dumps(out, indent=1))
print("wrote", len(points), "points")
