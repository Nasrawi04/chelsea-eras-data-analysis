const $ = s => document.querySelector(s);
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const WIN = "#5b9bff", DRAW = "#7486ab", LOSS = "#f2c14e", TEXT = "#eef3fc", SOFT = "#a9b8d6";
const signed = (x, d = 2) => (x < 0 ? "−" : x > 0 ? "+" : "") + Math.abs(x).toFixed(d);
const th = n => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
const nice = d => d3.utcFormat("%-d %B %Y")(d);
const list = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a.at(-1);
gsap.registerPlugin(ScrollTrigger);

const tip = $("#tip");
function showTip(html, e) {
  tip.innerHTML = html; tip.style.opacity = 1;
  const b = tip.getBoundingClientRect();
  tip.style.transform = `translate(${Math.max(8, Math.min(innerWidth - b.width - 8, e.clientX + 14))}px,${Math.max(8, e.clientY - b.height - 14)}px)`;
}
const hideTip = () => { tip.style.opacity = 0; };
addEventListener("scroll", hideTip, { passive: true });
const redraw = [];

d3.json("data/site.json").then(data => {
  const matches = data.matches.map((r, i) => Object.assign(Object.fromEntries(data.match_columns.map((c, k) => [c, r[k]])), { i, date: new Date(r[0]) }));
  matches.forEach((m, i) => { m.form = i < 9 ? null : d3.mean(matches.slice(i - 9, i + 1), x => x.pts - x.typical_pts); });
  const managers = data.managers, bySpell = new Map(managers.map(m => [m.spell, m]));
  wall(matches, data.seasons, bySpell, story(matches, data.seasons, managers));
  countUp(); ranking(managers); compare(matches, managers); change(data.bad_runs); table(data.seasons, matches, bySpell);
  let w = innerWidth, wait;
  addEventListener("resize", () => {
    if (innerWidth === w) return;       // phone address bars change height only
    clearTimeout(wait);
    wait = setTimeout(() => { w = innerWidth; hideTip(); redraw.forEach(f => f()); ScrollTrigger.refresh(); }, 150);
  });
  ScrollTrigger.create({ trigger: ".step", start: "top bottom", endTrigger: "footer", end: "bottom top", toggleClass: { targets: ".top", className: "on" } });
  ScrollTrigger.refresh();
}).catch(err => {
  console.error(err);
  $("#lead").textContent = "The data didn't load. If you opened this file directly, start a small local server instead (see the README).";
});

function story(matches, seasons, managers) {
  const formed = matches.filter(m => m.form != null), best = d3.greatest(formed, m => m.form), low = d3.least(formed, m => m.form);
  const top = d3.greatest(managers.filter(m => m.enough), m => m.above_typical), titles = seasons.filter(s => s.position === 1);
  const run = m => { const ten = matches.slice(m.i - 9, m.i + 1); return ["pts", 3, 1, 0].map((v, k) => k ? ten.filter(x => x.pts === v).length : d3.sum(ten, x => x.pts)); };
  $("#lead").textContent = `${d3.format(",")(matches.length)} league matches, 34 seasons and ${managers.length} spells in charge. Who did better than a typical Chelsea side, and does changing the manager help?`;
  $("#b-titles").textContent = titles.length + " titles";
  $("#t-titles").innerHTML = `Chelsea won the league in ${list(titles.map(s => s.season))}. The best was 2004-05: 95 points and only 15 goals let in.`.replace(/\d{4}-\d\d/g, "<span class=nb>$&</span>");
  const b = run(best), l = run(low);
  $("#b-form").textContent = signed(best.form);
  $("#t-form").textContent = `Each bar is the last ten matches, in points a match against what a typical Chelsea side would get from the same fixtures. Up to ${nice(best.date)}, Chelsea won ${b[1] === 10 ? "all ten" : b[1] + " of ten"}.`;
  $("#b-best").textContent = signed(top.above_typical);
  $("#t-best").textContent = `Across ${top.matches} matches from ${top.years}, Chelsea won ${top.above_typical.toFixed(2)} more points a match than a typical side. No other spell of at least 19 matches was higher.`;
  $("#b-low").textContent = signed(low.form);
  $("#t-low").textContent = `In the ten matches up to ${nice(low.date)}, Chelsea ${l[1] ? `won ${l[1]}, drew ${l[2]} and lost ${l[3]}` : `won none, drew ${l[2]} and lost ${l[3]}`}. They still finished ${th(seasons.find(s => s.season_id === low.season_id).position)}.`;
  return { best, low, top };
}

