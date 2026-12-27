#!/usr/bin/env python3
"""Turn the renovation plans and meter readings of two Berlin districts into data/data.json.

Needs only Python 3 (no packages, no internet).  Run:  python3 build_data.py
All sources are listed in README.md. Positions and school names come from geocode.py (data/raw/geo.json).
"""
import collections, csv, json, re, zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).parent
RAW = HERE / "data" / "raw"
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
PERIODS = ["2021-2025", "2026-2030", "2031-2035", "2036-2040", "2041-2045"]


def rows(path):
    """First worksheet of an .xlsx file as a list of {column letter: text}."""
    z = zipfile.ZipFile(path)
    tag = "{%s}t" % NS["m"]
    shared = ["".join(t.text or "" for t in s.iter(tag))
              for s in ET.fromstring(z.read("xl/sharedStrings.xml"))]
    out = []
    for r in ET.fromstring(z.read("xl/worksheets/sheet1.xml")).iter("{%s}row" % NS["m"]):
        d = {}
        for c in r:
            v = c.find("m:v", NS)
            if v is not None and v.text is not None:
                col = re.match("[A-Z]+", c.get("r"))[0]
                d[col] = shared[int(v.text)] if c.get("t") == "s" else v.text
        if d:
            out.append(d)
    return out


def key(address):
    """Same address, same key: the files abbreviate streets differently."""
    a = re.sub(r"\(.*?\)", "", address.lower().replace("ß", "ss"))
    a = a.replace("strasse", "str").replace("str.", "str").replace("chaussee", "ch").replace("ch.", "ch")
    k = re.sub(r"[^a-z0-9äöü]", "", a).replace("perelsplatz", "perelplatz")
    return "ambreitenluch1719" if k in ("ambreitenluch17", "ambreitenluch19") else k  # one school, one meter


def num(v):
    """German or Excel number to float; None when there is no number."""
    v = str(v or "").strip()
    if re.fullmatch(r"-?\d+(\.\d+)?([eE]-?\d+)?", v):
        return float(v)
    m = re.sub(r"[^\d,]", "", v)
    return float(m.replace(",", ".")) if m else None


def lichtenberg():
    plan = [r for r in rows(RAW / "li-sanierungsfahrplan-2024-12-31.xlsx") if r.get("A", "").isdigit() and r.get("B") in PERIODS]
    use = [r for r in rows(RAW / "li-energieverbrauch-2023-2025.xlsx") if r.get("A", "").isdigit() and r.get("B")]
    assert (len(plan), len(use)) == (217, 194)
    buildings = [{"row": int(r["A"]), "address": r["E"].strip(), "place": "", "name": r["D"].strip(), "period": r["B"],
                  "area": round(float(r["F"]), 1), "listed": r.get("G") == "j", "saving": round(float(r["H"]), 3),
                  "energyCost": round(float(r["J"])), "cost": round(float(r["L"])), "full": True} for r in plan]
    assert sum(b["energyCost"] for b in buildings) == 220112500      # totals printed in the plan itself
    meters = [(key(r["B"]), [(num(r.get(c)) or 0) / 1000 for c in "KLM"], [(num(r.get(c)) or 0) / 1000 for c in "QRS"],
               bool(re.search("mehrere Gebäude|anderem Gebäude", r.get("Z", "")))) for r in use]
    return buildings, meters


def tempelhof_schoeneberg():
    with open(RAW / "ts-sanierungsfahrplan-2022-11-24.csv", encoding="cp1252", newline="") as f:
        plan = [r for r in csv.reader(f, delimiter=";") if r[0].strip().isdigit()]
    assert len(plan) == 189
    buildings = [{"row": int(r[0]), "address": r[4].strip(), "place": r[2].strip(), "name": r[3].strip(), "period": r[1].strip(),
                  "area": num(r[6].replace("²", "")), "listed": r[7].strip() == "J", "saving": num(r[9]),
                  "energyCost": round(num(r[11])), "cost": round(num(r[19])),
                  "full": num(r[18]) is not None,                        # "****)" = other works not estimated yet
                  **({"after": round(num(r[8]) / 1000, 1)} if num(r[8]) else {})} for r in plan]  # expected use after renovation
    assert sum(b["energyCost"] for b in buildings) == 206400000 and sum(b["cost"] for b in buildings) == 596300000
    with open(RAW / "ts-energieverbrauch-2019-2023.csv", encoding="utf-8-sig", newline="") as f:
        use = [r for r in csv.reader(f, delimiter=";") if r[0].strip().isdigit()]
    meters = [(key(r[2]), [(num(x) or 0) / 1000 for x in r[9:12]], [(num(x) or 0) / 1000 for x in r[14:17]],
               r[22].strip() != "keine") for r in use]                  # any remark means supply is shared
    return buildings, meters


