"""verify.py: check every number the site shows.

1. Load verify/harness.html in headless Chrome (or Edge). The page runs the site's own
   js/dualsimplex.js + js/examples.js and prints DSX.computeAll() as JSON.
2. For every run (each example, cut, RHS change, practice problem):
   * rebuild the starting tableau FROM THE PROBLEM DATA with exact Fractions
     (this also checks the JS addCut / changeRHS constructions),
   * re-run an independent, hand-coded dual (or primal) simplex in exact arithmetic
     with the same pivoting rules and compare every tableau entry, basis, pivot
     choice and ratio-test candidate,
   * compare the final status / optimum with scipy.optimize.linprog (HiGHS), both
     on the standard form and on the original inequality form,
   * at the optimum check primal feasibility, dual feasibility, complementary
     slackness and strong duality; for infeasible runs, check the Farkas ray.

Usage:  python verify/verify.py            (exit code 0 = all checks passed)
"""
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from fractions import Fraction as F
from pathlib import Path

import numpy as np
from scipy.optimize import linprog

ROOT = Path(__file__).resolve().parent.parent
TOL = 1e-7
BROWSER_CANDIDATES = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    str(Path.home() / "Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
    "google-chrome",
    "google-chrome-stable",
    "chrome",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
]

# Leaving-variable sequences for runs that deliberately deviate from "most negative".
SEQ = {"E1_tovey": ["x5", "x3"]}

failures = []
log_lines = []


def log(msg=""):
    log_lines.append(msg)
    print(msg)


def check(cond, msg):
    if not cond:
        failures.append(msg)
        log("   FAIL: " + msg)
    return cond


# ---------------------------------------------------------------- JS output
def load_js_results():
    candidates = [os.environ["CHROME_PATH"]] if os.environ.get("CHROME_PATH") else BROWSER_CANDIDATES
    browser = next(filter(None, map(shutil.which, candidates)), None)
    if browser is None:
        sys.exit("Browser executable not found. Set CHROME_PATH to the Chrome executable.")
    url = (ROOT / "verify" / "harness.html").as_uri()
    with tempfile.TemporaryDirectory() as prof:
        out = subprocess.run(
            [browser, "--headless=new", "--disable-gpu", "--no-first-run",
             f"--user-data-dir={prof}", "--allow-file-access-from-files",
             "--virtual-time-budget=5000", "--dump-dom", url],
            capture_output=True, text=True, encoding="utf-8", timeout=120)
    m = re.search(r'<pre id="out">(.*?)</pre>', out.stdout, re.S)
    if not m:
        sys.exit("harness output not found:\n" + out.stdout[:2000] + out.stderr[:2000])
    txt = html.unescape(m.group(1))
    if txt.startswith("ERROR") or txt == "pending":
        sys.exit("harness error: " + txt)
    return json.loads(txt)


# ---------------------------------------------------------------- exact simplex
def fr(v):
    return F(v).limit_denominator(10**9) if isinstance(v, float) else F(v)


def tableau_for_basis(A, b, c, basis, zconst=F(0)):
    m, N = len(A), len(A[0])
    T = [[fr(v) for v in A[i]] + [fr(b[i])] for i in range(m)]
    for i, col in enumerate(basis):
        piv = next(r for r in range(i, m) if T[r][col] != 0)
        T[i], T[piv] = T[piv], T[i]
        p = T[i][col]
        T[i] = [v / p for v in T[i]]
        for r in range(m):
            if r != i and T[r][col] != 0:
                f = T[r][col]
                T[r] = [a - f * bb for a, bb in zip(T[r], T[i])]
    row0 = [fr(v) for v in c] + [F(0)]
    for i, j in enumerate(basis):
        cb = fr(c[j])
        if cb:
            row0 = [a - cb * bb for a, bb in zip(row0, T[i])]
    row0[-1] -= zconst
    return [row0] + T


def pivot(T, r, k):
    T = [row[:] for row in T]
    p = T[r][k]
    T[r] = [v / p for v in T[r]]
    for i in range(len(T)):
        if i != r and T[i][k] != 0:
            f = T[i][k]
            T[i] = [a - f * bb for a, bb in zip(T[i], T[r])]
    return T


def dual_ratio(T, basis, r):
    N = len(T[0]) - 1
    cands = [(j, T[0][j] / -T[r][j]) for j in range(N) if j not in basis and T[r][j] < 0]
    k = min(cands, key=lambda t: (t[1], t[0]))[0] if cands else None
    return cands, k