// Every match is one rectangle. It is a square in the wall, then a bar in the form chart.
function wall(matches, seasons, bySpell, key) {
  const canvas = $("#wall"), ctx = canvas.getContext("2d"), n = matches.length;
  const seen = {}; matches.forEach(m => { m.row = seen[m.season_id] = (seen[m.season_id] ?? -1) + 1; });
  const champs = new Set(seasons.filter(s => s.position === 1).map(s => s.season_id));
  const rgb = c => { const k = d3.rgb(c); return [k.r, k.g, k.b]; }, cw = rgb(WIN), cd = rgb(DRAW), cl = rgb(LOSS);
  const F = 8, now = new Float32Array(n * F), from = new Float32Array(n * F), to = new Float32Array(n * F);
  let W, H, box, state = "bowl", labels = 1, tween, y0, bowl = 1, spin = .5, lean = 0, leanTo = 0, lit = still ? 1 : 0, eye, order = d3.range(n);
  const SIN = Math.sin(.74), COS = Math.cos(.74), RZ = .74, champYears = [...champs];
  // The stadium: 34 blocks of seats, one per season, filled from the pitch upwards.
  const seats = matches.map(m => {
    const col = m.row % 8, row = Math.floor(m.row / 8), a = ((m.season_id - 1992) + (col + .5) / 8 * .88 + .06) / 34 * Math.PI * 2, up = row > 2 ? 1 : 0;
    return { a, f: .6 + row * .064 + up * .03, y: .03 + row * .03 + up * .07 };
  });
  function project(a, f, y) {
    // A rounded rectangle, like a real ground
    const c = Math.cos(a), s = Math.sin(a), k = f / Math.pow(Math.abs(c) ** 3 + Math.abs(s) ** 3, 1 / 3);
    return flat(c * k, y, s * k * RZ);
  }
  function flat(X, y, Z) {
    const g = spin + lean, x = X * Math.cos(g) - Z * Math.sin(g), z = X * Math.sin(g) + Z * Math.cos(g), p = 1 / (1 - z * .24);
    return [eye.x + x * eye.s * p, eye.y + (z * SIN - y * COS) * eye.s * p, p, z];
  }
  function seatRects() {
    for (let i = 0; i < n; i++) {
      const q = seats[i], m = matches[i], [x, y, p, z] = project(q.a, q.f, q.y), w = eye.s * .0172 * p, c = m.pts === 3 ? cw : m.pts ? cd : cl;
      const age = Math.max(0, Math.min(1, lit * 1.5 - i / n * .5)), glow = m.pts === 3 ? 1 : .8;
      to.set([x - w / 2, y - w * 1.15 - (1 - age) * 90, w, w * 1.2, c[0], c[1], c[2], age * glow * (.62 + .38 * (z + 1) / 2)], i * F);
      q.z = z;
    }
    order.sort((a, b) => seats[a].z - seats[b].z);
  }
  function ground() {
    // floodlight haze, pitch and the title beams, faded out as the seats fly away
    ctx.save(); ctx.globalAlpha = bowl * Math.min(1, lit * 1.4);
    const haze = ctx.createRadialGradient(eye.x, eye.y, 0, eye.x, eye.y, eye.s * 1.25);
    haze.addColorStop(0, "rgba(64,122,235,.42)"); haze.addColorStop(.55, "rgba(38,84,180,.2)"); haze.addColorStop(1, "rgba(10,22,51,0)");
    ctx.fillStyle = haze; ctx.fillRect(0, 0, W, H);
    const path = (pts, close = true) => { ctx.beginPath(); pts.forEach(([x, z], i) => { const q = flat(x, 0, z); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); if (close) ctx.closePath(); };
    const A = .44, B = .27, ring = (cx, r) => d3.range(33).map(i => [cx + r * Math.cos(i / 16 * Math.PI), r * Math.sin(i / 16 * Math.PI)]);
    for (let i = 0; i < 8; i++) { const a = -A + i * A / 4; path([[a, -B], [a + A / 4, -B], [a + A / 4, B], [a, B]]); ctx.fillStyle = i % 2 ? "#1b4fa8" : "#1f59bb"; ctx.fill(); }
    // Two solid stands under the seats
    const loop = (f, y) => d3.range(73).map(i => project(i / 36 * Math.PI, f, y));
    [[.56, .77, 0, .1, "#0f2350", "#29488c"], [.785, .985, .16, .27, "#132c63", "#3a62b5"]].forEach(([f0, f1, y0, y1, fill, edge]) => {
      const inner = loop(f0, y0), outer = loop(f1, y1), foot = loop(f1, -.02);
      const trace = pts => pts.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]));
      ctx.beginPath(); trace(foot); trace(inner); ctx.fillStyle = "#0e2150"; ctx.fill("evenodd"); if (y0) { ctx.beginPath(); trace(foot); ctx.lineWidth = 1; ctx.strokeStyle = "#23407d"; ctx.stroke(); }
      ctx.beginPath(); trace(outer); trace(inner); ctx.fillStyle = fill; ctx.fill("evenodd");
      ctx.lineWidth = 1; ctx.strokeStyle = edge; ctx.beginPath(); trace(outer); ctx.stroke(); ctx.beginPath(); trace(inner); ctx.stroke();
    });
    ctx.strokeStyle = "rgba(238,243,252,.8)"; ctx.lineWidth = 1.4;
    path([[-A, -B], [A, -B], [A, B], [-A, B]]); ctx.stroke(); path([[0, -B], [0, B]], false); ctx.stroke(); path(ring(0, .085)); ctx.stroke();
    [-1, 1].forEach(k => { path([[k * A, -.17], [k * (A - .14), -.17], [k * (A - .14), .17], [k * A, .17]], false); ctx.stroke(); path([[k * A, -.08], [k * (A - .05), -.08], [k * (A - .05), .08], [k * A, .08]], false); ctx.stroke(); });
    ctx.restore();
  }
  function beams() {
    const show = bowl * Math.max(0, Math.min(1, lit * 3 - 2)); if (!show) return;
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    champYears.forEach(y => {
      const a0 = (y - 1992 + .07) / 34 * Math.PI * 2, a1 = a0 + .86 / 34 * Math.PI * 2, tall = .5, l = project(a0, .98, .27), r = project(a1, .98, .27), L = project(a0, 1.03, .27 + tall), R = project(a1, 1.03, .27 + tall);
      const g = ctx.createLinearGradient(0, l[1], 0, L[1]); g.addColorStop(0, "rgba(120,176,255,.75)"); g.addColorStop(1, "rgba(91,155,255,0)");
      ctx.globalAlpha = show; ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(l[0], l[1]); ctx.lineTo(L[0], L[1]); ctx.lineTo(R[0], R[1]); ctx.lineTo(r[0], r[1]); ctx.fill();
    });
    ctx.restore(); ctx.save(); ctx.globalAlpha = show; ctx.fillStyle = TEXT; ctx.font = `700 ${phone() ? 12 : 15}px Archivo, sans-serif`; ctx.textAlign = "center";
    champYears.forEach(y => { const q = project((y - 1992 + .5) / 34 * Math.PI * 2, 1.02, .66); ctx.fillText(y + 1, q[0], q[1]); });
    ctx.restore();
  }
  const phone = () => innerWidth <= 800;
  function size() {
    const r = canvas.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
    W = r.width; H = r.height; canvas.width = W * d; canvas.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0);
  }
  function place(name) {
    eye = phone() ? { x: W * .5, y: H * .755, s: Math.min(W * .47, H * .27) } : { x: W * .7, y: H * .56, s: Math.min(W * .3, H * .53) };
    const isWall = name === "titles", edge = Math.max(20, (W - 1160) / 2);
    box = phone() ? { l: 20, r: W - 20, t: 84, b: H * .5 }
      : { l: Math.max(edge + 520, W * .46), r: W - edge, t: H * (isWall ? .1 : .17), b: H * (isWall ? .9 : .83) };
    const cx = (box.r - box.l) / 34, cy = (box.b - box.t) / 42, s = Math.min(cx, cy) * .78;
    y0 = d3.scaleLinear([-1.6, 1.4], [box.b, box.t]);
    const bw = (box.r - box.l) / n;
    if (name === "bowl") return seatRects();
    matches.forEach((m, i) => {
      const o = i * F, up = m.form >= 0, c = isWall ? (m.pts === 3 ? cw : m.pts ? cd : cl) : up ? cw : cl;
      let x, y, w, h, a = 1;
      if (isWall) {
        x = box.l + (m.season_id - 1992) * cx + (cx - s) / 2; y = box.t + m.row * cy + (cy - s) / 2; w = h = s;
        if (name === "titles" && !champs.has(m.season_id)) a = .13;
      } else {
        x = box.l + i * bw; w = bw + .35; y = y0(Math.max(0, m.form || 0)); h = Math.abs(y0(m.form || 0) - y0(0));
        if (name === "best") a = m.spell === key.top.spell ? 1 : .2;
        if (name === "low") a = Math.abs(i - key.low.i) < 14 ? 1 : .2;
        if (name === "form") a = Math.abs(i - key.best.i) < 10 ? 1 : .55;
      }
      to.set([x, y, w, h, c[0], c[1], c[2], a], o);
    });
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    if (bowl > 0) ground();
    for (let j = 0; j < n; j++) {
      const o = (bowl > 0 ? order[j] : j) * F;
      ctx.fillStyle = `rgba(${now[o + 4] | 0},${now[o + 5] | 0},${now[o + 6] | 0},${now[o + 7]})`;
      ctx.fillRect(now[o], now[o + 1], now[o + 2], now[o + 3]);
    }
    if (bowl > 0) beams();
    if (state === "bowl") return;
    ctx.globalAlpha = labels; ctx.fillStyle = SOFT; ctx.font = "400 13px Archivo, sans-serif"; ctx.textAlign = "center";
    const cx = (box.r - box.l) / 34;
    if (state === "titles") {
      const seq = champYears;
      seq.forEach((y, i) => { if (seq[i - 1] === y - 1) return; const two = seq[i + 1] === y + 1; const yr = v => phone() ? "’" + String(v).slice(2) : v; ctx.fillText(two ? `${yr(y + 1)}, ${String(y + 2).slice(2)}` : yr(y + 1), box.l + (y - 1992 + (two ? 1 : .5)) * cx, box.b + 20); });
    } else {
      ctx.fillStyle = TEXT; ctx.globalAlpha = labels * .5; ctx.fillRect(box.l, y0(0) - .5, box.r - box.l, 1); ctx.globalAlpha = labels;
      ctx.fillStyle = SOFT;
      [1995, 2005, 2015, 2025].forEach(y => { const m = matches.find(m => m.date.getUTCFullYear() === y); ctx.fillText(y, box.l + m.i / n * (box.r - box.l), box.b + 22); });
      ctx.textAlign = "left"; ctx.fillText("Above a typical Chelsea side", box.l, box.t - 6);
      ctx.fillText("Below", box.l, box.b - 2);
      const at = { form: [key.best.i, "December 2016", 1], low: [key.low.i, "December 1993", -1], best: [d3.mean(matches.filter(m => m.spell === key.top.spell), m => m.i), "Mourinho, 2004 to 2007", 1] }[state];
      if (at) {
        ctx.fillStyle = TEXT; ctx.font = "700 14px Archivo, sans-serif";
        const x = box.l + at[0] / n * (box.r - box.l), v = state === "best" ? d3.max(matches.filter(m => m.spell === key.top.spell), m => m.form) : matches[at[0]].form;
        const tw = ctx.measureText(at[1]).width; ctx.textAlign = "left";
        ctx.fillText(at[1], Math.max(box.l, Math.min(box.r - tw, state === "low" ? x + 14 : x - tw / 2)), state === "low" ? y0(v) + 4 : y0(v) - 9);
      }
    }
    ctx.globalAlpha = 1;
  }
  function go(name, instant) {
    if (name === state && !instant) return;
    tween?.kill(); from.set(now); state = name; place(name);
    if (instant || still) { now.set(to); labels = 1; bowl = +(name === "bowl"); return draw(); }
    const p = { t: 0 }, was = bowl;
    tween = gsap.to(p, { t: 1, duration: was || name === "bowl" ? 1.6 : 1.25, ease: "none", onUpdate() {
      bowl = name === "bowl" ? Math.max(was, p.t) : Math.max(0, was * (1 - p.t * 2.2));
      if (name === "bowl") seatRects();
      for (let i = 0; i < n; i++) {
        const e = gsap.parseEase("power3.inOut")(Math.max(0, Math.min(1, p.t * 1.45 - i / n * .45)));
        for (let k = 0, o = i * F; k < F; k++) now[o + k] = from[o + k] + (to[o + k] - from[o + k]) * e;
      }
      labels = Math.max(0, p.t * 3 - 2); draw();
    } });
  }
  const start = () => { size(); go(state, true); };
  start(); document.fonts.ready.then(draw); redraw.push(start);
  if (!still) {
    // Seats light up season by season, then the ground turns slowly while it is on screen.
    gsap.to({ v: 0 }, { v: 1, duration: 2.6, ease: "power1.inOut", onUpdate() { lit = this.targets()[0].v; } });
    let seen = true;
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe($(".stage"));
    gsap.ticker.add((t, ms) => {
      if (!seen || state !== "bowl" || document.hidden) return;
      spin += Math.min(ms, 50) * .00006; lean += (leanTo - lean) * .06;
      if (tween?.isActive()) return;
      seatRects(); now.set(to); bowl = 1; draw();
    });
    addEventListener("pointermove", e => { if (e.pointerType === "mouse") leanTo = (e.clientX / innerWidth - .5) * .5; }, { passive: true });
  }
  const steps = [...document.querySelectorAll(".step")];
  steps.forEach((el, i) => ScrollTrigger.create({ trigger: el, start: "top 60%", onEnter: () => go(el.dataset.step), onLeaveBack: () => go(i ? steps[i - 1].dataset.step : "bowl") }));
  canvas.addEventListener("pointermove", e => {
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let hit;
    if (state === "bowl") {
      let near = 12;
      for (const i of order) { const o = i * F, d = Math.hypot(now[o] + now[o + 2] / 2 - x, now[o + 1] + now[o + 3] / 2 - y); if (d <= near && now[o + 7] > .3) { near = d; hit = matches[i]; } }
    } else
    if (x >= box.l && x <= box.r && y >= box.t - 4 && y <= box.b + 4 && !tween?.isActive()) {
      if (state === "titles") {
        const s = 1992 + Math.floor((x - box.l) / (box.r - box.l) * 34), row = Math.floor((y - box.t) / (box.b - box.t) * 42);
        hit = matches.find(m => m.season_id === s && m.row === row);
      } else hit = matches[Math.min(n - 1, Math.floor((x - box.l) / (box.r - box.l) * n))];
    }
    if (!hit) return hideTip();
    const isWall = state === "bowl" || state === "titles", score = hit.home ? `Chelsea ${hit.gf}–${hit.ga} ${hit.opponent}` : `${hit.opponent} ${hit.ga}–${hit.gf} Chelsea`;
    showTip(isWall ? `<b>${score}</b>${nice(hit.date)}<br>${bySpell.get(hit.spell).label}` : `<b>${hit.form == null ? "Too early" : signed(hit.form) + " points a match"}</b>Last ten matches to ${nice(hit.date)}<br>${bySpell.get(hit.spell).label}`, e);
  });
  canvas.addEventListener("pointerleave", hideTip);
}

