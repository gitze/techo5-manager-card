// Drives the demo in a headless Chrome. Without Chrome these tests are skipped, except in CI.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { cdp, chrome, close, mouse, open, run, thrown, wait } from "./chrome.mjs";

const opts = { skip: !chrome && !process.env.CI && "Chrome not found", timeout: 60000 };
const FILES = { "/dev/demo.html": "text/html", "/techo5-manager-card.js": "text/javascript" };
let server;

before(async () => {
  if (opts.skip) return;
  server = createServer(async (req, res) => {
    const path = req.url.split("?")[0];
    if (!FILES[path]) return res.writeHead(404).end();
    res.writeHead(200, { "content-type": FILES[path], "cache-control": "no-store" }).end(await readFile(new URL(`..${path}`, import.meta.url)));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  await open();
}, { timeout: 60000 });

after(async () => {
  await close();
  server?.close();
});

const demo = (name, query, fn) => test(name, opts, async () => {
  thrown.length = 0;
  await cdp("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/dev/demo.html?${query}` });
  for (let i = 0; ; i++) {
    await wait(100);
    if (await run("return !!N._model").catch(() => false)) break;
    assert.ok(i < 100, "the demo does not load");
  }
  await fn();
  assert.deepEqual(thrown, []);
});

demo("set for one Echo, own value, undo", "n=6", async () => {
  assert.deepEqual(await run(`await pick("Living"); await set("Treble", 4); button("Apply").click(); await until(() => own().length); return [values("Treble")[1], own().length, N._bar.innerText]`),
    ["4", 1, "Set: 1 change on 1 Echo\nClose\nUndo"]);
  assert.deepEqual(await run(`button("Undo").click(); await until(() => values("Treble")[1] === "1" && !own().length); return [values("Treble")[1], own()]`), ["1", []]);
});

demo("several confirmations store the own values together", "n=6", async () => {
  assert.deepEqual(await run(`button("Select several").click(); await wait(50); await pick("Living"); await pick("Kitchen"); await set("Treble", 4); button("Apply").click();
    await until(() => own().length === 2); return [own().length, values("Treble").filter((v) => v === "4").length]`), [2, 2]);
});

demo("a value the Echo does not take is no own value", "n=6", async () => {
  assert.deepEqual(await run(`use({ callService: async () => {} }); await pick("Living"); await set("Bass", 3); button("Apply").click(); await until(() => N._bar.innerText.includes("not confirmed"));
    await wait(700); return [N._bar.innerText.includes("not confirmed"), own()]`), [true, []]);
});

demo("a lost connection is named, and can be retried", "n=6", async () => {
  assert.deepEqual(await run(`use({ callService: () => Promise.reject({ type: "result", success: false, error: { code: 3, message: "Connection lost" } }) });
    await pick("Living"); await set("Bass", 3); button("Apply").click(); await wait(300); return [N._bar.innerText.includes("Living room: Connection lost"), !!button("Try again"), own()]`), [true, true, []]);
});

demo("mixed values brought to the same value one by one are no own values", "n=6", async () => {
  assert.deepEqual(await run(`cells("Bass").forEach((c, i) => state(c.id, String(i % 3))); await wait(50);
    for (const c of cells("Bass")) N._stage(N._model.rows.find((r) => r.name === "Bass"), [c], "5"); return staged()`), Array(6).fill(["5", false]));
  assert.deepEqual(await run(`N._staged.clear(); cells("Bass").forEach((c) => state(c.id, "0")); await wait(50);
    const some = cells("Bass").slice(0, 4); N._scope = new Set(some.map((c) => c.dev));
    N._stage(N._model.rows.find((r) => r.name === "Bass"), some, "5"); return staged()`), Array(4).fill(["5", true]), "a selection that differs from the rest is meant to");
});

demo("the first click counts after typing a text", "n=6", async () => {
  await run(`await pick("Living"); await set("Bass", 3); N._topic = "music"; N._more = true; N._draw()`);
  await mouse(`input("Snapcast server")`);
  await cdp("Input.insertText", { text: "nas.local" });
  await mouse(`button("Apply")`);
  assert.deepEqual(await run(`await until(() => sent().length === 2); return sent()`), [3, "nas.local"]);
  await mouse(`input("Snapcast server")`);
  await cdp("Input.insertText", { text: "x" });
  await mouse(`button("Microphone")`);
  assert.equal(await run("await wait(50); return N._topic"), "mic");
});

demo("a selected Echo is deleted in Home Assistant", "n=6", async () => {
  assert.deepEqual(await run(`await pick("Living"); await set("Bass", 3); const devices = { ...N._hass.devices }; delete devices[[...N._scope][0]]; use({ devices }); await wait(100);
    return [N._scope, N._staged.size, N._bar.hidden, R.querySelector(".lead").innerText.startsWith("Applies to all Echos")]`), [null, 0, true, true]);
});

demo("a password never shows, even if its state comes late", "n=6", async () => {
  assert.equal(await run(`const ws = N._hass.callWS, [first] = await ws({ type: "config/entity_registry/list" });
    const secret = { ...first, entity_id: "text.secret", unique_id: "AA:BB:CC:DD:EE:FF/0/text/Mail password", original_name: "Mail password", device_id: N._model.echos[0].id, labels: [] };
    use({ callWS: async (m) => (m.type.endsWith("entity_registry/list") ? [...(await ws(m)), secret] : ws(m)) }); await N._load();
    use({ states: { ...N._hass.states, "text.secret": { entity_id: "text.secret", state: "hunter2", attributes: { mode: "password", min: 0, max: 99 } } } });
    N._find.value = "mail"; N._draw(); return R.innerHTML.includes("hunter2") || [...R.querySelectorAll("input")].some((i) => i.value === "hunter2")`), false);
});

demo("loading fails with a reason and is tried again", "n=6", async () => {
  assert.deepEqual(await run(`const { callWS } = N._hass; N._model = undefined; use({ callWS: async () => { throw { error: { message: "Connection lost" } }; } }); await N._load();
    const said = N._main.innerText; use({ callWS }); await until(() => N._model); return [said.includes("Connection lost"), !!N._model]`), [true, true]);
});

demo("a mixed slider takes the value it already shows", "n=6", async () => {
  await run(`cells("Bass").forEach((c, i) => state(c.id, String(i % 3))); await wait(50)`);
  await mouse(`input("Bass")`, "[b.x + 8 + (b.width - 16) * (el.value - el.min) / (el.max - el.min), b.y + b.height / 2]");
  assert.deepEqual(await run("await wait(50); return staged()"), Array(4).fill(["0", false]));
});

demo("without admin rights no own value is promised", "n=6", async () => {
  assert.deepEqual(await run(`use({ user: { is_admin: false } }); await pick("Living"); await set("Treble", 4); N._detail = true; N._draw();
    return [R.querySelector(".page").textContent.match(/.{0,40}own value.{0,20}/)?.[0] ?? false, staged(), !!button("Keep")]`), [false, [["4", false]], false]);
});

demo("dragging a slider while Home Assistant sends states", "n=6", async () => {
  const [x, y, w] = await run(`const b = input("Bass").getBoundingClientRect(); return [b.x, b.y + b.height / 2, b.width]`);
  const drag = (type, at) => cdp("Input.dispatchMouseEvent", { type, x: x + w * at, y, button: "left", buttons: 1, clickCount: 1 });
  await drag("mousePressed", 0.6);
  for (let i = 1; i < 5; i++) { await drag("mouseMoved", 0.6 + i * 0.05); await run(`state(cells("Bass")[2].id, "${i}")`); await wait(40); }
  await drag("mouseReleased", 0.8);
  assert.deepEqual(await run("await wait(100); const v = staged(); return [v.length, new Set(v.map(String)).size]"), [6, 1]);
});

demo("one Echo fails: the others are set, and undo brings them back", "n=6", async () => {
  assert.equal(await run(`await set("Treble", 4); button("Apply").click(); await until(() => N._bar.innerText.includes("does not answer")); button("Discard").click(); await wait(50); return N._bar.innerText`),
    "Set: 1 change on 5 Echos\nClose\nUndo");
  assert.deepEqual(await run(`button("Undo").click(); await until(() => values("Treble").every((v) => v === "1")); return values("Treble")`), Array(6).fill("1"));
});

demo("leaving the view keeps what is not applied yet", "n=6", async () => {
  assert.deepEqual(await run(`await set("Bass", 3); const p = N.parentNode; N.remove(); await wait(50); p.append(N); await wait(200); return [N._staged.size, R.querySelectorAll(".tile").length]`), [6, 6]);
});

demo("names are text, never HTML", "n=6", async () => {
  assert.deepEqual(await run(`const devices = structuredClone(N._hass.devices); Object.values(devices)[0].name_by_user = '<img src=x onerror="window.hit = 1">'; use({ devices }); await wait(200);
    return [!!window.hit, R.querySelectorAll("img").length]`), [false, 0]);
});

demo("every control has a name; no Echo at all", "n=20", async () => {
  assert.deepEqual(await run(`const bad = []; for (const b of [...R.querySelectorAll(".topics button")].map((x) => x.key)) { R.querySelectorAll(".topics button").forEach((x) => x.key === b && x.click()); button("Show")?.click(); await wait(20);
    for (const el of R.querySelectorAll("button, input, select")) if (!(el.ariaLabel || el.textContent.trim() || el.title)) bad.push(el.outerHTML.slice(0, 120)); } return bad`), []);
  assert.equal(await run("use({ devices: {} }); await wait(50); return N._main.innerText"), "No TECHO5 devices found in Home Assistant.");
});

demo("unknown is no value: never matched to, never sent, can be set", "n=6", async () => {
  for (const [domain, good] of [["text", "Bob"], ["switch", "on"]]) assert.deepEqual(await run(`const row = N._model.rows.find((r) => r.domain === "${domain}" && !r.single && !r.readOnly && !r.door && r.cells.size > 2), all = [...row.cells.values()];
    all.forEach((c, i) => state(c.id, i ? "unknown" : "${good}")); await wait(100); const { value, others } = N._common(row);
    N._matchAll([row]); const matched = staged(); N._stage(row, all, "${good}"); const again = staged().length; N._staged.clear();
    all.forEach((c) => state(c.id, "unknown")); await wait(100); return [value, others.length, N._differs(row), matched, again === all.length - 1, [...R.querySelectorAll("input")].some((x) => x.value === "unknown")]`), [good, 0, false, [], true, false]);
});

demo("many different values: the span when closed, by name in two columns when open", "n=20", async () => {
  assert.deepEqual(await run(`cells("Volume").forEach((c, i) => state(c.id, String(22 - i))); await wait(100); const row = () => [...R.querySelectorAll(".set")].find((s) => s.innerText.startsWith("Volume")), chip = row().querySelector(".chips").innerText;
    row().querySelector(".more").click(); await wait(100); const names = [...row().querySelectorAll(".each .name")].map((n) => n.innerText);
    const place = () => [...row().querySelectorAll(".each > div")].map((l) => l.getBoundingClientRect().x), before = place(); await set("Volume, " + names[0], 9);
    return [chip.startsWith("3 to 22, 20 different values"), names.join() === [...names].sort((a, b) => a.localeCompare(b)).join(), new Set(before).size, before.filter((x) => x === before[0]).length, place().join() === before.join()]`),
    [true, true, 2, 10, true]);
  await cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
  try { assert.equal(await run(`await wait(200); return new Set([...R.querySelectorAll(".each > div")].map((l) => l.getBoundingClientRect().x)).size`), 1); }
  finally { await cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }); }
});

demo("tiles: the name, below it the room or else the model, the state as a sign; a long name takes two lines", "n=6&off", async () => {
  const states = await run(`return [...R.querySelectorAll(".tile .state")].map((s) => s.ariaLabel)`);
  assert.deepEqual([states[0], [...new Set(states)].sort()], ["offline", ["listening", "offline", "ready"]]);
  assert.equal(await run(`const first = R.querySelector(".tile"), left = (q) => first.querySelector(q).getBoundingClientRect().left; return left("small") - left("b")`), 0);
  // All Echos is the first button above the tiles; every button has a picture or an icon.
  assert.deepEqual(await run(`const all = () => R.querySelector(".groups button"), is = () => all().ariaPressed, before = is(); R.querySelector(".tile").click(); const one = is(); all().click();
    return [all().textContent, before, one, is(), [...R.querySelectorAll(".groups button")].every((b) => b.querySelector("svg, ha-icon"))]`), ["All Echos5 of 6 online", "true", "false", "true", true]);
  // Echos 0 and 1 share a room, 0 is named like it; 2 has its room in its name, 3 is named like its room, 4 has none.
  await run(`const d = { ...N._hass.devices }, areas = { ...N._hass.areas }, put = (i, name, area_id = "echo" + i) => { d["echo" + i] = { ...d["echo" + i], name, area_id, model: "Echo Dot 5" }; };
    ["Kitchen", "", "Bedroom", "Garage"].forEach((name, i) => { if (name) areas["echo" + i] = { ...areas["echo" + i], name }; });
    put(0, "Echo Kitchen"); put(1, "Dot 9 " + "x".repeat(40), "echo0"); put(2, "Dot Bedroom"); put(3, "Echo Garage"); put(4, "Echo Attic", null); N.hass = { ...N._hass, devices: d, areas }; await wait(50)`);
  const tile = `const tile = (id) => [...R.querySelectorAll(".tile")].find((t) => t.title.startsWith(N._full(N._dev(id))));`;
  assert.deepEqual(await run(`${tile} return ["echo0", "echo1", "echo2", "echo3", "echo4"].map((id) => [tile(id).querySelector("b").textContent, tile(id).querySelector("small").textContent, N._full(N._dev(id))].map((s) => s.replace(/x+/, "x")))`), [
    ["Echo Kitchen", "Kitchen", "Echo Kitchen · Kitchen · Dot 5"], ["Dot 9 x", "Kitchen", "Dot 9 x · Kitchen · Dot 5"], ["Dot Bedroom", "Bedroom", "Dot Bedroom · Bedroom · Dot 5"],
    ["Echo Garage", "Dot 5", "Echo Garage · Dot 5"], ["Echo Attic", "Dot 5", "Echo Attic · Dot 5"]]);
  assert.deepEqual(await run(`${tile} const t = tile("echo1"), b = t.querySelector("b"); return [t.scrollWidth <= t.clientWidth, Math.round(b.getBoundingClientRect().height / parseFloat(getComputedStyle(b).lineHeight)), t.getBoundingClientRect().height < 80]`), [true, 2, true]);
});

demo("the width decides how many tiles are in a row, all equally wide, never more than two rows", "n=7", async () => {
  const rows = async (width) => run(`document.body.style.width = "${width}px"; await wait(100); const tiles = R.querySelector(".tiles"), rows = {};
    for (const t of tiles.children) (rows[Math.round(t.getBoundingClientRect().top)] ??= []).push(Math.round(t.getBoundingClientRect().width));
    return [Object.values(rows).map((r) => r.length), new Set(Object.values(rows).flat()).size, tiles.scrollWidth <= tiles.clientWidth]`);
  assert.deepEqual(await rows(1240), [[6, 1], 1, true]);
  assert.deepEqual(await rows(900), [[4, 3], 1, true]);
  assert.deepEqual(await rows(630), [[4, 3], 1, false]);
  assert.deepEqual(await rows(1240), [[6, 1], 1, true]);
});

demo("tiles to swipe show a cut-off one at the edge and stay where you left them", "n=7", async () => {
  const phone = async () => run(`document.body.style.width = "390px"; await wait(100); const tiles = R.querySelector(".tiles"), all = [...tiles.children].map((t) => t.getBoundingClientRect());
    return [new Set(all.map((r) => Math.round(r.top))).size, tiles.scrollWidth > tiles.clientWidth, document.documentElement.scrollWidth <= innerWidth]`);
  assert.deepEqual(await phone(), [2, true, true]);
  assert.deepEqual(await run(`const tiles = () => R.querySelector(".tiles"); tiles().scrollLeft = 9999; await wait(200); const far = tiles().scrollLeft; [...R.querySelectorAll(".tile")].at(-1).click(); N._draw(); await wait(200);
    return [far > 0, Math.abs(tiles().scrollLeft - far) < 2, [...R.querySelectorAll(".tile")].at(-1).classList.contains("on")]`), [true, true, true]);
  // Few enough to fit: they fill the width and there is nothing to swipe.
  assert.deepEqual(await run(`const d = { ...N._hass.devices }; for (const i of [4, 5, 6]) delete d["echo" + i]; N._scope = null; N.hass = { ...N._hass, devices: d }; await wait(100); const tiles = R.querySelector(".tiles"), t = tiles.children;
    return [t.length, tiles.scrollWidth <= tiles.clientWidth, Math.round(tiles.getBoundingClientRect().right - t[2].getBoundingClientRect().right) <= 3]`), [4, true, true]);
});