def py_dual(T, basis, names, seq=None, forced_row=None, rule="most-negative"):
    """Independent dual simplex. Returns list of (T, basis, status, r, k, cands, ray)."""
    steps, N = [], len(T[0]) - 1
    it = 0
    while it < 100:
        if any(v < 0 for v in T[0][:N]):
            steps.append((T, basis, "not-dual-feasible", None, None, [], None)); return steps
        neg = [i for i in range(1, len(T)) if T[i][N] < 0]
        if forced_row is not None and it == 0:
            r = forced_row
        elif not neg:
            steps.append((T, basis, "optimal", None, None, [], None)); return steps
        elif seq and it < len(seq):
            r = next(i for i in neg if names[basis[i - 1]] == seq[it])
        elif rule == "smallest-index":
            r = min(neg, key=lambda i: basis[i - 1])
        else:
            r = min(neg, key=lambda i: (T[i][N], basis[i - 1]))
        cands, k = dual_ratio(T, basis, r)
        if k is None:
            Bi = [-v for v in binv_row(T, r)]
            steps.append((T, basis, "infeasible", r, None, cands, Bi)); return steps
        steps.append((T, basis, "pivot", r, k, cands, None))
        T = pivot(T, r, k)
        basis = basis[:]; basis[r - 1] = k
        it += 1
    return steps


SLACK_COLS = None


def binv_row(T, r):
    return [T[r][j] for j in SLACK_COLS]


def py_primal(T, basis):
    steps, N = [], len(T[0]) - 1
    for _ in range(100):
        nb = [j for j in range(N) if j not in basis and T[0][j] < 0]
        if not nb:
            steps.append((T, basis, "optimal", None, None, [], None)); return steps
        k = min(nb, key=lambda j: (T[0][j], j))
        rows = [i for i in range(1, len(T)) if T[i][k] > 0]
        if not rows:
            steps.append((T, basis, "unbounded", None, k, [], None)); return steps
        r = min(rows, key=lambda i: (T[i][N] / T[i][k], basis[i - 1]))
        cands = [(i, T[i][N] / T[i][k]) for i in rows]
        steps.append((T, basis, "pivot", r, k, cands, None))
        T = pivot(T, r, k)
        basis = basis[:]; basis[r - 1] = k
    return steps


# ---------------------------------------------------------------- comparisons
def close(a, b):
    return abs(float(a) - float(b)) <= TOL * max(1.0, abs(float(b)))


def compare_run(key, run):
    global SLACK_COLS
    P = run["problem"]
    A, b, c, names = P["A"], P["b"], P["c"], P["names"]
    SLACK_COLS = P["slackCols"]
    zc = fr(P.get("zConst", 0))
    js = run["steps"]
    T0 = tableau_for_basis(A, b, c, js[0]["basis"], zc)
    if run["kind"] == "primal":
        py = py_primal(T0, js[0]["basis"])
    else:
        forced = js[0]["r"] if run["kind"] == "forced-pivot" else None
        py = py_dual(T0, js[0]["basis"], names, SEQ.get(key), forced, run.get("rule", "most-negative"))
        if forced is not None:
            py = py[:2]
            py[1] = (py[1][0], py[1][1], "optimal", None, None, [], None)
    ok = check(len(py) == len(js), f"{key}: {len(js)} JS steps vs {len(py)} Python steps")
    if not ok:
        return None
    nchecked = 0
    for t, (s, p) in enumerate(zip(js, py)):
        PT, Pbasis, Pstatus, Pr, Pk, Pcands, Pray = p
        check(s["basis"] == Pbasis, f"{key} step {t}: basis {s['basis']} vs {Pbasis}")
        check(s["status"] == Pstatus, f"{key} step {t}: status {s['status']} vs {Pstatus}")
        for i, (rj, rp) in enumerate(zip(s["T"], PT)):
            for j, (vj, vp) in enumerate(zip(rj, rp)):
                nchecked += 1
                check(close(vj, vp), f"{key} step {t}: T[{i}][{j}] JS={vj} exact={vp}")
        if Pstatus in ("pivot", "infeasible"):
            check(s["r"] == Pr, f"{key} step {t}: pivot row {s['r']} vs {Pr}")
        if Pstatus == "pivot":
            check(s["k"] == Pk, f"{key} step {t}: entering {s['k']} vs {Pk}")
        if run["kind"] != "primal" and Pstatus in ("pivot", "infeasible"):
            jc = sorted((cd["j"], cd["ratio"]) for cd in s["cands"])
            check(len(jc) == len(Pcands) and all(a[0] == bb[0] and close(a[1], bb[1]) for a, bb in zip(jc, sorted(Pcands))),
                  f"{key} step {t}: ratio-test candidates differ")
        if Pray is not None:
            check(all(close(a, bb) for a, bb in zip(s["ray"], Pray)), f"{key}: dual ray differs")
    log(f"   iterates: {len(js)} tableaux, {nchecked} entries match exact arithmetic; "
        f"pivots: " + ", ".join(f"{names[Pb[Pr-1]]}->{names[Pk]}" for (_, Pb, St, Pr, Pk, _, _) in py if St == "pivot"))
    return py