// Big numbers count up the first time they are seen.
function countUp() {
  if (still) return;
  document.querySelectorAll(".big").forEach(el => {
    const end = el.textContent, m = end.match(/[\d.]+/), d = (m[0].split(".")[1] || "").length, o = { v: 0 };
    ScrollTrigger.create({ trigger: el, start: "top 85%", once: true, onEnter: () => gsap.to(o, { v: +m[0], duration: 1.1, ease: "power2.out", onUpdate: () => { el.textContent = end.replace(m[0], o.v.toFixed(d)); }, onComplete: () => { el.textContent = end; } }) });
  });
}

function ranking(managers) {
  const rows = managers.filter(m => m.enough).sort((a, b) => b.above_typical - a.above_typical), up = rows.filter(m => m.low > 0), down = rows.filter(m => m.high < 0);
  const x = d3.scaleLinear([-1.05, 1.05], [0, 100]), words = ["No", "One", "Two", "Three", "Four", "Five", "Six"];
  $("#h-managers").textContent = `${words[up.length]} spells were clearly better than typical`;
  $("#t-managers").textContent = `${list(up.map(m => m.label))} were above it even at the low end of their likely range. ${list(down.map(m => m.label))} were clearly below. For the other ${rows.length - up.length - down.length}, the thin line crosses zero, so chance alone could explain the gap.`;
  $("#c-managers").innerHTML = rows.map(m => {
    const v = m.above_typical, a = x(Math.min(0, v)), w = Math.abs(x(v) - x(0));
    return `<button type="button" class="r ${m.low > 0 || m.high < 0 ? "sure" : ""}" data-s="${m.spell}" aria-label="${m.label}, ${m.matches} matches, ${signed(v)}, likely range ${signed(m.low)} to ${signed(m.high)}. Compare"><span>${m.label}<small>${m.matches}</small></span><span class="bar" style="--zero:${x(0)}%"><i style="left:${a}%;width:${w}%;background:${v >= 0 ? WIN : LOSS}"></i><u style="left:${x(m.low)}%;width:${x(m.high) - x(m.low)}%"></u></span><b>${signed(v)}</b></button>`;
  }).join("");
  document.querySelectorAll(".r").forEach(el => {
    const m = managers.find(m => m.spell === +el.dataset.s);
    el.onpointermove = e => { if (e.pointerType === "mouse") showTip(`<b>${m.label}, ${m.years}</b>${m.matches} league matches, ${m.ppg.toFixed(2)} points a match<br>Likely range ${signed(m.low)} to ${signed(m.high)}<br>Click to compare`, e); };
    el.onpointerleave = hideTip;
    el.onclick = () => { hideTip(); const s = $("#m1"); s.value = m.spell; s.sync(); s.dispatchEvent(new Event("change")); $("#compare").scrollIntoView(); };
  });
  if (!still) gsap.from(".ranks i", { scaleX: 0, transformOrigin: i => rows[i].above_typical >= 0 ? "left" : "right", duration: .8, stagger: .02, ease: "power3.out", scrollTrigger: { trigger: "#c-managers", start: "top 75%" } });
}

