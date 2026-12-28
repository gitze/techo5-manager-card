// The card in a real Home Assistant, with three made-up Echos (dev/fake-echos). Needs Docker, Go and Chrome:
//   HA=stable node --test dev/home-assistant.mjs      HA: a version of Home Assistant, also beta, dev or 2026.8
// The name has no ".test", so a plain "node --test" does not start it.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { cdp, close, open, run, thrown, wait } from "./chrome.mjs";

const IMAGE = `ghcr.io/home-assistant/home-assistant:${process.env.HA || "stable"}`;
const KEY = Buffer.from([1, ...Array(31).fill(0)]).toString("base64"); // as in fake-echos/main.go
const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const docker = (...args) => execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
let dir, box, base, tokens, ws, seq = 0, failed = true;
const pending = new Map();

const until = async (what, seconds, check) => {
  for (const end = Date.now() + seconds * 1000; ;) {
    const hit = await check();
    if (hit) return hit;
    assert.ok(Date.now() < end, `${what}: not within ${seconds} s`);
    await wait(250);
  }
};
const post = async (path, body) => {
  const res = await fetch(base + path, { method: "POST", body: body instanceof URLSearchParams ? body : JSON.stringify(body),
    headers: { ...(tokens && { authorization: `Bearer ${tokens.access_token}` }), ...(!(body instanceof URLSearchParams) && { "content-type": "application/json" }) } });
  const text = await res.text();
  assert.ok(res.ok, `${path}: ${res.status} ${text}`);
  return JSON.parse(text);
};
const call = (type, data = {}) => new Promise((resolve, reject) => {
  pending.set(++seq, (m) => (m.success ? resolve(m.result) : reject(new Error(`${type}: ${m.error.message}`))));
  ws.send(JSON.stringify({ id: seq, type, ...data }));
});
const echos = (on) => on ? docker("exec", "-d", box, "/fake-echos") : docker("exec", box, "killall", "fake-echos");

// What Home Assistant itself has now, not what the card shows: [Bedroom, Garage, Kitchen]
const inHA = async (name, part = "") => {
  const [entries, devices, states] = await Promise.all([call("config/entity_registry/list"), call("config/device_registry/list"), call("get_states")]);
  const device = (e) => devices.find((d) => d.id === e.device_id)?.name ?? "";
  return entries.filter((e) => e.original_name === name && device(e).endsWith(part)).sort((a, b) => device(a).localeCompare(device(b)))
    .map((e) => states.find((s) => s.entity_id === e.entity_id)?.state);
};
const becomes = async (name, part, want) => {
  let now;
  await until(`${name} ${part} = ${want}`, 15, async () => { now = await inHA(name, part); return String(now) === String(want); }).catch((err) => { throw new Error(`${err.message}, but ${now}`); });
};

