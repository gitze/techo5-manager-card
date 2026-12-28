// node --test
import assert from "node:assert/strict";
import { test } from "node:test";
import { accepts, build, byValue, call, common, groups, langOf, place, same, DOOR, SENSITIVE, TEXT, TOPICS, typeOf } from "./techo5-manager-card.js";

const mac = ["aa:aa:aa:aa:aa:aa", "bb:bb:bb:bb:bb:bb", "cc:cc:cc:cc:cc:cc"];
const devices = {
  x: { id: "x", name: "Lamp", manufacturer: "Other" },
  a: { id: "a", name: "Echo a", manufacturer: "TECHO5", model: "Echo Dot 5 (cannoli)" },
  ap: { id: "ap", name: "Echo a playback", manufacturer: "TECHO5", via_device_id: "a" },
  b: { id: "b", name: "Echo b", manufacturer: "TECHO5", model: "Echo Dot 5 (cannoli)" },
  bp: { id: "bp", name: "Echo b playback", manufacturer: "TECHO5", via_device_id: "b" },
  c: { id: "c", name: "Echo c", manufacturer: "TECHO5", model: "Echo Show 5 (cronos)" },
  cp: { id: "cp", name: "Echo c playback", manufacturer: "TECHO5", via_device_id: "c" },
  // Music Assistant adds a device of its own for each player and copies the manufacturer and the model.
  m: { id: "m", name: "Echo a", manufacturer: "TECHO5", model: "Echo Dot 5 (cannoli)" },
};
const bass = (dev, i, id, more = {}) => ({ entity_id: id, device_id: dev, platform: "esphome", unique_id: `${mac[i]}/3/number/Bass`,
  original_name: "Bass", labels: [], disabled_by: null, ...more });
const entries = [
  bass("ap", 0, "number.kitchen_bass"),
  bass("bp", 1, "number.renamed", { name: "EQ Bass" }),
  bass("cp", 2, "number.c_bass", { labels: ["pin"] }),
  { ...bass("a", 0, "sensor.last_heard"), unique_id: `${mac[0]}/0/sensor/Last heard`, original_name: "Last heard" },
  { ...bass("a", 0, "text.secret"), unique_id: `${mac[0]}/0/text/Key`, original_name: "Key" },
  { ...bass("x", 0, "number.lamp"), unique_id: "lamp" },
  { ...bass("a", 0, "switch.off"), unique_id: `${mac[0]}/0/switch/Off`, disabled_by: "user" },
  { ...bass("m", 0, "media_player.echo_a"), platform: "music_assistant", unique_id: "player" },
];
const num = (state) => ({ state, attributes: { min: -6, max: 6 } });
const states = { "number.kitchen_bass": num("2.0"), "number.renamed": num("2"), "number.c_bass": num("0"),
  "text.secret": { state: "x", attributes: { mode: "password" } } };

test("one row across all Echos, renamed ones too; no copy from Music Assistant, no foreign, sensor, password or disabled entities", () => {
  const { echos, rows } = build(entries, devices, states, "pin");
  assert.deepEqual(echos.map((d) => d.id), ["a", "b", "c"]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].group, "playback");
  assert.deepEqual([...rows[0].cells.values()].map((c) => c.pinned), [false, false, true]);
});

test("own values and unreachable Echos do not count as differences", () => {
  const cells = (label) => build(entries, devices, states, label).rows[0].cells.values();
  assert.deepEqual(common(cells("pin"), (c) => states[c.id].state).others, []);
  const free = common(cells(), (c) => states[c.id].state);
  assert.deepEqual([free.value, free.mixed, free.others.map((o) => o.value)], ["2.0", false, ["0"]]);
  assert.deepEqual(common(cells(), (c) => (c.id === "number.c_bass" ? "unavailable" : states[c.id].state)).others, []);
  assert.deepEqual(common(cells(), (c) => (c.id === "number.c_bass" ? "unknown" : states[c.id].state)).others, []);
});

test("no shared value without a majority", () => {
  const cells = [1, 1, 2, 2].map((v) => ({ v: String(v) }));
  const { mixed, others } = common(cells, (c) => c.v);
  assert.ok(mixed);
  assert.equal(others.length, 2);
});

test("topics: main names first, the rest by rule, the 2nd assistant never first", () => {
  assert.deepEqual(place("playback", "Bass"), { topic: "sound", title: "Bass", main: true });
  assert.equal(place("assistant 1", "Wake word threshold").main, true);
  assert.deepEqual(place("assistant 2", "Wake word threshold"), { topic: "wake", title: "Wake word threshold, 2nd assistant", main: false });
  for (const [group, name, topic] of [["", "Wi-Fi quiet hours", "system"], ["", "Bluetooth pairing", "music"], ["", "Bluetooth phone", "call"],
    ["", "Slideshow source", "screen"], ["microphone", "Room sensitivity", "mic"], ["playback", "Speaker EQ", "sound"], ["", "Assistant 2", "wake"], ["", "Auto-brightness dimmest", "screen"], ["microphone", "Mute LED brightness", "ring"], ["", "Something new", "system"]])
    assert.equal(place(group, name).topic, topic, name);
});

test("comparing: numbers by value, text exactly, empty is not 0", () => {
  assert.ok(same("2.0", "2"));
  assert.ok(!same("", "0"));
  assert.ok(!same("on", "off"));
});

test("an Echo refuses what it does not know", () => {
  assert.ok(accepts("number", num("0"), "6"));
  assert.ok(!accepts("number", num("0"), "7"));
  assert.ok(!accepts("number", num("0"), ""));
  assert.ok(!accepts("number", num("unavailable"), "1"));
  assert.ok(accepts("number", num("unknown"), "1")); // online, just no value yet
  assert.ok(!accepts("select", { state: "A", attributes: { options: ["A"] } }, "B"));
  assert.ok(!accepts("switch", undefined, "on"));
});