function compare(matches, managers) {
  const able = managers.filter(m => m.matches >= 9), paths = new Map(able.map(m => { let t = 0; return [m.spell, [{ n: 0, t: 0 }, ...matches.filter(x => x.spell === m.spell).map((x, i) => ({ n: i + 1, t: t += x.pts - x.typical_pts }))]]; }));
  const a = $("#m1"), b = $("#m2");
  [a, b].forEach((s, i) => {
    s.innerHTML = able.map(m => `<option value="${m.spell}">${m.label}</option>`).join("");
    s.value = able.find(m => m.label === ["José Mourinho (1)", "Antonio Conte"][i]).spell;
    dropdown(s); s.onchange = draw;
  });
  function draw() {
    const pick = [a, b].map(s => managers.find(m => m.spell === +s.value)), el = $("#c-compare"), W = el.clientWidth, H = el.clientHeight, M = { l: 34, r: 12, t: 12, b: 40 };
    const far = d3.max(pick, m => m.matches), all = pick.flatMap(m => paths.get(m.spell));
    const x = d3.scaleLinear([0, far], [M.l, W - M.r]), y = d3.scaleLinear([Math.min(-5, d3.min(all, d => d.t)), Math.max(5, d3.max(all, d => d.t))], [H - M.b, M.t]).nice(5);
    el.innerHTML = "";
    const svg = d3.select(el).append("svg").attr("role", "img").attr("aria-label", `Points gained on a typical side by match, for ${pick[0].label} and ${pick[1].label}. The table has the totals.`);
    svg.append("g").attr("class", "axis").attr("transform", `translate(${M.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - M.l - M.r)).tickFormat(d => signed(d, 0)));
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - M.b})`).call(d3.axisBottom(x).ticks(Math.min(6, far)).tickSize(0).tickPadding(10));
    svg.append("text").attr("x", W - M.r).attr("y", H - 2).attr("text-anchor", "end").attr("fill", SOFT).attr("font-size", 13).text("League matches in charge");
    svg.append("line").attr("x1", M.l).attr("x2", W - M.r).attr("y1", y(0)).attr("y2", y(0)).attr("stroke", SOFT);
    const line = d3.line(d => x(d.n), d => y(d.t)).curve(d3.curveMonotoneX);
    pick.forEach((m, i) => {
      const p = svg.append("path").datum(paths.get(m.spell)).attr("fill", "none").attr("stroke", [WIN, LOSS][i]).attr("stroke-width", 3).attr("stroke-linejoin", "round").attr("d", line);
      if (!still) { const L = p.node().getTotalLength(); p.attr("stroke-dasharray", L).attr("stroke-dashoffset", L); gsap.to(p.node(), { attr: { "stroke-dashoffset": 0 }, duration: .9, ease: "power2.out", onComplete: () => p.attr("stroke-dasharray", null) }); }
    });
    const mark = svg.append("line").attr("y1", M.t).attr("y2", H - M.b).attr("stroke", SOFT).attr("opacity", 0);
    svg.on("pointermove", e => {
      const n = Math.max(1, Math.min(far, Math.round(x.invert(d3.pointer(e)[0]))));
      mark.attr("x1", x(n)).attr("x2", x(n)).attr("opacity", 1);
      showTip(`<b>After ${n} ${n === 1 ? "match" : "matches"}</b>` + pick.map(m => `${m.label}: ${m.matches >= n ? signed(paths.get(m.spell)[n].t, 1) : "already gone"}`).join("<br>"), e);
    }).on("pointerleave", () => { mark.attr("opacity", 0); hideTip(); });
    const row = (name, f) => `<tr><th scope="row">${name}</th>${pick.map(m => `<td>${f(m)}</td>`).join("")}</tr>`;
    const short = pick.filter((m, i) => !m.enough && pick.indexOf(m) === i);
    $("#versus").innerHTML = `<table><thead><tr><td></td>${pick.map((m, i) => `<th scope="col"><span class="key" style="--k:${[WIN, LOSS][i]}">${m.label}</span></th>`).join("")}</tr></thead><tbody>` +
      row("Years", m => m.years) + row("League matches", m => m.matches) + row("Won", m => Math.round(m.won / m.matches * 100) + "%") + row("Points a match", m => m.ppg.toFixed(2)) + row("Against typical", m => signed(m.above_typical)) +
      row("Goals scored a match", m => (m.gf / m.matches).toFixed(2)) + row("Goals let in a match", m => (m.ga / m.matches).toFixed(2)) + `</tbody></table>` +
      (short.length ? `<p class="body">${list(short.map(m => m.label))}: fewer than 19 league matches, too few to judge.</p>` : "");
  }
  draw(); redraw.push(draw);
}

