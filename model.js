/* The whole calculation, separate from the page so others can reuse it. No libraries.
   A district is { periods: [...], sites: [{ id, buildings: [{ row, period, saving, cost, energyCost, full, listed }], use }] }. */
(function (root) {
  "use strict";
  const LOCKED = "2021-2025"; // already over: never reordered
  const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);

  /* Metered energy (heat + power, mean of three years, MWh a year), or null when missing or shared with other buildings. */
  function metered(site) {
    const u = site.use;
    if (!u || u.shared) return null;
    return (sum(u.heat, Number) + sum(u.power, Number)) / u.heat.length;
  }

  /* options: order "plan" | "value" | "saving" | "cheap", together, cap, listedLast, moveOpen, energyOnly, first:Set, later:Set (site ids)
     moveOpen: also move sites whose costs are still incomplete. By default they keep their official period.
     energyOnly: count only the cost of energy works. */
  function run(district, options) {
    const o = Object.assign({ order: "value", together: true, cap: false, listedLast: false, moveOpen: false, energyOnly: false, first: new Set(), later: new Set() }, options);
    const periods = district.periods.filter((p) => p !== LOCKED);
    const budget = periods.map(() => 0), free = periods.map(() => 0), plan = periods.map(() => 0);
    const groups = [], kept = [], official = [], price = (b) => (o.energyOnly ? b.energyCost : b.cost);

    for (const s of district.sites) {
      const promised = sum(s.buildings, (b) => b.saving), limit = metered(s);
      const factor = o.cap && limit !== null ? Math.min(1, limit / promised) : 1;
      const open = s.buildings.filter((b) => b.period !== LOCKED);
      const make = (list) => ({
        site: s, buildings: list, saving: sum(list, (b) => b.saving) * factor, cost: sum(list, price),
        listed: list.some((b) => b.listed), row: Math.min(...list.map((b) => b.row)),
      });
      const movable = (list) => o.moveOpen || list.every((b) => b.full);
      const units = open.length ? (o.together ? [open] : open.map((b) => [b])) : [];
      periods.forEach((p, i) => {
        const list = open.filter((b) => b.period === p);
        if (!list.length) return;
        const g = make(list);
        g.period = i; official.push(g); plan[i] += g.saving; budget[i] += g.cost;
      });
      for (const u of units) {
        if (movable(u)) {
          groups.push(make(u));
          for (const b of u) free[periods.indexOf(b.period)] += price(b);
        } else periods.forEach((p, i) => {
          const list = u.filter((b) => b.period === p);
          if (list.length) kept.push(Object.assign(make(list), { period: i, kept: true }));
        });
      }
    }
    official.sort((a, b) => a.period - b.period || a.row - b.row);

    let mine;
    if (o.order === "plan") mine = official.map((g) => Object.assign({}, g));
    else {
      const score = { value: (g) => g.saving / g.cost, saving: (g) => g.saving, cheap: (g) => -g.cost }[o.order];
      const rank = (g) => (o.first.has(g.site.id) ? 0 : o.later.has(g.site.id) ? 3 : o.listedLast && g.listed ? 2 : 1);
      groups.sort((a, b) => rank(a) - rank(b) || score(b) - score(a) || a.row - b.row);
      /* Same money: a project is scheduled once the money released so far covers all of it.
         If the next one is too big, smaller ones may fill the gap. Unspent money carries over. */
      let released = 0, spent = 0;
      periods.forEach((p, k) => {
        released += free[k];
        for (const g of groups) {
          if (g.period === undefined && (k === periods.length - 1 || spent + g.cost <= released + 1)) { g.period = k; spent += g.cost; }
        }
      });
      mine = periods.flatMap((p, k) => groups.filter((g) => g.period === k).concat(kept.filter((g) => g.period === k)));
    }
    const own = periods.map((p, k) => sum(mine.filter((g) => g.period === k), (g) => g.saving));
    const running = (a) => a.map((x, i) => sum(a.slice(0, i + 1), Number));
    const P = running(plan), M = running(own);
    /* Energy saved up to 2045 if each period's projects start saving when the period ends. */
    const total = (a) => 5 * sum(a.slice(0, -1), Number);
    return { periods, budget, official, mine, groups, kept, plan: P, own: M, totalPlan: total(P), totalOwn: total(M) };
  }

  /* How far can the estimates be wrong? Order stays as chosen, true costs and savings vary by +-spread. */
  function stress(result, spread, runs) {
    let seed = 20270115;
    const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
    const vary = () => 1 + spread * (2 * rnd() - 1);
    const out = [];
    for (let r = 0; r < runs; r++) {
      const f = new Map();
      const real = (b) => { if (!f.has(b.row)) f.set(b.row, [vary(), vary()]); return f.get(b.row); };
      const worth = (g) => {
        const base = sum(g.buildings, (b) => b.saving), k = g.saving / base;
        const c = g.cost / sum(g.buildings, (b) => b.cost);
        return [sum(g.buildings, (b) => b.saving * k * real(b)[0]), sum(g.buildings, (b) => b.cost * c * real(b)[1])];
      };
      let money = 0, planned = 0, spent = 0, got = 0;
      for (const g of result.official) if (g.period === 0) { const w = worth(g); planned += w[0]; money += w[1]; }
      for (const g of result.mine) if (g.kept && g.period === 0) { const w = worth(g); spent += w[1]; got += w[0]; }
      for (const g of result.mine) { // smaller projects may fill a gap here too
        if (g.kept) continue;
        const w = worth(g);
        if (spent + w[1] <= money) { spent += w[1]; got += w[0]; }
      }
      out.push(got / planned - 1);
    }
    out.sort((a, b) => a - b);
    return { low: out[Math.floor(runs * 0.05)], mid: out[Math.floor(runs * 0.5)], high: out[Math.floor(runs * 0.95)], ahead: out.filter((x) => x > 0).length / runs };
  }

  /* The small swap: at most `moves` sites change place, some into the first open period, some out of it, for no extra money.
     Finds the best choice by trying every combination step by step (knapsack in steps of `step` euros, costs rounded against us).
     Sites with incomplete costs, or with a planned saving above their metered use, are not moved forward. */
  function swap(district, moves, step) {
    step = step || 50000;
    const first = district.periods.filter((p) => p !== LOCKED)[0], ins = [], outs = [];
    let plan = 0;
    for (const site of district.sites) {
      const open = site.buildings.filter((b) => b.period !== LOCKED), now = open.filter((b) => b.period === first), rest = open.filter((b) => b.period !== first);
      plan += sum(now, (b) => b.saving);
      if (!open.every((b) => b.full)) continue;
      const item = (list) => ({ site, buildings: list, saving: sum(list, (b) => b.saving), cost: sum(list, (b) => b.cost) });
      const use = metered(site);
      if (now.length) outs.push(item(now));
      else if (rest.length && (use === null || sum(site.buildings, (b) => b.saving) <= use)) ins.push(item(rest));
    }
    const size = Math.floor(sum(outs, (g) => g.cost) / step) + 1;
    /* table[k][x]: best result with k sites for x steps of money */
    const table = (items, sign, round) => {
      const t = Array.from({ length: moves + 1 }, (_, k) => Array.from({ length: size + 1 }, (_, x) => ({ v: k || (sign < 0 && x) ? -Infinity : 0, last: null, from: null })));
      for (const g of items) {
        const w = round(g.cost / step);
        for (let k = moves; k > 0; k--) for (let x = size; x >= w; x--) {
          const from = t[k - 1][x - w], v = from.v + sign * g.saving;
          if (v > t[k][x].v) t[k][x] = { v, last: g, from };
        }
      }
      return t;
    };
    const A = table(ins, 1, Math.ceil), B = table(outs, -1, Math.floor);
    let best = { v: 0, a: A[0][0], b: B[0][0] };
    for (let i = 1; i < moves; i++) for (let j = 1; i + j <= moves; j++) for (let x = 0; x <= size; x++) {
      const v = A[i][x].v + B[j][x].v;
      if (v > best.v) best = { v, a: A[i][x], b: B[j][x] };
    }
    const list = (c) => { const out = []; for (; c && c.last; c = c.from) out.push(c.last); return out.sort((p, q) => q.saving - p.saving); };
    return { plan, gain: best.v, ins: list(best.a), outs: list(best.b) };
  }

  /* Turn a table in the format of data/vorlage.csv (one district) into a district for run().
     Reads commas or semicolons, 1234.5 or (with semicolons) 1.234,5. Problems are thrown as "row / column". */
  function fromCSV(text) {
    const line = text.split(/\r?\n/)[0], mark = line.split(";").length > line.split(",").length ? ";" : ",";
    const rows = []; let row = [""], quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) { if (c === '"') { if (text[i + 1] === '"') { row[row.length - 1] += '"'; i++; } else quoted = false; } else row[row.length - 1] += c; }
      else if (c === '"') quoted = true;
      else if (c === mark) row.push("");
      else if (c === "\n") { rows.push(row); row = [""]; }
      else if (c !== "\r") row[row.length - 1] += c;
    }
    if (row.length > 1) rows.push(row);
    const head = (rows.shift() || []).map((h) => h.replace(/^\ufeff/, "").trim());
    const need = ["address", "building", "period", "saving_mwh_per_year", "cost_total_eur"], missing = need.filter((n) => !head.includes(n));
    if (missing.length) throw new Error(missing.join(", "));
    const number = (t) => {
      t = t.replace(/[\s\u00a0€]/g, "");
      if (mark === ";" && (/,/.test(t) || /^\d{1,3}(\.\d{3})+$/.test(t))) t = t.replace(/\./g, "").replace(",", ".");
      return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
    };
    const at = new Map(), yes = (v) => /^(true|1|ja|j|yes|wahr)$/i.test(v.trim());
    let name = null, skipped = 0;
    rows.forEach((r, i) => {
      if (r.every((x) => !x.trim())) return;
      const v = (n) => (r[head.indexOf(n)] || "").trim(), fail = (n) => { throw new Error(i + 2 + " / " + n); };
      if (name !== null && v("district") !== name) { skipped++; return; } // only the first district in the file
      name = v("district");
      const saving = number(v("saving_mwh_per_year")), cost = number(v("cost_total_eur")), period = v("period").replace(/\s*[–—-]\s*/, "-");
      if (!v("address")) fail("address");
      if (!(saving > 0)) fail("saving_mwh_per_year");
      if (!(cost > 0)) fail("cost_total_eur");
      if (!/^\d{4}-\d{4}$/.test(period)) fail("period");
      if (!at.has(v("address"))) at.set(v("address"), { id: at.size, address: v("address"), place: v("place"), buildings: [] });
      at.get(v("address")).buildings.push({ row: i + 1, name: v("building"), period, listed: yes(v("listed")), saving, cost,
        energyCost: number(v("cost_energy_works_eur")) || cost, full: v("cost_complete") === "" || yes(v("cost_complete")) });
    });
    const sites = [...at.values()];
    const periods = [...new Set(sites.flatMap((s) => s.buildings.map((b) => b.period)))].sort();
    if (periods.filter((p) => p !== LOCKED).length < 2) throw new Error("period (min. 2)");
    return { id: "own", name: name || "CSV", periods, sites, skipped };
  }
  root.PlanModel = { run, stress, swap, metered, fromCSV, LOCKED };
})(typeof window !== "undefined" ? window : globalThis);
