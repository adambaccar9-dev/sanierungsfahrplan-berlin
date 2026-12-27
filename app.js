(function () {
  "use strict";
  const D = window.PLAN_DATA, M = window.PlanModel, $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const query = new URLSearchParams(location.search), sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
  const YEARS = [2025, 2030, 2035, 2040, 2045], districts = D.districts.slice();
  let lang = query.get("lang") === "en" ? "en" : "de", year = 2030, all = false, now = "ts", chosen = query.get("ort") || "ts-51", timer = 0, R, fileState = null;
  const first = {}, later = {}, own = (o) => (o[now] = o[now] || new Set());
  const T = () => window.TEXTS[lang], fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]);
  const nf = (x, d = 0) => new Intl.NumberFormat(lang === "de" ? "de-DE" : "en-GB", { maximumFractionDigits: d, minimumFractionDigits: d }).format(x);
  const pct = (x, d = 0) => nf(Math.abs(x) * 100, d) + (lang === "de" ? "\u00a0%" : "%"), signed = (x) => (x < 0 ? "−" : "+") + pct(x);
  const dash = (p) => p.replace("-", "–"), saves = (s) => sum(s.buildings, (b) => b.saving), costs = (s) => sum(s.buildings, (b) => b.cost);
  const label = (s) => s.place || s.address;

  /* ---------- the fixed comparison shown on the maps ---------- */
  const best = D.districts.map((d) => M.run(d, {})), lead = (rs) => sum(rs, (r) => r.own[0]) / sum(rs, (r) => r.plan[0]) - 1;
  const end = (p) => +p.slice(5);
  const sites = D.districts.flatMap((d, i) => d.sites.map((s) => {
    const mine = {}, ranked = best[i].groups.slice().sort((a, b) => b.saving / b.cost - a.saving / a.cost);
    best[i].mine.forEach((g) => { if (g.site === s) g.buildings.forEach((b) => { mine[b.row] = best[i].periods[g.period]; }); });
    const plan = s.buildings.map((b) => b.period), ours = s.buildings.map((b) => mine[b.row] || b.period);
    const at = ranked.findIndex((g) => g.site === s);
    return { key: d.id + "-" + s.id, d, s, plan, ours, rank: at + 1, of: ranked.length, kept: best[i].kept.some((g) => g.site === s), sv: saves(s), use: M.metered(s) };
  }));
  const mean = (a) => sum(a, end) / a.length;
  const share = (x, which, y) => sum(x.s.buildings.map((b, i) => (end(x[which][i]) <= y ? b.saving : 0)), Number) / x.sv;
  const buildings = sites.flatMap((x) => x.s.buildings), metered = sites.filter((x) => x.use !== null), over = metered.filter((x) => x.sv > x.use).sort((a, b) => b.sv - b.use - a.sv + a.use);
  const school = metered.filter((x) => /schul|gymnas/i.test(x.s.place + x.s.buildings.map((b) => b.name))).map((x) => x.use).sort((a, b) => a - b);
  const saved = (rs, w, y) => sum(rs, (r) => { const i = r.periods.findIndex((p) => end(p) === y); return i < 0 ? 0 : r[w][i]; });
  const ts = D.districts.findIndex((d) => d.id === "ts"), tsAll = sum(D.districts[ts].sites, saves), tsBefore = tsAll - best[ts].plan[3];
  const GOAL = tsAll / 0.488; // the plan's last row: all savings together are 48.8 % of the district's energy use
  const both = (o) => lead(D.districts.map((d) => M.run(d, o))), MOVES = 8, swaps = D.districts.map((d) => M.swap(d, MOVES));
  /* Lichtenberg's column of other costs holds the amounts of the energy column, partly in the wrong rows */
  const li = D.districts.find((d) => d.id === "li"), liAll = li.sites.flatMap((s) => s.buildings), slip = liAll.filter((b) => b.cost !== 2 * b.energyCost).length;
  const fixed = Object.assign({}, li, { sites: li.sites.map((s) => Object.assign({}, s, { buildings: s.buildings.map((b) => Object.assign({}, b, { cost: 2 * b.energyCost })) })) });
  const assumed = metered.filter((x) => x.s.buildings.every((b) => b.after)), eck = sites.find((x) => x.s.place === "Eckener-Schule").s.buildings;
  const byEnergy = D.districts.map((d) => M.swap(Object.assign({}, d, { sites: d.sites.map((s) => Object.assign({}, s, { buildings: s.buildings.map((b) => Object.assign({}, b, { cost: b.energyCost })) })) }), MOVES));
  const F = {
    swapEnergy: sum(byEnergy, (s) => s.gain) / sum(byEnergy, (s) => s.plan),
    energy: both({ energyOnly: true }), low: both({ energyOnly: true, cap: true }), slip: lead(D.districts.map((d) => M.run(d === li ? fixed : d, {}))), swap: sum(swaps, (s) => s.gain) / sum(swaps, (s) => s.plan),
    cap: lead(D.districts.map((d) => M.run(d, { cap: true }))), move: lead(D.districts.map((d) => M.run(d, { moveOpen: true }))),
    early: sites.filter((x) => mean(x.ours) < mean(x.plan)).length, late: sites.filter((x) => mean(x.ours) > mean(x.plan)).length };
  const facts = () => ({
    buildings: buildings.length, cost: nf(sum(buildings, (b) => b.cost) / 1e6), energy: nf(sum(buildings, (b) => b.energyCost) / 1e6), gain: pct(lead(best)), capGain: pct(F.cap), moveGain: pct(F.move),
    gainLi: pct(lead([best[1 - ts]])), gainTs: pct(lead([best[ts]])), energyGain: pct(F.energy), lowGain: pct(F.low), slipGain: pct(F.slip), slipOff: slip, slipSame: liAll.length - slip, slipAll: liAll.length,
    n: sum(swaps, (s) => s.ins.length + s.outs.length), k: MOVES, all: F.early + F.late, swapGain: pct(F.swap), swapEnergy: pct(F.swapEnergy), part: pct(F.swap / lead(best)), eck: pct(sum(eck, (b) => b.energyCost) / sum(eck, (b) => b.cost)),
    asN: assumed.length, asPlan: nf(sum(assumed, (x) => x.sv + sum(x.s.buildings, (b) => b.after))), asUse: nf(sum(assumed, (x) => x.use)), noMeter: sites.length - metered.length,
    total: pct(sum(best, (r) => r.totalOwn) / sum(best, (r) => r.totalPlan) - 1), goalPlan: pct((tsBefore + best[ts].plan[0]) / GOAL, 1), goalMine: pct((tsBefore + best[ts].own[0]) / GOAL, 1),
    earlier: F.early, laterN: F.late, over: over.length, own: metered.length, overTs: over.filter((x) => x.d.id === "ts").length, open: buildings.filter((b) => !b.full).length });

  function words() {
    const t = T(), v = facts();
    document.documentElement.lang = lang; document.title = t.title;
    $$("[data-t]").forEach((e) => { e.textContent = fill(t[e.dataset.t], v); });
    $$("[data-label]").forEach((e) => e.setAttribute("aria-label", t[e.dataset.label]));
    $("#lang").textContent = t.other; $("#lang").lang = lang === "de" ? "en" : "de";
    $("#limits").innerHTML = t.limits.map((x) => "<li>" + esc(fill(x, v)) + "</li>").join("");
    $("#why").innerHTML = fill(t.why, v); $("#method").innerHTML = t.method; $("#foot").textContent = t.foot;
    $("#play").textContent = timer ? t.pause : t.play;
    $("#years").innerHTML = YEARS.map((y) => `<button type="button" data-year="${y}">${y}</button>`).join("");
    if (fileState) fileMsg();
    drawDistricts(); maps(); hits(); card(); swapView(); scatter(); twelve();
  }

  /* ---------- maps ---------- */
  const VIEW = "285 175 455 575", OPEN = { Lichtenberg: [636, 208], "Tempelhof-Schöneberg": [428, 738] };
  function maps() {
    const t = T(), order = sites.filter((x) => x.s.x !== undefined).sort((a, b) => b.sv - a.sv);
    [["#mapPlan", "plan", t.dPlan], ["#mapMine", "ours", t.dMine]].forEach(([id, w, name]) => {
      const svg = $(id); svg.setAttribute("viewBox", VIEW);
      if (!svg.firstChild) svg.innerHTML = D.outline.map((o) => `<path class="land${OPEN[o.name] ? " open" : ""}" d="${o.path}"/>`).join("") + `<g class="names"></g>` +
        order.map((x) => { const r = Math.sqrt(x.sv) * 0.33 + 1.2, a = `cx="${x.s.x}" cy="${x.s.y}" r="${r.toFixed(1)}"`; return `<g class="site" data-key="${x.key}"><circle class="hollow" ${a}/><circle class="lit" ${a}/></g>`; }).join("") + `<circle class="ring" r="0"/>`;
      svg.querySelector(".names").innerHTML = Object.entries(OPEN).map(([n, p]) => `<text x="${p[0]}" y="${p[1]}" text-anchor="middle">${n}</text>`).join("");
      let done = 0;
      svg.querySelectorAll(".site").forEach((g) => { const x = sites.find((q) => q.key === g.dataset.key), k = share(x, w, year); g.lastChild.style.opacity = k ? 0.55 + 0.45 * k : 0; });
      sites.forEach((x) => { if (share(x, w, year) > 0.999) done++; });
      svg.setAttribute("aria-label", fill(t.mapLabel, { t: name, y: year, n: done, all: sites.length }));
      const c = sites.find((x) => x.key === chosen), ring = svg.querySelector(".ring");
      if (c && c.s.x !== undefined) { ring.setAttribute("cx", c.s.x); ring.setAttribute("cy", c.s.y); ring.setAttribute("r", Math.sqrt(c.sv) * 0.33 + 5); } else ring.setAttribute("r", 0);
    });
    const P = saved(best, "plan", year), O = saved(best, "own", year);
    $("#nPlan").innerHTML = nf(P) + " <small>" + t.unit + "</small>"; $("#nMine").innerHTML = nf(O) + " <small>" + t.unit + "</small>";
    $("#diff").textContent = year === 2025 ? t.diff0 : year === 2045 ? fill(t.diffEnd, facts()) : fill(t.diff, { y: year, d: nf(O - P), s: nf(Math.round((O - P) / school[school.length >> 1])) });
    $$("#years button").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.year === year));
  }
  function stop() { clearInterval(timer); timer = 0; $("#play").textContent = T().play; }
  $("#years").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { stop(); year = +b.dataset.year; maps(); } });
  $("#play").addEventListener("click", () => {
    if (timer) return stop();
    year = 2025; maps(); $("#play").textContent = T().pause;
    timer = setInterval(() => { year += 5; maps(); if (year >= 2045) stop(); }, 1600);
  });
  $$("#mapPlan,#mapMine").forEach((m) => {
    m.addEventListener("click", (e) => { const g = e.target.closest(".site"); if (g) { choose(g.dataset.key); $("#finder").scrollIntoView(); } });
    m.addEventListener("pointermove", (e) => { const g = e.target.closest(".site"); if (!g) return hide(); const x = sites.find((q) => q.key === g.dataset.key); show(e, `<strong>${esc(label(x.s))}</strong><br>${esc(x.s.address)}<br>${nf(x.sv)} ${T().unit}`); });
    m.addEventListener("pointerleave", () => hide());
  });

  /* ---------- school search ---------- */
  const plain = (x) => x.toLowerCase().replace(/ß/g, "ss").replace(/strasse/g, "str").replace(/[^a-z0-9äöü]/g, "");
  const matches = (s, q) => [s.address, s.address.replace(/\d+\//, ""), s.place, ...s.buildings.map((b) => b.name)].some((x) => plain(x || "").includes(q));
  function hits() {
    const q = plain($("#school").value), list = q.length < 2 ? [] : sites.filter((x) => matches(x.s, q)), box = $("#hits");
    box.hidden = !list.length;
    box.innerHTML = list.slice(0, 8).map((x) => `<li><button type="button" data-key="${x.key}"><b>${esc(label(x.s))}</b> <span>${esc(x.s.place ? x.s.address + ", " : "")}${esc(x.d.name)}</span></button></li>`).join("");
    $("#hitCount").textContent = q.length < 2 ? "" : list.length ? fill(list.length > 8 ? T().hitsMore : T().hits, { n: list.length }) : T().none;
  }
  const spanOf = (ps) => [...new Set(ps)].sort().map(dash).join(", ");
  function card() {
    const t = T(), x = sites.find((q) => q.key === chosen); if (!x) { $("#card").innerHTML = ""; return; }
    const cells = (w) => D.districts[0].periods.map((p) => { const n = x[w].filter((q) => q === p).length; return `<td class="${n ? "is " + w : ""}">${n ? "●" : ""}<span class="vh">${n ? t.yes : t.no}</span></td>`; }).join("");
    const locked = x.plan.every((p) => p === M.LOCKED), a = mean(x.plan), b = mean(x.ours), open = (w) => spanOf(x[w].filter((p) => p !== M.LOCKED));
    const spread = new Set(x.plan.filter((p) => p !== M.LOCKED)).size > 1 && new Set(x.ours.filter((p) => p !== M.LOCKED)).size === 1;
    const line = locked ? t.sLocked : x.kept ? t.sKept : fill(spread ? t.sMixed : b < a ? t.sEarlier : b > a ? t.sLater : t.sSame, { a: open("ours"), b: open("plan") });
    $("#card").innerHTML = `<article class="card"><p class="small">${esc(x.d.name)}${x.s.place ? ", " + esc(x.s.address) : ""}</p><h3>${esc(label(x.s))}</h3><p class="verdict">${esc(line)}</p>
      <div class="scroll" tabindex="0" role="group" aria-label="${esc(t.findTitle)}"><table class="when"><thead><tr><td></td>${D.districts[0].periods.map((p) => `<th scope="col"><span class="long">${dash(p)}</span><span class="short" aria-hidden="true">’${p.slice(2, 4)}–${p.slice(7)}</span></th>`).join("")}</tr></thead><tbody><tr><th scope="row">${t.cPlanRow}</th>${cells("plan")}</tr><tr><th scope="row">${t.cMineRow}</th>${cells("ours")}</tr></tbody></table></div>
      <p>${esc(fill(t.sFacts, { s: nf(x.sv), c: nf(costs(x.s) / 1e6, 1) }))}${x.rank && !x.kept ? " " + esc(fill(t.sRank, { r: x.rank, n: x.of })) : ""}</p>${x.use !== null && x.sv > x.use ? `<p class="warnline">${esc(fill(t.sOver, { u: nf(x.use) }))}</p>` : ""}
      <p class="btns"><button type="button" id="copy">${t.copy}</button> <button type="button" id="adjust">${t.adjust}</button></p></article>`;
  }
  function choose(key) {
    chosen = key; card(); maps();
    const u = new URL(location); u.searchParams.set("ort", key); try { history.replaceState(null, "", u); } catch (e) { /* file:// or embedded */ }
  }
  $("#school").addEventListener("input", hits);
  $("#hits").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; choose(b.dataset.key); $("#hits").hidden = true; $("#school").focus(); });
  $("#card").addEventListener("click", (e) => {
    if (e.target.id === "copy") {
      const u = new URL(location); u.searchParams.set("ort", chosen); u.searchParams.set("lang", lang); u.hash = "finder";
      const ok = () => { e.target.textContent = T().copied; };
      if (navigator.clipboard) navigator.clipboard.writeText(u.href).then(ok, () => prompt("", u.href)); else prompt("", u.href);
    }
    if (e.target.id === "adjust") { const x = sites.find((q) => q.key === chosen); now = x.d.id; $("#listBox").open = true; drawDistricts(); $("#q").value = x.s.address; draw(); $("#q").scrollIntoView({ block: "center" }); $("#q").focus({ preventScroll: true }); }
  });

  /* ---------- the small swap ---------- */
  function swapView() {
    const t = T(), li = (g) => { const x = sites.find((q) => q.s === g.site); return `<li><button type="button" class="link" data-key="${x.key}">${esc(label(g.site))}</button> <span>${nf(g.saving)} ${t.unitShort}, ${nf(g.cost / 1e6, 1)} ${lang === "de" ? "Mio. €" : "€ million"}</span></li>`; };
    $("#swap").innerHTML = swaps.map((s, i) => `<div class="panel"><h3>${esc(fill(t.swapSum, { d: D.districts[i].name, p: pct(s.gain / s.plan) }))}</h3><div class="two"><div><h4>↑ ${t.swapIn}</h4><ul>${s.ins.map(li).join("")}</ul></div><div><h4>↓ ${t.swapOut}</h4><ul>${s.outs.map(li).join("")}</ul></div></div></div>`).join("");
  }
  $("#swap").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { choose(b.dataset.key); $("#finder").scrollIntoView(); } });

  /* ---------- the planning tool ---------- */
  const here = () => districts.find((d) => d.id === now);
  function drawDistricts() {
    $("#districts").innerHTML = districts.map((d) => `<label><input type="radio" name="district" value="${d.id}"${d.id === now ? " checked" : ""}><span>${esc(d.name)}</span></label>`).join("");
  }
  function options() {
    const f = $("#controls").elements;
    return { order: f.order.value, together: f.together.checked, listedLast: f.listedLast.checked, cap: f.cap.checked, energyOnly: f.energyOnly.checked, moveOpen: !f.fixed.checked, first: own(first), later: own(later) };
  }
  function strip(groups, y, name) {
    const W = 1000, H = 150, k = W / sum(R.budget, Number), top = Math.max(...R.official.concat(R.mine).map((g) => g.saving / g.cost));
    let x = 0, s = `<text class="h" x="0" y="${y + 14}">${esc(name)}</text>`;
    groups.forEach((g) => {
      const w = g.cost * k, h = Math.max(1, (H * g.saving) / g.cost / top);
      s += `<rect class="b${g.period === 0 ? " first" : ""}" data-id="${g.site.id}" x="${x.toFixed(2)}" y="${(y + 24 + H - h).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}"/>`; x += w;
    });
    return s + `<line class="base" x1="0" x2="${W}" y1="${y + 24 + H}" y2="${y + 24 + H}"/>`;
  }
  function strips() {
    const t = T(), total = sum(R.budget, Number), mine = R.mine.slice().sort((a, b) => a.period - b.period || b.saving / b.cost - a.saving / a.cost);
    let s = strip(R.official, 0, t.rowPlan) + strip(options().order === "value" ? mine : R.mine, 200, t.rowMine), c = 0;
    R.budget.forEach((b, i) => {
      const x0 = (1000 * c) / total; c += b; const x1 = (1000 * c) / total;
      if (i < R.budget.length - 1) s += [24, 224].map((y) => `<line class="t" x1="${x1}" x2="${x1}" y1="${y}" y2="${y + 150}"/>`).join("");
      s += i ? `<text x="${(x0 + x1) / 2}" y="394" text-anchor="middle">${dash(R.periods[i])}</text>` : `<text x="0" y="394">${dash(R.periods[0])}</text>`;
    });
    $("#strips").innerHTML = `<svg viewBox="0 0 1000 420" aria-hidden="true">${s}<text x="1000" y="414" text-anchor="end">${nf(total / 1e6)} ${esc(t.money)}</text></svg>`;
  }
  function bars() {
    const t = T(), max = R.plan[R.plan.length - 1], b = (x, c, l) => `<div class="hb"><i style="width:calc(var(--bar) * ${(x / max).toFixed(4)});background:var(--${c})"></i><span><b>${nf(x)}</b> ${esc(l)}</span></div>`;
    $("#bars").innerHTML = R.periods.map((p, i) => `<div class="g"><span class="y">${fill(t.until, { y: p.slice(5) })}</span><div class="pair">${b(R.plan[i], "plan", t.lgPlan)}${b(R.own[i], "mine", t.bMine)}</div></div>`).join("");
  }
  function table() {
    const t = T(), d = here(), q = plain($("#q").value), mine = new Map(), rank = new Map(), F1 = own(first), L1 = own(later);
    R.mine.forEach((g, i) => { if (!mine.has(g.site.id)) { mine.set(g.site.id, []); rank.set(g.site.id, i); } mine.get(g.site.id).push(R.periods[g.period]); });
    const kept = new Set(R.kept.map((g) => g.site.id));
    let list = d.sites.slice().sort((a, b) => (rank.has(a.id) ? rank.get(a.id) : 1e4) - (rank.has(b.id) ? rank.get(b.id) : 1e4));
    if (q) list = list.filter((s) => matches(s, q));
    const shown = all || q ? list : list.slice(0, 10);
    const row = (s) => {
      const open = mine.get(s.id), sv = saves(s), co = costs(s), plan = s.buildings.map((b) => b.period), cur = (open || []).concat(plan.filter((p) => p === M.LOCKED));
      const btn = (set, k) => `<button type="button" data-set="${k}" data-id="${s.id}" aria-pressed="${set.has(s.id)}" aria-label="${esc(t[k] + ": " + s.address)}">${esc(t[k])}</button>`;
      const early = open && cur.slice().sort()[0] < plan.slice().sort()[0], sub = s.place || (s.buildings.length === 1 ? s.buildings[0].name : fill(t.buildings, { n: s.buildings.length }));
      return `<tr><td>${esc(s.address)}<small>${esc(sub)}</small></td><td class="n">${nf(sv)}</td><td class="n">${nf(co / 1e6, 1)}</td><td class="n">${nf(co / sv)}</td><td>${spanOf(plan)}</td><td class="${early ? "up" : ""}">${spanOf(cur)}${early ? " ↑" : ""}</td><td>${!open || kept.has(s.id) ? `<span class="small">${t.fixedNote}</span>` : btn(F1, "first") + btn(L1, "later")}</td></tr>`;
    };
    $("#list").innerHTML = `<thead><tr><th scope="col">${t.cSite}</th><th scope="col" class="n">${t.cSaving}</th><th scope="col" class="n">${t.cCost}</th><th scope="col" class="n">${t.cPer}</th><th scope="col">${t.cPlan}</th><th scope="col">${t.cMine}</th><th scope="col">${t.cAct}</th></tr></thead><tbody>${shown.map(row).join("") || `<tr><td colspan="7">${t.none}</td></tr>`}</tbody>`;
    $("#more").hidden = !!q || list.length <= 10; $("#more").textContent = all ? t.showLess : fill(t.showAll, { n: list.length });
  }
  function doubt() {
    const t = T(), s = +$("#spread").value;
    $("#spreadOut").textContent = "±" + s + (lang === "de" ? "\u00a0%" : "%");
    if (options().order === "plan") { $("#doubt").textContent = t.doubtPlan; return; }
    const r = M.stress(R, s / 100, 1000);
    $("#doubt").textContent = fill(t.doubtRes, { n: nf(Math.round(r.ahead * 1000)), low: signed(r.low), high: signed(r.high) });
  }
  function draw() {
    const o = options(), t = T(), E = $("#controls").elements;
    E.together.disabled = E.listedLast.disabled = E.fixed.disabled = o.order === "plan";
    R = M.run(here(), o);
    const d = R.own[0] / R.plan[0] - 1;
    $("#result").textContent = o.order === "plan" ? t.resSame : fill(d >= 0 ? t.resMore : t.resLess, { y: R.periods[0].slice(5), a: nf(R.own[0]), b: nf(R.plan[0]), p: pct(d) });
    strips(); bars(); table(); doubt();
  }
  $("#controls").addEventListener("change", (e) => { if (e.target.name === "district") { now = e.target.value; all = false; $("#q").value = ""; } draw(); });
  $("#controls").addEventListener("submit", (e) => e.preventDefault());
  $("#spread").addEventListener("input", doubt); $("#q").addEventListener("input", table);
  $("#more").addEventListener("click", () => { all = !all; table(); });
  $("#reset").addEventListener("click", () => { own(first).clear(); own(later).clear(); draw(); });
  $("#list").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-set]"); if (!b) return;
    const id = +b.dataset.id, A = own(first), B = own(later), set = b.dataset.set === "first" ? A : B, had = set.has(id);
    A.delete(id); B.delete(id); if (!had) set.add(id);
    draw(); const again = $(`button[data-set="${b.dataset.set}"][data-id="${id}"]`); if (again) again.focus();
  });

  /* ---------- plan against meter ---------- */
  function scatter() {
    const t = T(), S = 1600, W = 640, H = 460, L = 62, B = 52, px = (v) => L + (Math.min(v, S) / S) * (W - L - 12), py = (v) => H - B - (Math.min(v, S) / S) * (H - B - 14), tick = [0, 500, 1000, 1500];
    const inside = metered.filter((x) => x.use <= S && x.sv <= S), top = over.slice(0, 3), out = metered.length - inside.length;
    $("#scatter").innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><path class="toomuch" d="M${px(0)} ${py(0)}L${px(S)} ${py(S)}L${px(0)} ${py(S)}Z"/>` +
      tick.map((v) => `<line class="grid" x1="${L}" x2="${W - 12}" y1="${py(v)}" y2="${py(v)}"/><text x="${L - 8}" y="${py(v) + 4}" text-anchor="end">${nf(v)}</text><text x="${px(v)}" y="${H - B + 18}" text-anchor="middle">${nf(v)}</text>`).join("") +
      `<line class="limit" x1="${px(0)}" y1="${py(0)}" x2="${px(S)}" y2="${py(S)}"/><text class="h" transform="translate(${px(700)} ${py(615)}) rotate(${(-Math.atan2(H - B - 14, W - L - 12) * 180) / Math.PI})">${t.axLine}</text>` +
      inside.map((x) => `<circle data-key="${x.key}" class="${x.sv > x.use ? "over" : "under"}" cx="${px(x.use).toFixed(1)}" cy="${py(x.sv).toFixed(1)}" r="5.5"/>`).join("") +
      top.map((x) => `<text class="h" x="${px(x.use) + (x.use > 1000 ? -9 : 9)}" y="${py(x.sv) + 4}" text-anchor="${x.use > 1000 ? "end" : "start"}">${esc(label(x.s))}</text>`).join("") +
      `<text x="${W - 12}" y="${H - 8}" text-anchor="end">${t.axUse}${out ? " (" + out + " > " + nf(S) + ")" : ""}</text><text x="0" y="0" transform="translate(13 ${py(S)}) rotate(-90)" text-anchor="end">${t.axPlan}</text></svg>`;
    $("#meter").innerHTML = `<thead><tr><th scope="col">${t.cSite}</th><th scope="col">${t.cDistrict}</th><th scope="col" class="n">${t.mPlan}</th><th scope="col" class="n">${t.mUse}</th></tr></thead><tbody>${over.map((x) => `<tr><td>${esc(label(x.s))}${x.s.place ? `<small>${esc(x.s.address)}</small>` : ""}</td><td>${esc(x.d.name)}</td><td class="n">${nf(x.sv)}</td><td class="n">${nf(x.use)}</td></tr>`).join("")}</tbody>`;
  }
  $("#scatter").addEventListener("pointermove", (e) => { const c = e.target.closest("circle"); if (!c) return hide(); const x = sites.find((q) => q.key === c.dataset.key); show(e, `<strong>${esc(label(x.s))}</strong><br>${T().mPlan}: ${nf(x.sv)}<br>${T().mUse}: ${nf(x.use)}`); });
  $("#scatter").addEventListener("pointerleave", () => hide());

  /* ---------- the twelve districts ---------- */
  const level = (d) => (d.mwh && d.cost && d.period ? (d.portal ? 2 : 1) : 0);
  function twelve() {
    const t = T(), yn = (v) => `<td class="${v ? "yes" : "no"}">${v ? t.yes : t.no}</td>`, of = (n) => window.DISTRICTS.find((d) => d.n === n), svg = $("#berlin");
    const at = { Mitte: [410, 290], Pankow: [505, 165], Neukölln: [505, 520], "Friedrichshain-Kreuzberg": [487, 365], Reinickendorf: [325, 150], Spandau: [140, 330], "Charlottenburg-Wilmersdorf": [272, 400], "Steglitz-Zehlendorf": [210, 580], "Tempelhof-Schöneberg": [432, 575], "Treptow-Köpenick": [760, 610], "Marzahn-Hellersdorf": [745, 340], Lichtenberg: [625, 300] };
    svg.setAttribute("viewBox", "0 0 1000 830"); svg.setAttribute("aria-label", t.twelveMap);
    svg.innerHTML = `<defs><pattern id="hatch" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="14" height="14" class="hbg"/><rect width="6" height="14" class="hfg"/></pattern></defs>` +
      D.outline.map((o) => `<path class="l${level(of(o.name))}" d="${o.path}"/>`).join("") + D.outline.map((o) => `<g class="tag"><circle cx="${at[o.name][0]}" cy="${at[o.name][1]}" r="24"/><text x="${at[o.name][0]}" y="${at[o.name][1] + 9}" text-anchor="middle">${window.DISTRICTS.findIndex((d) => d.n === o.name) + 1}</text></g>`).join("");
    const sorted = window.DISTRICTS.map((d, i) => ({ d, i })).sort((a, b) => level(b.d) - level(a.d) || a.i - b.i);
    $("#open").innerHTML = `<thead><tr><th scope="col">${t.tDistrict}</th><th scope="col">${t.tAsOf}</th><th scope="col">${t.tPortal}</th><th scope="col">${t.tFormat}</th><th scope="col">${t.tMwh}</th><th scope="col">${t.tCost}</th><th scope="col">${t.tPeriod}</th></tr></thead>` +
      [2, 1, 0].map((l) => `<tbody><tr class="group"><th colspan="7" scope="colgroup"><i class="k l${l}"></i> ${t["k" + l]}</th></tr>${sorted.filter((x) => level(x.d) === l).map(({ d, i }) => `<tr><td>${i + 1}. ${d.n}</td><td>${d.asOf || (d.format ? t.unknown : "–")}</td>${yn(d.portal)}<td>${d.format || "–"}</td>${yn(d.mwh)}${yn(d.cost)}${yn(d.period)}</tr>`).join("")}</tbody>`).join("");
  }

  /* ---------- own data ---------- */
  function fileMsg() { $("#fileMsg").textContent = fill(T()[fileState.k], fileState) + (fileState.s ? fill(T().ownSkip, fileState) : ""); }
  $("#file").addEventListener("change", (e) => {
    const f = e.target.files[0]; if (!f) return;
    f.arrayBuffer().then((raw) => {
      try {
        let x; try { x = new TextDecoder("utf-8", { fatal: true }).decode(raw); } catch (err) { x = new TextDecoder("windows-1252").decode(raw); } // older Excel files
        const d = M.fromCSV(x);
        const at = districts.findIndex((q) => q.id === "own"); if (at < 0) districts.push(d); else districts[at] = d;
        delete first.own; delete later.own; now = "own"; fileState = { k: "ownOk", name: d.name, n: d.sites.length, s: d.skipped }; drawDistricts(); draw();
      } catch (err) { fileState = { k: "ownBad", e: err.message }; }
      fileMsg(); e.target.value = "";
    });
  });

  /* ---------- tooltip, language, start ---------- */
  const tip = $("#tip");
  function hide() { tip.hidden = true; $$("rect.hit").forEach((e) => e.classList.remove("hit")); }
  function show(e, html) {
    tip.innerHTML = html; tip.hidden = false;
    tip.style.left = Math.max(8, Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8)) + "px"; tip.style.top = Math.max(8, e.clientY - tip.offsetHeight - 12) + "px";
  }
  $("#strips").addEventListener("pointermove", (e) => {
    const r = e.target.closest("rect.b"); hide(); if (!r) return;
    const t = T(), s = here().sites[+r.dataset.id], sv = saves(s), co = costs(s);
    $$(`rect[data-id="${s.id}"]`).forEach((x) => x.classList.add("hit"));
    show(e, `<strong>${esc(label(s))}</strong><br>${esc(s.address)}<br>${nf(sv)} ${esc(t.unit)}<br>${nf(co / 1e6, 1)} ${lang === "de" ? "Mio. €" : "€ million"}`);
  });
  $("#strips").addEventListener("pointerleave", () => hide()); addEventListener("scroll", () => hide(), { passive: true });
  $("#lang").addEventListener("click", () => { lang = lang === "de" ? "en" : "de"; const u = new URL(location); u.searchParams.set("lang", lang); try { history.replaceState(null, "", u); } catch (e) { /* file:// */ } words(); draw(); });
  if (!sites.some((x) => x.key === chosen)) chosen = "ts-51";
  words(); draw();
})();