function change(runs) {
  const kinds = [["Kept manager", "#8a5a00"], ["Changed manager", "#1f5fd0"]], group = k => runs.filter(r => r.what_happened === k), avg = (k, f) => d3.mean(group(k), r => r[f]);
  const C = "Changed manager", K = "Kept manager";
  $("#t-change").textContent = `When the manager was changed, the matches after were ${signed(avg(C, "adj_after"))} points a match against typical. When the manager stayed, they were ${signed(avg(K, "adj_after"))}. Bad runs often end by themselves, so a bounce after a sacking isn't always the new manager's doing.`;
  $("#t-care").textContent = `This is a pattern, not proof. There are only ${runs.length} bad runs, ${group(C).length} with a change and ${group(K).length} without. The runs that ended in a change were worse to begin with, and a few runs overlap.`;
  function draw() {
    const el = $("#c-change"), W = el.clientWidth, H = el.clientHeight, M = { l: 44, r: 30, t: 14, b: 40 }, x = [M.l + 40, W - M.r - 40], y = d3.scaleLinear([-1.4, .6], [H - M.b, M.t]);
    el.innerHTML = "";
    const svg = d3.select(el).append("svg").attr("role", "img").attr("aria-label", `Changed manager: ${signed(avg(C, "adj_before"))} before, ${signed(avg(C, "adj_after"))} after. Kept manager: ${signed(avg(K, "adj_before"))} before, ${signed(avg(K, "adj_after"))} after.`);
    svg.append("g").attr("class", "axis").attr("transform", `translate(${M.l},0)`).call(d3.axisLeft(y).tickValues([-1, -.5, 0, .5]).tickSize(-(W - M.l - M.r)).tickFormat(d => signed(d, 1)));
    svg.append("line").attr("x1", M.l).attr("x2", W - M.r).attr("y1", y(0)).attr("y2", y(0)).attr("stroke", "#465679");
    svg.append("text").attr("class", "lbl").attr("x", M.l + 6).attr("y", y(0) - 8).text("Typical Chelsea side");
    [["Bad run", x[0]], ["Matches after", x[1]]].forEach(([t, p]) => svg.append("text").attr("class", "lbl").attr("x", p).attr("y", H - 8).attr("text-anchor", "middle").text(t));
    kinds.forEach(([k, c]) => {
      svg.append("g").selectAll("line").data(group(k)).join("line").attr("x1", x[0]).attr("x2", x[1]).attr("y1", r => y(r.adj_before)).attr("y2", r => y(r.adj_after)).attr("stroke", c).attr("stroke-width", 1.5).attr("opacity", .38);
      svg.append("g").selectAll("line").data(group(k)).join("line").attr("x1", x[0]).attr("x2", x[1]).attr("y1", r => y(r.adj_before)).attr("y2", r => y(r.adj_after)).attr("stroke", "transparent").attr("stroke-width", 12)
        .on("pointermove", (e, r) => showTip(`<b>${r.manager}, ${r.season}</b>${r.what_happened}<br>${signed(r.adj_before)} in the bad run<br>${signed(r.adj_after)} in the matches after`, e)).on("pointerleave", hideTip);
    });
    kinds.forEach(([k, c]) => {
      const p = [avg(k, "adj_before"), avg(k, "adj_after")], g = svg.append("g").style("pointer-events", "none");
      g.append("line").attr("x1", x[0]).attr("y1", y(p[0])).attr("x2", x[1]).attr("y2", y(p[1])).attr("stroke", c).attr("stroke-width", 6).attr("stroke-linecap", "round");
      p.forEach((v, i) => g.append("circle").attr("cx", x[i]).attr("cy", y(v)).attr("r", 8).attr("fill", c).attr("stroke", "#e6edfb").attr("stroke-width", 2));
      g.append("text").attr("class", "lbl").attr("x", x[0] - 14).attr("y", y(p[0]) + 5).attr("text-anchor", "end").text(signed(p[0]));
    });
    svg.append("text").attr("class", "lbl").attr("x", x[1] + 14).attr("y", y(avg(C, "adj_after")) + 5).text(signed(avg(C, "adj_after"), 1));
  }
  draw(); redraw.push(draw);
  if (!still) ScrollTrigger.create({ trigger: "#c-change", start: "top 70%", once: true, onEnter: () => {
    const L = "#c-change g line[opacity], #c-change line[stroke-width='6']";
    gsap.from(L, { attr: { x2: (i, el) => el.getAttribute("x1"), y2: (i, el) => el.getAttribute("y1") }, duration: 1.1, stagger: .03, ease: "power2.out" });
  } });
}