before(async () => {
  dir = mkdtempSync(join(tmpdir(), "techo5-ha-"));
  writeFileSync(join(dir, "configuration.yaml"), "frontend:\nconfig:\n");
  cpSync(here("../techo5-manager-card.js"), join(dir, "www/techo5-manager-card.js"));
  const arch = { x64: "amd64", arm64: "arm64" }[process.arch];
  execFileSync("go", ["build", "-o", join(dir, "fake-echos"), "."], { cwd: here("fake-echos"), env: { ...process.env, CGO_ENABLED: "0", GOOS: "linux", GOARCH: arch }, stdio: "inherit" });
  box = docker("create", "-p", "127.0.0.1::8123", IMAGE);
  docker("cp", `${dir}/.`, `${box}:/config`);
  docker("cp", join(dir, "fake-echos"), `${box}:/fake-echos`);
  docker("start", box);
  echos(true);
  base = `http://${docker("port", box, "8123").split("\n")[0]}`;
  await until("Home Assistant starts", 180, () => fetch(`${base}/api/onboarding`).then((r) => r.ok, () => false));

  // The first start: a user, then the rest of the welcome pages.
  const client_id = `${base}/`;
  const { auth_code } = await post("/api/onboarding/users", { client_id, name: "Test", username: "test", password: "test", language: "en" });
  tokens = await post("/auth/token", new URLSearchParams({ client_id, grant_type: "authorization_code", code: auth_code }));
  await post("/api/onboarding/core_config", {});
  await post("/api/onboarding/analytics", {});
  await post("/api/onboarding/integration", { client_id, redirect_uri: client_id });

  ws = new WebSocket(`${base.replace("http", "ws")}/api/websocket`);
  await new Promise((resolve, reject) => {
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.type === "auth_required") ws.send(JSON.stringify({ type: "auth", access_token: tokens.access_token }));
      else if (m.type === "auth_ok") resolve();
      else if (m.type === "auth_invalid") reject(new Error(m.message));
      else { pending.get(m.id)?.(m); pending.delete(m.id); }
    };
  });
  console.log(`Home Assistant ${(await call("get_config")).version}`);

  for (const port of [6051, 6052, 6053]) {
    let step = await post("/api/config/config_entries/flow", { handler: "esphome" });
    step = await post(`/api/config/config_entries/flow/${step.flow_id}`, { host: "127.0.0.1", port });
    if (step.step_id === "encryption_key") step = await post(`/api/config/config_entries/flow/${step.flow_id}`, { noise_psk: KEY });
    assert.equal(step.type, "create_entry", `adding an Echo: ${JSON.stringify(step)}`);
  }
  await until("the Echos have their settings", 60, async () => (await inHA("Bass")).filter((v) => v === "2.0").length === 3);

  // The way the Marketplace does it: a resource, and the card on a dashboard.
  await call("lovelace/resources/create", { res_type: "module", url: "/local/techo5-manager-card.js" });
  await call("lovelace/dashboards/create", { url_path: "echo-test", title: "Echos", mode: "storage" });
  await call("lovelace/config/save", { url_path: "echo-test", config: { views: [{ type: "panel", cards: [{ type: "custom:techo5-manager-card" }] }] } });

  await open();
  const login = { ...tokens, hassUrl: base, clientId: client_id, expires: Date.now() + tokens.expires_in * 1000 };
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("hassTokens", ${JSON.stringify(JSON.stringify(login))}); localStorage.setItem("selectedLanguage", '"en"')` });
  await cdp("Page.navigate", { url: `${base}/echo-test/0` });
  await until("the card loads", 60, () => run("return N?._model?.echos.length === 3 && N._model.rows.length > 0").catch(() => false));
  failed = false;
}, { timeout: 600000 });

after(async () => {
  await close();
  ws?.close();
  if (box && failed) console.log(execFileSync("sh", ["-c", `docker logs --tail 60 ${box} 2>&1`], { encoding: "utf8" }), thrown.join("\n"));
  if (box) docker("rm", "-f", box);
  if (dir) rmSync(dir, { recursive: true, force: true });
});

const check = (name, fn) => test(name, { timeout: 60000 }, async () => {
  const before = failed;
  failed = true;
  await fn();
  assert.deepEqual(thrown.filter((e) => e.includes("techo5-manager-card")), []);
  failed = before;
});

check("finds the Echos and every setting, each at its sub-device", async () => {
  assert.deepEqual(await run(`return N._model.echos.map((d) => [d.name, d.model])`),
    [["Echo Bedroom", "Echo Dot 5 (cannoli)"], ["Echo Kitchen", "Echo Dot 5 (cannoli)"], ["Echo Garage", "Echo Show 5 2nd gen (cronos)"]]);
  // Home Assistant adds Assistant, Finished speaking detection and the wake words by itself.
  assert.deepEqual(await run(`return N._model.rows.map((r) => [r.group, r.name, r.domain, r.cells.size].join("|")).sort()`), [
    "assistant 1|Follow-up time|number|3", "assistant 2|Follow-up time|number|3", "microphone|Microphone mute|switch|3",
    "playback|Bass|number|3", "playback|Music during a turn|select|3", "playback|Treble|number|3",
    "|AirPlay|switch|3", "|Assistant|select|3", "|Assistant 2|select|3", "|Clock style|select|1", "|Finished speaking detection|select|3",
    "|House word|sensor|3", "|Replies play on|text|3", "|SSH|switch|3", "|Volume|number|3", "|Wake word|select|3", "|Wake word 2|select|3",
  ].sort());
  assert.deepEqual(await run(`return [...N._model.info.values()].map((i) => [!!i.satellite, !!i.player, i.updates.length])`), Array(3).fill([true, true, 1]));
});

check("one value for all Echos, and undo", async () => {
  await run(`await set("Bass", 5); button("Apply").click()`);
  await becomes("Bass", "playback", ["5.0", "5.0", "5.0"]);
  assert.equal(await run(`await until(() => button("Undo")); return N._bar.innerText.split("\\n")[0]`), "Set: 1 change on 3 Echos");
  await run(`button("Undo").click()`);
  await becomes("Bass", "playback", ["2.0", "2.0", "2.0"]);
});

check("select, switch and text", async () => {
  await run(`N._done = null; N._stage(N._model.rows.find((r) => r.name === "Music during a turn"), cells("Music during a turn"), "Pause");
    N._stage(N._model.rows.find((r) => r.name === "AirPlay"), cells("AirPlay"), "off");
    N._stage(N._model.rows.find((r) => r.name === "Replies play on"), cells("Replies play on"), "media_player.hall"); await wait(100); button("Apply").click()`);
  await becomes("Music during a turn", "playback", ["Pause", "Pause", "Pause"]);
  await becomes("AirPlay", "", ["off", "off", "off"]);
  await becomes("Replies play on", "", Array(3).fill("media_player.hall"));
});

check("an own value is a label in Home Assistant, and gone after undo", async () => {
  await run(`await until(() => !N._staged.size); N._done = null; await pick("Kitchen"); N._topic = "sound"; N._draw(); await set("Treble", 4); button("Apply").click()`);
  await becomes("Treble", "playback", ["1.0", "1.0", "4.0"]);
  const labels = async () => {
    const own = (await call("config/label_registry/list")).filter((l) => l.name === "Echo own value").map((l) => l.label_id);
    return (await call("config/entity_registry/list")).filter((e) => e.labels.some((l) => own.includes(l))).map((e) => e.original_name).join();
  };
  await until("the label is set", 15, async () => (await labels()) === "Treble");
  await run(`await until(() => own().length === 1); button("Undo").click()`);
  await becomes("Treble", "playback", ["1.0", "1.0", "1.0"]);
  await until("the label is gone", 15, async () => (await labels()) === "");
});

check("shows when the Echos are offline and back", async () => {
  echos(false);
  await until("offline", 30, () => run(`return values("Bass").every((v) => v === "unavailable")`));
  assert.match(await run(`await until(() => N._devs.querySelectorAll(".gone").length === 3); return N._devs.innerText`), /0 of 3 online/);
  echos(true);
  await until("back", 45, () => run(`return values("Bass").every((v) => v === "2.0" || v === "2") && /3 of 3 online/.test(N._devs.innerText)`));
});