def check_final(key, run, py):
    P = run["problem"]
    A = np.array(P["A"], float); b = np.array(P["b"], float); c = np.array(P["c"], float)
    Af = [[fr(v) for v in row] for row in P["A"]]; bf = [fr(v) for v in P["b"]]; cf = [fr(v) for v in P["c"]]
    zc = fr(P.get("zConst", 0))
    T, basis, status = py[-1][0], py[-1][1], py[-1][2]
    res = linprog(c, A_eq=A, b_eq=b, bounds=[(0, None)] * len(c), method="highs")
    if status == "infeasible":
        check(res.status == 2, f"{key}: JS says infeasible, linprog status {res.status}")
        d = py[-1][6]
        AtD = [sum(Af[i][j] * d[i] for i in range(len(d))) for j in range(len(cf))]
        btd = sum(bf[i] * d[i] for i in range(len(d)))
        check(all(v <= 0 for v in AtD) and btd > 0, f"{key}: Farkas ray check failed")
        log(f"   INFEASIBLE confirmed by linprog (status 2). Dual ray d = {[str(v) for v in d]}: "
            f"A^T d <= 0 ✓, b^T d = {btd} > 0 ✓ (dual unbounded)")
        return
    if status == "forced":
        return
    check(status == "optimal", f"{key}: final status {status}")
    N = len(cf)
    x = [F(0)] * N
    for i, j in enumerate(basis):
        x[j] = T[i + 1][N]
    y = [-T[0][j] for j in P["slackCols"]]
    cbar = T[0][:N]
    z = sum(cf[j] * x[j] for j in range(N)) + zc
    by = sum(bf[i] * y[i] for i in range(len(y))) + zc
    pf = all(v >= 0 for v in x) and all(sum(Af[i][j] * x[j] for j in range(N)) == bf[i] for i in range(len(bf)))
    df = all(sum(Af[i][j] * y[i] for i in range(len(y))) <= cf[j] for j in range(N))
    cs = all(x[j] * cbar[j] == 0 for j in range(N))
    check(pf, f"{key}: primal feasibility"); check(df, f"{key}: dual feasibility")
    check(cs, f"{key}: complementary slackness"); check(z == by, f"{key}: strong duality {z} vs {by}")
    check(res.status == 0 and close(float(z), res.fun + float(zc)), f"{key}: objective {z} vs linprog {res.fun + float(zc)}")
    xdiff = max(abs(float(x[j]) - res.x[j]) for j in range(N))
    ylp = res.eqlin.marginals
    ydiff = max(abs(float(y[i]) - ylp[i]) for i in range(len(y)))
    ymsg = "matches linprog duals" if ydiff < 1e-6 else \
        f"differs from linprog's dual {np.round(ylp, 4).tolist()} (dual degenerate optimum; both optimal)"
    if ydiff >= 1e-6:
        # linprog's dual must then also be optimal; verify, so the claim in the message holds
        check(np.all(A.T @ ylp <= c + 1e-7) and abs(b @ ylp - res.fun) < 1e-6, f"{key}: linprog dual not optimal?")
        check(any(T[i + 1][N] == 0 for i in range(len(basis))), f"{key}: duals differ but primal optimum not degenerate")
    log(f"   OPTIMAL z* = {z} (linprog {res.fun + float(zc):.6g}); x = {[str(v) for v in x]} "
        f"({'= linprog x' if xdiff < 1e-6 else 'alternative optimum to linprog x'})")
    log(f"   y = {[str(v) for v in y]} {ymsg}; checks: primal feas ✓ dual feas (cbar>=0) ✓ "
        f"x_j*cbar_j = 0 ✓ b^T y = c^T x = {by} ✓")
    if xdiff >= 1e-6:
        check(close(float(z), res.fun + float(zc)), f"{key}: alternative optimum objective")
    lp = P.get("lp")
    if lp:  # original inequality form
        sg = -1 if lp["sense"] == "max" else 1
        Aub = [[(-1 if con["rel"] == ">=" else 1) * v for v in con["a"]] for con in lp["cons"]]
        bub = [(-1 if con["rel"] == ">=" else 1) * con["b"] for con in lp["cons"]]
        r2 = linprog(sg * np.array(lp["c"], float), A_ub=Aub, b_ub=bub, bounds=[(0, None)] * len(lp["c"]), method="highs")
        check(r2.status == 0 and close(sg * float(z), sg * r2.fun), f"{key}: original-form linprog objective mismatch")
        log(f"   original form: {'max' if sg < 0 else 'min'} objective = {sg * float(z):g}; linprog on inequality form agrees")


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    R = load_js_results()
    log(f"Loaded {len(R['runs'])} runs from the site's JS solver in a headless browser.\n")
    for key, run in R["runs"].items():
        log(f"[{key}] kind={run['kind']} status={run['status']}")
        py = compare_run(key, run)
        if py is None:
            continue
        if run["kind"] == "forced-pivot":
            # same primal point, both dual solutions optimal
            T1, b1 = py[1][0], py[1][1]
            log("   forced degenerate pivot: primal point unchanged, new dual still feasible: "
                + str(all(v >= 0 for v in T1[0][:-1])))
            check(all(v >= 0 for v in T1[0][:-1]), f"{key}: alt dual infeasible")
            check(T1[0][-1] == py[0][0][0][-1], f"{key}: objective changed in degenerate pivot")
            continue
        check_final(key, run, py)
    log("")
    log("ALL CHECKS PASSED" if not failures else f"{len(failures)} FAILURES")
    (ROOT / "verify" / "report.txt").write_text("\n".join(log_lines), encoding="utf-8")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