function table(seasons, matches, bySpell) {
  const who = d3.rollup(matches, v => [...new Set(v.map(m => bySpell.get(m.spell).label.replace(/ \(\d\)/, "")))].join(", "), m => m.season_id);
  const cols = [["Season", s => s.season_id, s => s.season], ["Finished", s => s.position, s => th(s.position)], ["Points", s => s.pts], ["Won", s => s.won], ["Drawn", s => s.drawn], ["Lost", s => s.lost], ["Scored", s => s.gf], ["Let in", s => s.ga],
    ["Against typical", s => s.pts - s.typical_points, s => signed(s.pts - s.typical_points, 0)], ["Managers", s => who.get(s.season_id)]];
  let by = 0, dir = -1;
  const draw = () => {
    const rows = [...seasons].sort((a, b) => dir * d3.ascending(cols[by][1](a), cols[by][1](b)) || b.season_id - a.season_id);
    $("#table").innerHTML = `<thead><tr>${cols.map((c, i) => `<th scope="col"${i === by ? ` aria-sort="${dir > 0 ? "ascending" : "descending"}"` : ""}><button type="button" data-i="${i}">${c[0]}</button></th>`).join("")}</tr></thead><tbody>${rows.map(s => `<tr${s.position === 1 ? ' class="champ"' : ""}>${cols.map(c => `<td>${(c[2] || c[1])(s)}</td>`).join("")}</tr>`).join("")}</tbody>`;
    $("#table").querySelectorAll("button").forEach(b => b.onclick = () => { const i = +b.dataset.i; if (i === by) dir = -dir; else { by = i; dir = [1, 9].includes(i) ? 1 : -1; } draw(); $(`#table button[data-i="${i}"]`).focus({ preventScroll: true }); });
  };
  draw();
}