def plausible(years):
    """No missing year and no year below a fifth of the median (Goßlerstr. 13-15 has 123 kWh of heat for 2023)."""
    return min(years) > 0 and min(years) >= sorted(years)[len(years) // 2] / 5


def district(id_, name, as_of, use_years, loaded, geo):
    buildings, raw_meters = loaded
    meter = collections.defaultdict(lambda: {"heat": [0, 0, 0], "power": [0, 0, 0], "shared": False})
    for k, heat, power, shared in raw_meters:
        m = meter[k]
        m["heat"] = [a + b for a, b in zip(m["heat"], heat)]
        m["power"] = [a + b for a, b in zip(m["power"], power)]
        m["shared"] |= shared
    sites = collections.OrderedDict()
    for b in buildings:
        k = key(b.pop("address_key", b["address"]))
        s = sites.setdefault(k, {"id": len(sites), "address": "Am Breiten Luch 17/19" if k == "ambreitenluch1719" else b["address"],
                                 "place": "", "buildings": []})
        b = dict(b); b.pop("address")
        place = b.pop("place")
        if place and place not in s["place"].split(" / "):
            s["place"] = " / ".join(filter(None, [s["place"], place]))
        s["buildings"].append(b)
    for k, s in sites.items():
        g = geo.get(id_ + ":" + s["address"])
        if g:
            s["x"], s["y"] = g["x"], g["y"]
            s["place"] = s["place"] or g.get("school", "")
        m = meter.get(k)
        if m and plausible(m["heat"]):
            s["use"] = {"heat": [round(x, 1) for x in m["heat"]], "power": [round(x, 1) for x in m["power"]], "shared": m["shared"]}
    return {"id": id_, "name": name, "asOf": as_of, "useYears": use_years, "periods": PERIODS, "sites": list(sites.values())}


def main():
    f = RAW / "geo.json"
    geo = json.loads(f.read_text("utf-8")) if f.exists() else {"sites": {}, "outline": []}
    data = {"districts": [
        district("li", "Lichtenberg", "2024-12-31", "2023–2025", lichtenberg(), geo["sites"]),
        district("ts", "Tempelhof-Schöneberg", "2022-11-24", "2021–2023", tempelhof_schoeneberg(), geo["sites"])],
        "outline": geo["outline"]}
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    (HERE / "data" / "data.json").write_text(text, "utf-8")
    (HERE / "data" / "data.js").write_text("window.PLAN_DATA=" + text + ";\n", "utf-8")  # lets index.html open without a server
    with open(HERE / "data" / "buildings.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["district", "plan_row", "address", "place", "building", "period", "listed", "area_m2", "saving_mwh_per_year",
                    "cost_total_eur", "cost_energy_works_eur", "cost_complete"])
        for d in data["districts"]:
            for s in d["sites"]:
                for x in s["buildings"]:
                    w.writerow([d["name"], x["row"], s["address"], s["place"], x["name"], x["period"], x["listed"], x["area"],
                                x["saving"], x["cost"], x["energyCost"], x["full"]])
    for d in data["districts"]:
        s = d["sites"]
        print(d["name"], sum(len(x["buildings"]) for x in s), "buildings,", len(s), "sites,", sum("use" in x for x in s), "metered,",
              sum("use" in x and not x["use"]["shared"] for x in s), "own supply,", sum("x" in x for x in s), "on the map,", sum(bool(x["place"]) for x in s), "named")


if __name__ == "__main__":
    main()
