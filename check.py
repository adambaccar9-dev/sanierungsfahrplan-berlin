#!/usr/bin/env python3
"""Second, independent calculation of the main numbers. Run: python3 check.py
Starts from data/buildings.csv and data/data.json (meters), shares no code with model.js."""
import csv, json
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).parent / "data"
T = ["2026-2030", "2031-2035", "2036-2040", "2041-2045"]     # 2021-2025 is over and stays fixed
rows = list(csv.DictReader(open(HERE / "buildings.csv", encoding="utf-8-sig")))
meter = {}
for d in json.loads((HERE / "data.json").read_text("utf-8"))["districts"]:
    for s in d["sites"]:
        u = s.get("use")
        if u and not u["shared"]:
            meter[d["name"], s["address"]] = (sum(u["heat"]) + sum(u["power"])) / len(u["heat"])
places = defaultdict(list)
for i, r in enumerate(rows):
    places[r["district"], r["address"]].append(dict(i=i, p=r["period"], s=float(r["saving_mwh_per_year"]), c=float(r["cost_total_eur"]),
                                                    e=float(r["cost_energy_works_eur"]), full=r["cost_complete"] == "True"))


def go(name, cap=False, single=False, move=False, energy=False):
    plan, own, pay = [0] * 4, [0] * 4, [0] * 4
    queue = []
    for key, all_b in places.items():
        if key[0] != name:
            continue
        f = min(1, meter[key] / sum(b["s"] for b in all_b)) if cap and key in meter else 1
        todo = [dict(b, s=b["s"] * f, c=b["e"] if energy else b["c"], k=T.index(b["p"])) for b in all_b if b["p"] in T]
        for b in todo:
            plan[b["k"]] += b["s"]
        for g in [[b] for b in todo] if single else [todo] if todo else []:
            if move or all(b["full"] for b in g):
                queue.append((sum(b["s"] for b in g), sum(b["c"] for b in g), g[0]["i"]))
                for b in g:
                    pay[b["k"]] += b["c"]
            else:
                for b in g:
                    own[b["k"]] += b["s"]
    queue.sort(key=lambda g: (-g[0] / g[1], g[2]))
    purse = 0
    for k in range(4):
        purse += pay[k]
        wait = []
        for g in queue:                                       # best first; smaller projects may fill a gap
            if k == 3 or g[1] <= purse + 1:
                purse -= g[1]; own[k] += g[0]
            else:
                wait.append(g)
        queue = wait
    for a in (plan, own):
        for k in range(1, 4):
            a[k] += a[k - 1]
    return plan, own


names = sorted({r["district"] for r in rows})
print(len(rows), "buildings,", len(places), "sites, EUR", round(sum(float(r["cost_total_eur"]) for r in rows)))
for title, o in [("Standard", {}), ("Savings capped at the meter", dict(cap=True)), ("Single buildings", dict(single=True)),
                 ("Sites with incomplete costs move too", dict(move=True)), ("Cost of energy works only", dict(energy=True)), ("Cost of energy works only, savings capped", dict(energy=True, cap=True))]:
    res = {n: go(n, **o) for n in names}
    res["Both"] = [[sum(r[i][k] for r in res.values()) for k in range(4)] for i in (0, 1)]
    print("\n" + title)
    for n, (p, m) in res.items():
        print("  %-21s 2030: %6.0f -> %6.0f MWh a year (%+.1f%%), total to 2045 %+.1f%%" % (n, p[0], m[0], 100 * (m[0] / p[0] - 1), 100 * (sum(m[:3]) / sum(p[:3]) - 1)))
over = [k for k in meter if sum(b["s"] for b in places[k]) > meter[k]]
print("\nPlanned saving above metered use:", len(over), "of", len(meter), "sites,", sum(k[0].startswith("Temp") for k in over), "of them in Tempelhof-Schöneberg")

slipped = [r for r in rows if r["district"] == "Lichtenberg" and float(r["cost_total_eur"]) != 2 * float(r["cost_energy_works_eur"])]
other = sorted(float(r["cost_total_eur"]) - float(r["cost_energy_works_eur"]) for r in slipped)
print("Lichtenberg rows where other works differ from energy works:", len(slipped), "| same amounts in another order:", other == sorted(float(r["cost_energy_works_eur"]) for r in slipped))
