// A headless Chrome over its DevTools protocol, with real mouse clicks. No packages needed.
// Set CHROME to use another binary.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const chrome = [process.env.CHROME, "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) => p && existsSync(p));
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const thrown = []; // uncaught errors in the page
let proc, ws, dir, seq = 0;
const pending = new Map();

export const cdp = (method, params = {}) => new Promise((resolve, reject) => {
  pending.set(++seq, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
  ws.send(JSON.stringify({ id: seq, method, params }));
});

export async function open() {
  if (!chrome) throw new Error("Chrome not found");
  dir = mkdtempSync(join(tmpdir(), "techo5-card-"));
  proc = spawn(chrome, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "--no-first-run", ...(process.env.CI ? ["--no-sandbox"] : []), "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const port = await new Promise((resolve, reject) => {
    let out = "";
    proc.stderr.on("data", (d) => { out += d; const hit = out.match(/ws:\/\/127\.0\.0\.1:(\d+)/); if (hit) resolve(hit[1]); });
    proc.on("exit", () => reject(new Error(`Chrome ended: ${out}`)));
  });
  let page;
  while (!page) { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === "page"); await wait(50); }
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.method === "Runtime.exceptionThrown") thrown.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    pending.get(m.id)?.(m);
    pending.delete(m.id);
  };
  await cdp("Runtime.enable");
  await cdp("Page.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
}

export async function close() {
  ws?.close();
  if (proc && proc.exitCode === null) { const gone = new Promise((r) => proc.once("exit", r)); proc.kill(); await gone; }
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
}

// Available in every snippet that runs in the page. The card can be deep inside Home Assistant.
const HELPERS = `
  const card = (root) => root.querySelector("techo5-manager-card") ?? [...root.querySelectorAll("*")].reduce((hit, el) => hit ?? (el.shadowRoot && card(el.shadowRoot)), null);
  const N = card(document), R = N?.shadowRoot, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (ok) => { for (let i = 0; i < 120 && !ok(); i++) await wait(100); return ok(); };
  const button = (text) => [...R.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(text));
  const input = (label) => [...R.querySelectorAll("input, select")].find((x) => x.ariaLabel === label);
  const set = (label, v) => { const el = input(label); el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); return wait(50); };
  const use = (o) => { N.hass = { ...N._hass, ...o }; };
  const state = (id, s) => use({ states: { ...N._hass.states, [id]: { ...N._hass.states[id], state: s } } });
  const cells = (name) => [...N._model.rows.find((r) => r.name === name).cells.values()];
  const values = (name) => cells(name).map((c) => N._hass.states[c.id].state);
  const own = () => N._entries.filter((e) => N._label && e.labels.includes(N._label)).map((e) => e.entity_id);
  const staged = () => [...N._staged.values()].map((s) => [s.value, s.own]);
  const sent = () => log.filter(Array.isArray).map(([, service, data]) => data.value ?? data.option ?? service);
  const pick = async (room) => { [...R.querySelectorAll(".tile")].find((b) => b.innerText.includes(room)).click(); await wait(50); };
`;
export const run = async (code) => {
  const { result, exceptionDetails: bad } = await cdp("Runtime.evaluate", { expression: `(async () => {${HELPERS}${code}})()`, awaitPromise: true, returnByValue: true });
  if (bad) throw new Error(bad.exception?.description ?? bad.text);
  return result.value;
};
export const mouse = async (el, at = "[b.x + b.width / 2, b.y + b.height / 2]") => {
  const [x, y] = await run(`const el = ${el}; el.scrollIntoView({ block: "center" }); const b = el.getBoundingClientRect(); return ${at};`);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
    await cdp("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: 1 });
    await wait(60); // a hand is not faster, and a redraw in between must not swallow the click
  }
};
