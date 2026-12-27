#!/usr/bin/env python3
"""Optional, needs internet: map positions, school names and district outlines -> data/raw/geo.json.
Sources (Geoportal Berlin, all dl-de/zero-2-0): Adressen Berlin, Schulen, ALKIS Bezirke. Run build_data.py afterwards."""
import collections, json, math, re, urllib.parse, urllib.request
from pathlib import Path
from build_data import RAW, lichtenberg, tempelhof_schoeneberg, key

W, LON, LAT = 1000, (13.0884, 13.7612), (52.3382, 52.6755)
KX = W / (LON[1] - LON[0]); KY = KX / math.cos(math.radians(52.507))
xy = lambda lon, lat: (round((lon - LON[0]) * KX, 1), round((LAT[1] - lat) * KY, 1))


def wfs(service, layer, **extra):
    q = dict(service="WFS", request="GetFeature", version="2.0.0", typeNames=service + ":" + layer,
             outputFormat="application/json", srsName="EPSG:4326", **extra)
    url = "https://gdi.berlin.de/services/wfs/" + service + "?" + urllib.parse.urlencode(q)
    return json.loads(urllib.request.urlopen(url, timeout=120).read())["features"]


def street(s):
    s = re.sub(r"\(.*?\)", "", s.lower()).replace("ß", "ss").replace("strasse", "str").replace("str.", "str")
    s = s.replace("chaussee", "ch").replace("ch.", "ch").replace("perelplatz", "perelsplatz")
    return re.sub(r"[^a-z0-9äöü]", "", s)


def split(address):
    a = re.sub(r"\(.*?\)", "", address)
    m = re.match(r"((?:Straße|Str\.) \d+)\D+(\d+)", a) or re.match(r"\s*(.*?)[\s,]+(\d+)", a)
    return (street(m[1]), int(m[2])) if m else (street(a), None)


def ring(points):
    """Snap to a 1-unit grid so neighbours keep a common border, then drop points on straight lines."""
    out = []
    for p in points:
        q = tuple(round(v) for v in xy(*p))
        if not out or q != out[-1]:
            out.append(q)
        while len(out) > 2 and (out[-2][0] - out[-3][0]) * (out[-1][1] - out[-3][1]) == (out[-1][0] - out[-3][0]) * (out[-2][1] - out[-3][1]):
            del out[-2]
    return "M" + "L".join("%d %d" % p for p in out) + "Z" if len(out) > 3 else ""


def main():
    schools = wfs("schulen", "schulen")
    result = {"sites": {}, "outline": []}
    for f in wfs("alkis_bezirke", "bezirksgrenzen"):
        path = "".join(ring(r) for poly in f["geometry"]["coordinates"] for r in poly)
        xs, ys = zip(*[map(int, p.split()) for p in re.findall(r"\d+ \d+", path)])
        result["outline"].append({"name": f["properties"]["namgem"], "path": path, "cx": (min(xs) + max(xs)) // 2, "cy": (min(ys) + max(ys)) // 2})
    for id_, number, load in (("li", "11", lichtenberg), ("ts", "07", tempelhof_schoeneberg)):
        known, start = collections.defaultdict(list), 0
        while True:
            part = wfs("adressen_berlin", "adressen_berlin", CQL_FILTER="bez_nr='%s'" % number, sortBy="adressid", count=5000, startIndex=start)
            for f in part:
                known[street(f["properties"]["str_name"])].append((f["properties"]["hnr"] or 0, *f["geometry"]["coordinates"]))
            start += 5000
            if len(part) < 5000:
                break
        for address in {b["address"] for b in load()[0]} | ({"Am Breiten Luch 17/19"} if id_ == "li" else set()):
            s, n = split(address)
            if s not in known:
                print("not found:", address); continue
            n = known[s][0][0] if n is None else n   # address without a number: any point on the street
            near, lon, lat = min(known[s], key=lambda t: abs(t[0] - n))
            if abs(near - n) > 10:
                print("no such number:", address, "nearest", near); continue
            x, y = xy(lon, lat)
            site = {"x": x, "y": y}
            for f in schools:                      # public school on the same street, close to the same number
                p = f["properties"]
                d = math.hypot((f["geometry"]["coordinates"][0] - lon) * 67800, (f["geometry"]["coordinates"][1] - lat) * 111200)
                if p["traeger"] == "oeffentlich" and street(p["strasse"]) == s and d < 130:
                    site["school"] = p["schulname"]; break
            result["sites"][id_ + ":" + address] = site
    (RAW / "geo.json").write_text(json.dumps(result, ensure_ascii=False, indent=0), "utf-8")
    print(len(result["sites"]), "positions")


if __name__ == "__main__":
    main()