test("service calls and model", () => {
  assert.deepEqual(call("switch", "off"), ["turn_off", {}]);
  assert.deepEqual(call("select", "A"), ["select_option", { option: "A" }]);
  assert.deepEqual(call("number", "-5"), ["set_value", { value: -5 }]);
  assert.equal(typeOf(devices.c), "Show 5");
  assert.equal(typeOf({ model: "Echo 9 (new)" }), "Echo 9");
});

test("groups: label, model, floor, room; none of one or of all Echos", () => {
  const echo = (id, model, area_id) => ({ id, model, area_id });
  const list = [echo("a", "Echo Dot 2 (biscuit)", "k"), echo("b", "Echo Dot 2 (biscuit)", "k"), echo("c", "Echo Dot 5 (cannoli)", "w"), echo("d", "Echo 2nd gen (radar)")];
  const areas = { k: { name: "Kitchen", floor_id: "eg", icon: "mdi:stove" }, w: { name: "Living", floor_id: "eg" } };
  assert.deepEqual(groups(list, areas, { eg: { name: "Ground floor" } }).map((g) => [g.name, g.ids.join(""), g.icon]), [["Dot 2", "ab", undefined], ["Ground floor", "abc", "mdi:layers"], ["Kitchen", "ab", "mdi:stove"]]);
  assert.deepEqual(groups(list.slice(0, 2), areas), []);
  // Labels on the devices are own groups and come first; an Echo can be in several.
  const labelled = list.map((d, i) => ({ ...d, labels: [["kids", "all"], ["all"], ["kids", "all", "one"], ["all"]][i] }));
  const labels = [["kids", "Kids"], ["all", "Echos"], ["one", "Alone"], ["none", "Unused"]].map(([label_id, name]) => ({ label_id, name }));
  assert.deepEqual(groups(labelled, {}, {}, labels), [{ name: "Kids", ids: ["a", "c"], own: true, icon: "mdi:label-outline" }, { name: "Dot 2", ids: ["a", "b"], own: false, icon: undefined }]);
});

test("same values together, the most common first", () => {
  assert.deepEqual(byValue([{ v: "1" }, { v: "2" }, { v: "2.0" }], (c) => c.v).map((o) => [o.value, o.cells.length]), [["2", 2], ["1", 1]]);
});

test("both languages have the same texts and topics", () => {
  assert.deepEqual(Object.keys(TEXT.de), Object.keys(TEXT.en));
  for (const k in TEXT.en) assert.equal(typeof TEXT.de[k], typeof TEXT.en[k], k);
  for (const topic of TOPICS) assert.ok(topic.title.en && topic.title.de, topic.id);
  assert.equal(place("playback", "Treble", "de").title, "Höhen");
  assert.equal(place("playback", "Treble", "en").title, "Treble");
});

test("German for German Home Assistants, English for all others", () => {
  assert.deepEqual(["de", "de-CH", "en", "fr"].map((language) => langOf({ locale: { language } })), ["de", "de", "en", "en"]);
  assert.equal(langOf({ language: "de" }), "de");
  assert.equal(langOf({}), "en");
});

test("entities Home Assistant names itself are recognised in any language, sub-devices by number", () => {
  const more = [["a", `${mac[0]}-wake_word`, "Aktivierungswort"], ["b", `${mac[1]}-wake_word`, "Mot d'activation"]]
    .map(([dev, unique_id, original_name], i) => ({ ...bass(dev, i, `select.w${i}`), unique_id, original_name }));
  const { rows } = build([...entries, ...more], devices, { ...states, "select.w0": { state: "A", attributes: { options: ["A"] } }, "select.w1": { state: "A", attributes: { options: ["A"] } } }, "pin", "en");
  const row = rows.find((r) => r.domain === "select");
  assert.deepEqual([row.title, row.topic, row.cells.size], ["Wake word", "wake", 2]);
});

test("a name belongs to one Echo, other texts can be shared", () => {
  const text = (dev, i, name) => ({ ...bass(dev, i, `text.${dev}_${name}`), unique_id: `${mac[i]}/0/text/${name}`, original_name: name });
  const { rows } = build([text("a", 0, "Player name"), text("b", 1, "Player name"), text("a", 0, "Snapcast server")], devices, {});
  assert.deepEqual(rows.map((r) => [r.name, r.single]), [["Player name", true], ["Snapcast server", false]]);
});

test("asks before anything that listens, watches, keeps, or takes an Echo off the network", () => {
  for (const name of ["Microphone mute", "SSH", "Setup page", "Camera streaming", "Recordings kept", "Keep wake clips", "Wi-Fi quiet hours", "Wi-Fi quiet hours start", "Prefer 5 GHz", "Bluetooth Secure Connections", "Update channel"]) assert.match(name, SENSITIVE);
  for (const name of ["Bass", "Quiet hours", "Snooze length", "AirPlay", "Clock style"]) assert.doesNotMatch(name, SENSITIVE);
});

test("what lets someone in is opened per Echo, and always asked for", () => {
  for (const name of ["SSH", "Remote API", "Remote setup", "Setup page", "Camera web access", "Screen web access", "Camera streaming", "Live camera video", "Allow Drop In", "Tailscale", "Skip certificate checks", "Phone without encryption"]) {
    assert.match(name, DOOR);
    assert.match(name, SENSITIVE, name);
  }
  // More protection, not less, or no access at all: together as before.
  for (const name of ["Setup page HTTPS", "Setup page over VPN only", "Bluetooth Secure Connections", "Settings lock", "Camera sound", "AirPlay"]) assert.doesNotMatch(name, DOOR);
});
