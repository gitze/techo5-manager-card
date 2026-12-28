// Home Assistant card: set all TECHO5 Echos together, by model or room, or one by one.
// https://github.com/gitze/techo5-manager-card, MIT

const PINS = { en: "Echo own value", de: "Echo eigen" }; // HA label on an entity whose value is meant to differ: "All" leaves it alone
const DOMAINS = ["switch", "select", "number", "text"];
const OFFLINE = [undefined, "unavailable"];
const UNSET = [...OFFLINE, "unknown"]; // nothing to compare: an online Echo may not have reported a value yet
const MANY = 10; // from this many Echos on: opened rows show what differs first, in two columns
// Ask once too often rather than once too little: microphone, camera, network, access, updates.
export const SENSITIVE = /microphone|mikrofon|ssh|remote|setup page|sharing|certificate|drop in|encryption|baby|takes|clips|update|calls?\b|presence|person|gesture|camera|adb|web access|tailscale|\block|pairing|proxy|voice text|wake word on home|recordings|wi-fi|5 ghz|secure conn/i;
// Switches that let someone in from the network or drop a protection: opened one Echo at a time, closed for all.
export const DOOR = /^(ssh|remote (api|adb|setup)|setup page|(camera|screen) web access|camera streaming|live camera video|allow drop in|tailscale|skip certificate checks|phone without encryption)$/i;
const NAME = /\bname$/i; // a text that names one Echo: never the same for several

// Topics in display order. main: TECHO5's name → German label, always shown; everything else is under "more".
export const TOPICS = [
  { id: "sound", icon: "mdi:tune-vertical", title: { en: "Sound", de: "Klang" }, main: {
    "Volume": "Lautstärke", "Bass": "Bass", "Mid EQ Low mid (500 Hz)": "Mitten tief, 500 Hz", "Mid EQ Mid (1.2 kHz)": "Mitten, 1,2 kHz",
    "Mid EQ High mid (3 kHz)": "Mitten hoch, 3 kHz", "Treble": "Höhen", "Voice volume": "Stimme des Assistenten", "Louder speech": "Lautere Sprache",
    "Clearer speech": "Klarere Sprache", "Music during a turn": "Musik, während du sprichst", "Music ducking": "Musik dabei absenken" } },
  { id: "wake", icon: "mdi:account-voice", title: { en: "Wake word and assistant", de: "Weckwort und Assistent" }, main: {
    "Wake word": "Weckwort", "Assistant": "Assistent", "Wake word threshold": "Schwelle Weckwort", "Wake word threshold (playing)": "Schwelle bei Musik",
    "Nearest device answers": "Nur das nächste Echo antwortet", "Wake word tone": "Ton nach dem Weckwort", "Follow-up time": "Zeit für Nachfragen",
    "Follow-ups in a row": "Nachfragen hintereinander", "Max listening time": "Längstes Zuhören" } },
  { id: "mic", icon: "mdi:microphone", title: { en: "Microphone", de: "Mikrofon" }, main: {
    "Microphone mute": "Mikrofon stumm", "Microphone gain": "Empfindlichkeit", "Microphone noise reduction": "Rauschen unterdrücken",
    "Microphone echo cancellation": "Eigenen Ton ausblenden", "End of speech pause": "Pause bis Satzende", "Clap gesture": "Klatschen erkennen" } },
  { id: "ring", icon: "mdi:circle-outline", title: { en: "Light ring", de: "Lichtring" }, main: {
    "Wake word effect": "Beim Weckwort", "Thinking effect": "Beim Nachdenken", "Replying effect": "Beim Antworten", "Ring while muted": "Bei stummem Mikrofon",
    "Ring on failure": "Bei Fehlern", "Ring follows the room": "Folgt Raum oder Musik", "Timer countdown style": "Timer-Anzeige" } },
  { id: "alarm", icon: "mdi:alarm", title: { en: "Alarms and quiet hours", de: "Wecker und Ruhe" }, main: {
    "Alarms on": "Wecker aktiv", "Alarm sound": "Weckton", "Ring volume": "Lautstärke Wecker und Timer", "Alarm gets louder": "Wird lauter",
    "Alarm ring length": "Klingeldauer", "Snooze length": "Schlummerzeit", "Quiet hours": "Ruhezeit", "Night volume": "Lautstärke in der Ruhezeit",
    "Sleep timer": "Einschlaf-Timer" } },
  { id: "music", icon: "mdi:music", title: { en: "Music services", de: "Musikdienste" }, main: {
    "Spotify Connect": "Spotify Connect", "AirPlay": "AirPlay", "AirPlay 2": "AirPlay 2", "DLNA": "DLNA", "Cast": "Cast", "Snapcast": "Snapcast",
    "Sendspin": "Sendspin" } },
  { id: "call", icon: "mdi:phone", title: { en: "Calls and baby monitor", de: "Anrufe und Babyfon" }, main: {
    "Allow Drop In": "Drop In erlauben", "Intercom do not disturb": "Gegensprechen: nicht stören", "Call volume": "Lautstärke Anrufe",
    "Call contacts by voice": "Kontakte per Stimme anrufen", "Baby monitor": "Babyfon" } },
  { id: "screen", icon: "mdi:monitor", title: { en: "Screen", de: "Bildschirm" }, main: {
    "Screen power": "Bildschirm an", "Screen auto-brightness": "Helligkeit automatisch", "Clock style": "Uhr", "Clock format": "Zeitformat",
    "Slideshow": "Diaschau", "Theme mode": "Hell oder dunkel", "Night mode": "Jetzt Nacht", "Dashboard": "Dashboard",
    "Screen language": "Sprache", "Screen text size": "Schriftgrösse" } },
  { id: "camera", icon: "mdi:cctv", title: { en: "Camera and presence", de: "Kamera und Anwesenheit" }, main: {
    "Camera streaming": "Kamerabild senden", "Presence detection": "Anwesenheit erkennen", "Person detection": "Personen erkennen", "Gestures": "Gesten" } },
  { id: "system", icon: "mdi:shield-lock-outline", title: { en: "System and access", de: "System und Zugang" }, main: {
    "Install updates automatically": "Updates automatisch", "Update channel": "Update-Kanal", "Setup page": "Setup-Seite", "SSH": "SSH",
    "Remote API": "Remote API", "Settings sharing": "Einstellungen teilen", "Bluetooth proxy": "Bluetooth-Proxy", "House word": "House word" } },
];
// For names in no main list: the first match on "sub-device/name" decides.
const RULES = [
  ["system", /wi-fi/i],
  ["camera", /camera|presence|person detection|gestures|nobody is near/i],
  ["call", /\bcalls?\b|\bphone|drop in|intercom|baby/i],
  ["alarm", /alarm|snooze|quiet hours|sleep timer|wake light|white noise/i],
  ["system", /ssh|setup|remote|certificate|tailscale|sharing|update|metrics|cpu|proxy|5 ghz|voice text|web access|secure conn|settings lock/i],
  ["music", /airplay|spotify|dlna|snapcast|sendspin|\bcast\b|squeezelite|bluetooth|replies play on/i],
  ["ring", /^ring\/|mute led/i],
  ["wake", /^\/?assistant|wake|word|speaking|nearest|clips|takes/i],
  ["mic", /^microphone\/|clap/i],
  ["sound", /^playback\//i],
  ["screen", /screen|brightness|clock|slideshow|dashboard|night|theme|weather|calendar|event|photo|immich|chip|date|radar|pop|playing|timeline|coming up|countdown|week|next up|backlight|opens on|month|lyrics|swipe|video|dim after|timers|answer time|microphone off|tessera|tap/i],
];
const TITLE = new Map(TOPICS.flatMap((t) => Object.entries(t.main).map(([name, title]) => [name, { topic: t.id, title }])));
// Home Assistant creates these itself and names them in its own language; the unique_id stays the same.
const HA_NAMES = { "-wake_word": "Wake word", "-wake_word_2": "Wake word 2", "-pipeline": "Assistant", "-pipeline_2": "Assistant 2", "-vad_sensitivity": "Finished speaking detection" };
// Sub-device numbers as TECHO5 assigns them (component/devices.go); they are part of the unique_id.
const PARTS = { 1: "ring", 2: "microphone", 3: "playback", 4: "assistant 1", 5: "assistant 2" };

export const TEXT = {
  en: {
    listening: "listening", processing: "thinking", responding: "answering", playing: "playing", ready: "ready", offline: "offline", empty: "empty", mixed: "mixed",
    loadFailed: (e) => `Loading failed: ${e}`, none: "No TECHO5 devices found in Home Assistant.",
    which: "Which Echos", all: "All Echos", online: (n, all) => `${n} of ${all} online`, updates: (n) => `${n} ${n === 1 ? "update" : "updates"} available`,
    names: (list, n) => `${list} and ${n} more`,
    search: "Search settings", searchFor: (q) => `Search: ${q}`, noHits: "No setting with this name.",
    diff: "Differences", diffs: (n) => `${n} with differences`, noDiff: "All the same. Own values do not count as differences.",
    forAll: "Applies to all Echos without their own value.", pick: "Tap the Echos above that you want to set together.", multi: "Select several", done: "Done",
    forSome: (names) => `Applies to ${names} only.`, keeps: "A value that differs from the others is kept as an own value.",
    update: (title) => `Update ${title || ""} …`, device: "Open device in HA",
    only: (names) => `only on ${names}`, not: (names) => `not on ${names}`, exists: (where) => `Available ${where}.`, everywhere: "on all Echos",
    more: "More", moreSettings: (n) => `Show ${n} more ${n === 1 ? "setting" : "settings"}`, moreValues: (n) => `and ${n} more values`, span: (n) => `${n} different values`, to: "to", moreEchos: (n) => `Show ${n} more ${n === 1 ? "Echo" : "Echos"}`,
    eachOwn: "Every Echo has its own value", each: "Per Echo", eachOf: (title) => `${title} per Echo`, setEach: "Set per Echo", own: "own", second: (name) => `${name}, 2nd assistant`,
    match: "Match", keep: "Keep", keepHint: "Remember as own values", asAll: "same as all", asAllIs: (v) => `Same as all: ${v}`, ownValue: "own value", differs: "differs", again: "Same as all again",
    changes: (n, e) => `${n} ${n === 1 ? "change" : "changes"} on ${e} ${e === 1 ? "Echo" : "Echos"}`, review: "review", discard: "Discard", apply: "Apply", applying: "Applying …", yes: "Yes, apply", retry: "Try again",
    sensitive: (list) => `Affects microphone, camera, calls, network, access or updates: ${list}`, before: (v, names) => `was ${v}: ${names}`, sent: (names) => `sent to ${names}`, becomesOwn: "becomes an own value",
    left: (n) => `${n} ${n === 1 ? "Echo" : "Echos"} left out`, leftOut: (names, why) => `not set on ${names}: ${why}`, cannot: "does not offer this value",
    matchAll: (n) => (n === 1 ? "Match this setting" : `Match all ${n} settings`), turnOff: "Turn off", openEach: "Turn on per Echo", oneByOne: "Microphone, camera, calls, network, access and updates only one by one.", owns: "Own values", isSet: (n, e) => `Set: ${n} ${n === 1 ? "change" : "changes"} on ${e} ${e === 1 ? "Echo" : "Echos"}`, undo: "Undo", close: "Close",
    unconfirmed: "not confirmed by the Echo", pinFailed: (e) => `Own value not remembered: ${e}`,
  },
  de: {
    listening: "hört zu", processing: "denkt nach", responding: "antwortet", playing: "spielt", ready: "bereit", offline: "offline", empty: "leer", mixed: "gemischt",
    loadFailed: (e) => `Laden fehlgeschlagen: ${e}`, none: "Keine TECHO5-Geräte in Home Assistant gefunden.",
    which: "Für welche Echos", all: "Alle Echos", online: (n, all) => `${n} von ${all} online`, updates: (n) => `${n} ${n === 1 ? "Update" : "Updates"} verfügbar`,
    names: (list, n) => `${list} und ${n} weitere`,
    search: "Einstellung suchen", searchFor: (q) => `Suche: ${q}`, noHits: "Keine Einstellung mit diesem Namen.",
    diff: "Abweichungen", diffs: (n) => `${n} mit Abweichung`, noDiff: "Alles gleich. Eigene Werte zählen nicht als Abweichung.",
    forAll: "Gilt für alle Echos ohne eigenen Wert.", pick: "Tippe oben die Echos an, die du gemeinsam einstellen willst.", multi: "Mehrere wählen", done: "Fertig",
    forSome: (names) => `Gilt nur für ${names}.`, keeps: "Weicht der Wert von den übrigen ab, bleibt er als eigener Wert.",
    update: (title) => `${title || "Update"} aktualisieren …`, device: "Gerät in HA öffnen",
    only: (names) => `nur auf ${names}`, not: (names) => `nicht auf ${names}`, exists: (where) => `Gibt es ${where}.`, everywhere: "auf allen Echos",
    more: "Weitere", moreSettings: (n) => `${n} weitere ${n === 1 ? "Einstellung" : "Einstellungen"} anzeigen`, moreValues: (n) => `und ${n} weitere Werte`, span: (n) => `${n} verschiedene Werte`, to: "bis", moreEchos: (n) => (n === 1 ? "1 weiteres Echo anzeigen" : `${n} weitere Echos anzeigen`),
    eachOwn: "Jedes Echo hat einen eigenen Wert", each: "Je Echo", eachOf: (title) => `${title} je Echo`, setEach: "Je Echo einstellen", own: "eigen", second: (name) => `${name}, 2. Assistent`,
    match: "Angleichen", keep: "So lassen", keepHint: "Als eigene Werte merken", asAll: "wie alle", asAllIs: (v) => `Wie alle: ${v}`, ownValue: "eigener Wert", differs: "weicht ab", again: "Wieder wie alle",
    changes: (n, e) => `${n} ${n === 1 ? "Änderung" : "Änderungen"} auf ${e} ${e === 1 ? "Echo" : "Echos"}`, review: "ansehen", discard: "Verwerfen", apply: "Übernehmen", applying: "Wird gesetzt …", yes: "Ja, übernehmen", retry: "Nochmals versuchen",
    sensitive: (list) => `Betrifft Mikrofon, Kamera, Anrufe, Netzwerk, Zugang oder Updates: ${list}`, before: (v, names) => `bisher ${v}: ${names}`, sent: (names) => `gesendet an ${names}`, becomesOwn: "wird eigener Wert",
    left: (n) => `${n} ${n === 1 ? "Echo" : "Echos"} ausgelassen`, leftOut: (names, why) => `nicht gesetzt auf ${names}: ${why}`, cannot: "kennt diesen Wert nicht",
    matchAll: (n) => (n === 1 ? "Diese Einstellung angleichen" : `Alle ${n} Einstellungen angleichen`), turnOff: "Ausschalten", openEach: "Nur je Echo einschalten", oneByOne: "Mikrofon, Kamera, Anrufe, Netzwerk, Zugang und Updates nur einzeln.", owns: "Eigene Werte", isSet: (n, e) => `Gesetzt: ${n} ${n === 1 ? "Änderung" : "Änderungen"} auf ${e} ${e === 1 ? "Echo" : "Echos"}`, undo: "Rückgängig", close: "Schliessen",
    unconfirmed: "vom Echo nicht bestätigt", pinFailed: (e) => `Eigener Wert nicht gemerkt: ${e}`,
  },
};
export const langOf = (hass) => ((hass.locale?.language ?? hass.language ?? "").startsWith("de") ? "de" : "en");

const nameOf = (d) => d.name_by_user || d.name || "";
// "Echo Dot 5 (cannoli)" → "Dot 5", "Echo 2nd gen (radar)" → "Echo 2nd gen"
export const typeOf = (d) => (d.model || "Echo").replace(/\s*\(.*/, "").replace(/^Echo (?=Dot|Show|Spot|Pop|Input)/, "");

// Home Assistant rejects with an Error, a result message or, without a connection, a bare number.
const why = (err) => err?.message ?? err?.error?.message ?? (err === 3 ? "Connection lost" : String(err));

export function same(a, b) {
  if (a === b) return true;
  const num = (v) => (v === "" || v == null ? NaN : Number(v));
  return num(a) === num(b);
}

// shown: what to call it when it has no label of its own here.
export function place(group, name, lang = "en", shown = name) {
  const second = group === "assistant 2", hit = second ? undefined : TITLE.get(name);
  if (hit) return { topic: hit.topic, title: lang === "de" ? hit.title : name, main: true };
  const topic = RULES.find(([, re]) => re.test(`${group}/${name}`))?.[0] ?? "system";
  return { topic, title: second ? TEXT[lang].second(shown) : shown, main: false };
}

// Rows by unique_id without the MAC: the same on every Echo, whatever the entity is called in HA.
export function build(entries, devices, states, labelId, lang = "en") {
  // Music Assistant keeps a device of its own for each player, with the manufacturer copied from the Echo.
  const esphome = new Set(entries.filter((e) => e.platform === "esphome").map((e) => devices[e.device_id]?.via_device_id || e.device_id));
  const echos = Object.values(devices)
    .filter((d) => d.manufacturer === "TECHO5" && !d.via_device_id && esphome.has(d.id))
    .sort((a, b) => typeOf(a).localeCompare(typeOf(b)) || nameOf(a).localeCompare(nameOf(b)));
  const info = new Map(echos.map((d) => [d.id, { updates: [] }]));
  const rows = new Map();
  for (const e of entries) {
    const dev = devices[e.device_id];
    const main = dev && (dev.via_device_id || dev.id);
    if (!info.has(main) || e.platform !== "esphome" || e.disabled_by) continue;
    const domain = e.entity_id.split(".")[0];
    if (domain === "assist_satellite") info.get(main).satellite = e.entity_id;
    if (domain === "media_player") info.get(main).player ??= e.entity_id;
    if (domain === "update") info.get(main).updates.push(e.entity_id);
    const readOnly = domain === "sensor" && e.original_name === "House word";
    if (!DOMAINS.includes(domain) && !readOnly) continue;
    if (states[e.entity_id]?.attributes.mode === "password") continue;
    const id = e.unique_id.slice(17), key = `${domain}:${id}`;
    if (!rows.has(key)) {
      const group = PARTS[id.match(/^\/(\d+)\//)?.[1]] ?? "";
      const shown = e.original_name ?? e.entity_id, name = HA_NAMES[id] ?? shown;
      rows.set(key, { key, domain, readOnly, single: domain === "text" && NAME.test(name), door: domain === "switch" && DOOR.test(name), group, name, ...place(group, name, lang, shown), cells: new Map() });
    }
    rows.get(key).cells.set(main, { id: e.entity_id, dev: main, pinned: !!labelId && (e.labels || []).includes(labelId) });
  }
  const order = (r) => (r.main ? Object.keys(TOPICS.find((t) => t.id === r.topic).main).indexOf(r.name) : 999);
  return { echos, info, rows: [...rows.values()].sort((a, b) => order(a) - order(b) || a.title.localeCompare(b.title)) };
}

// Echos with the same value together, the most common value first.
export function byValue(cells, valueOf) {
  const seen = [];
  for (const c of cells) {
    const v = valueOf(c);
    const hit = seen.find((s) => same(s.value, v));
    if (hit) hit.cells.push(c);
    else seen.push({ value: v, cells: [c] });
  }
  return seen.sort((a, b) => b.cells.length - a.cells.length);
}

// What the reachable Echos without an own value have in common. mixed: no value has the majority.
export function common(cells, valueOf) {
  const seen = byValue([...cells].filter((c) => !c.pinned && !UNSET.includes(valueOf(c))), valueOf);
  const all = seen.reduce((n, s) => n + s.cells.length, 0);
  const mixed = seen.length > 1 && seen[0].cells.length * 2 <= all;
  return { value: seen[0]?.value, mixed, others: mixed ? seen : seen.slice(1) };
}

// Can this Echo take the value? Another model may lack the option or have a smaller range.
export function accepts(domain, state, value) {
  if (!state || OFFLINE.includes(state.state)) return false;
  const a = state.attributes;
  if (domain === "select") return a.options.includes(value);
  if (domain === "number") return value !== "" && Number(value) >= a.min && Number(value) <= a.max;
  if (domain === "text") return value.length >= (a.min ?? 0) && value.length <= (a.max ?? 255);
  return true;
}

// Pick several Echos at once: by the labels of the devices (own groups), model, floor or room. A group of one or of all is no use.
export function groups(echos, areas = {}, floors = {}, labels = []) {
  const own = labels.map((l) => ({ own: true, icon: l.icon || "mdi:label-outline", value: l.name, cells: echos.filter((d) => d.labels?.includes(l.label_id)) }));
  const places = (of, icon) => byValue(echos, (d) => of(d)?.name).map((g) => ({ ...g, icon: of(g.cells[0])?.icon || icon }));
  return [...own, ...byValue(echos, typeOf), ...places((d) => floors[areas[d.area_id]?.floor_id], "mdi:layers"), ...places((d) => areas[d.area_id], "mdi:texture-box")]
    .filter((g) => g.value && g.cells.length > 1 && g.cells.length < echos.length)
    .map((g) => ({ name: g.value, ids: g.cells.map((d) => d.id), own: !!g.own, icon: g.icon }));
}

export function call(domain, value) {
  if (domain === "switch") return [value === "on" ? "turn_on" : "turn_off", {}];
  if (domain === "select") return ["select_option", { option: value }];
  return ["set_value", { value: domain === "number" ? Number(value) : value }];
}

function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter((c) => c != null && c !== false));
  return el;
}
const risky = (s) => SENSITIVE.test(`${s.row.group} ${s.row.name}`);
const icon = (name) => h("ha-icon", { icon: name });

// The devices from the front, flat ones from above. The light ring (class="led") shows the state.
const DRAW = {
  puck: '<circle class="body" cx="32" cy="32" r="25"/><circle class="led" cx="32" cy="32" r="21"/><path class="mark" d="M32 19v6M29 22h6M29 43h6M20 32h4M40 32h4"/>',
  tower: '<rect class="cloth" x="17" y="9" width="30" height="49" rx="7"/><ellipse class="body" cx="32" cy="13" rx="15" ry="6"/><ellipse class="led" cx="32" cy="12" rx="13" ry="4.4"/>',
  ball: '<path class="cloth" d="M15 50a25 25 0 1 1 34 0q-3 5-17 5t-17-5z"/><path class="led" d="M16 51q4 5 16 5t16-5"/>',
  show: '<path class="body" d="M14 48h36l4 8H10z"/><rect class="cloth" x="5" y="14" width="54" height="36" rx="5"/><rect class="led screen" x="9" y="18" width="46" height="28" rx="2"/><path class="mark" d="M24 28v8M24 28h-3M32 30v.1M32 35v.1M38 28h5l-3 8"/>',
  spot: '<circle class="cloth" cx="32" cy="32" r="25"/><circle class="led screen" cx="32" cy="31" r="17"/><path class="mark" d="M25 27v8M25 27h-3M32 29v.1M32 34v.1M37 27h5l-3 8"/>',
};
DRAW.all = `<g transform="translate(-1 14) scale(.62)">${DRAW.tower}</g><g transform="translate(19 23) scale(.55)">${DRAW.ball}</g><g transform="translate(35 27) scale(.44)">${DRAW.puck}</g>`;
const SHAPES = [["show", /^Show/], ["spot", /^Spot/], ["puck", /^(Dot [23]|Input)/], ["ball", /^(Dot|Pop|Echo 4)/], ["tower", /./]];
const shapeOf = (type) => SHAPES.find(([, re]) => re.test(type))[0];
const picture = (shape) => h("span", { className: "pic", ariaHidden: "true", innerHTML: `<svg viewBox="0 0 64 64">${DRAW[shape]}</svg>` });

const STYLE = `
  :host { display: block; container-type: inline-size; --bg: var(--ha-card-background, var(--card-background-color, #fff));
    --line: var(--divider-color); --soft: var(--secondary-text-color); --acc: var(--primary-color); --warn: var(--warning-color);
    --r: var(--ha-card-border-radius, 12px); color: var(--primary-text-color); font-size: 14px; line-height: 1.4; }
  * { box-sizing: border-box; }
  .page { max-width: 1240px; margin: 0 auto; padding: 16px 16px 0; }
  button, select, input { font: inherit; color: inherit; }
  button { cursor: pointer; background: none; border: 0; padding: 0; }
  :focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }

  .groups { display: flex; flex-wrap: wrap; gap: 8px; padding: 2px 2px 10px; scrollbar-width: none; }
  .groups button { flex: none; display: flex; align-items: center; gap: 6px; padding: 6px 13px 6px 10px; --mdc-icon-size: 18px; border: 1px solid var(--line); border-radius: 17px; background: var(--bg); } .groups button:hover { border-color: var(--acc); }
  .groups button.on { border-color: var(--acc); color: var(--acc); background: color-mix(in srgb, var(--acc) 13%, var(--bg)); } .groups small { color: var(--soft); font-size: 12px; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px; padding: 2px 2px 14px; }
  .tiles.swipe { grid-template: repeat(2, auto) / none; grid-auto-flow: column; grid-auto-columns: minmax(var(--col), 1fr); overflow-x: auto; scrollbar-width: thin; scroll-snap-type: x proximity; scroll-padding: 2px; }
  .swipe .tile { scroll-snap-align: start; }
  .tile { display: grid; grid-template-columns: 36px minmax(0, 1fr); column-gap: 10px; align-items: center; align-content: center; min-height: 56px; padding: 6px 10px; border-radius: var(--r); background: var(--bg); border: 1px solid var(--line); text-align: left; position: relative; }
  .tile:only-child { max-width: 400px; }
  .tile:hover { border-color: var(--acc); }
  .tile.on { border-color: var(--acc); box-shadow: inset 0 0 0 1px var(--acc); background: color-mix(in srgb, var(--acc) 9%, var(--bg)); }
  .tile b { overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; hyphens: auto; hyphenate-limit-chars: 10 4 4; line-height: 1.25; font-weight: 500; }
  .tile small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .tile .up ~ b { padding-right: 18px; }
  .tile small { font-size: 12px; color: var(--soft); }
  .tile .up { position: absolute; top: 6px; right: 6px; min-width: 18px; padding: 0 5px; border-radius: 9px; font-size: 11px; line-height: 18px; background: var(--acc); color: var(--text-primary-color, #fff); }
  .face { grid-row: span 2; position: relative; }
  .state { position: absolute; right: -4px; bottom: -4px; width: 18px; height: 18px; border-radius: 50%; border: 2px solid var(--bg); display: grid; place-items: center; color: #fff; background: var(--success-color, #43a047); --mdc-icon-size: 12px; }
  .state.ready { width: 12px; height: 12px; right: -1px; bottom: -1px; } .gone .state { background: var(--warn); } .busy .state { background: var(--info-color, #039be5); }
  .tile.on .state { border-color: color-mix(in srgb, var(--acc) 13%, var(--bg)); }
  .pic svg { width: 36px; height: 36px; display: block; } .groups svg { width: 20px; height: 20px; }
  .body { fill: #2a2d31; stroke: #7d848c66; } .cloth { fill: #50565e; stroke: #7d848c66; }
  .mark { fill: none; stroke: #aeb4bb; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  .led { fill: none; stroke: #7f8790; stroke-width: 2.4; stroke-linecap: round; }
  .screen { fill: #15181b; }
  .busy .led { stroke: #35c4f0; } .play .led { stroke: #4fc38a; }
  .gone .pic { opacity: .35; }

  .body2 { display: grid; grid-template-columns: 224px minmax(0, 1fr); gap: 24px; align-items: start; }
  nav { position: sticky; top: calc(var(--header-height, 56px) + 12px); }
  .find { width: 100%; padding: 9px 12px; margin-bottom: 8px; border-radius: var(--r); border: 1px solid var(--line); background: var(--bg); }
  nav button { display: flex; align-items: center; gap: 12px; width: 100%; padding: 9px 12px; border-radius: 8px; text-align: left; }
  nav button:hover { background: color-mix(in srgb, var(--acc) 7%, transparent); }
  nav button.on { background: color-mix(in srgb, var(--acc) 15%, transparent); color: var(--acc); font-weight: 500; }
  nav ha-icon { --mdc-icon-size: 20px; color: var(--soft); flex: none; } nav .on ha-icon { color: var(--acc); }
  nav span { flex: 1; } nav hr { border: 0; border-top: 1px solid var(--line); margin: 8px 4px; }
  nav i { font-style: normal; font-size: 12px; color: var(--warn); }

  h1 { font-size: 22px; font-weight: 500; margin: 2px 0; } h1.next { margin-top: 34px; } h2 { font-size: 15px; font-weight: 500; margin: 22px 0 8px; }
  .lead { color: var(--soft); margin: 0 0 14px; } .btn + .lead { margin-top: 8px; } .lead a, .link { color: var(--acc); text-decoration: none; cursor: pointer; }
  .link:hover, .lead a:hover { text-decoration: underline; } .lead .link, .lead a { margin-right: 10px; }
  .list { background: var(--bg); border: 1px solid var(--line); border-radius: var(--r); }
  .set { padding: 13px 18px; } .set + .set { border-top: 1px solid var(--line); }
  .line { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 320px) 28px; gap: 16px; align-items: center; min-height: 34px; }
  .name { font-weight: 500; overflow-wrap: anywhere; hyphens: auto; hyphenate-limit-chars: 10 4 4; } .name small { display: block; font-weight: 400; font-size: 12px; color: var(--soft); }
  .ctl { display: flex; align-items: center; justify-content: flex-end; gap: 12px; }
  .more { width: 28px; height: 28px; border-radius: 50%; color: var(--soft); } .more:hover { background: color-mix(in srgb, var(--acc) 12%, transparent); }
  .more svg { width: 18px; display: block; margin: auto; transition: transform .15s; } .more[aria-expanded=true] svg { transform: rotate(180deg); }
  .chips { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 6px; font-size: 13px; align-items: baseline; }
  .chip { color: var(--soft); } .chip b { font-weight: 500; color: var(--warn); } .chip.own b { color: var(--primary-text-color); }
  .staged { box-shadow: inset 3px 0 0 var(--acc); }
  .each { margin: 10px 0 2px; border-top: 1px dashed var(--line); }
  .each > div { display: grid; grid-template-columns: minmax(116px, 1fr) minmax(0, 1fr) minmax(0, 320px) 28px; gap: 16px; align-items: center; padding: 6px 0; min-height: 44px; }
  .each .tag { display: flex; gap: 12px; flex-wrap: wrap; font-size: 13px; color: var(--soft); }
  .warn { color: var(--warn); } .bad { color: var(--error-color); }

  input[type=range] { flex: 1; min-width: 90px; accent-color: var(--acc); height: 24px; margin: 0; }
  output { min-width: 58px; text-align: right; font-variant-numeric: tabular-nums; }
  .sw { appearance: none; width: 42px; height: 24px; margin: 0; border-radius: 12px; background: color-mix(in srgb, var(--soft) 45%, transparent); position: relative; cursor: pointer; transition: background .15s; flex: none; }
  .sw::after { content: ""; position: absolute; left: 3px; top: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px #0005; transition: transform .15s; }
  .sw:checked { background: var(--acc); } .sw:checked::after { transform: translateX(18px); }
  .ctl select, .ctl input[type=text] { width: 100%; padding: 7px 10px; border-radius: 8px; border: 1px solid var(--line); background: var(--bg); text-overflow: ellipsis; }
  .seg { display: flex; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
  .seg button { padding: 6px 13px; } .seg button + button { border-left: 1px solid var(--line); }
  .seg button[aria-pressed=true] { background: var(--acc); color: var(--text-primary-color, #fff); }
  .mixed > :not(output, .btn) { opacity: .55; } .ctl :disabled { opacity: .5; cursor: default; }
  .rest { display: block; width: 100%; padding: 12px; margin-top: 10px; border-radius: var(--r); color: var(--acc); }
  .rest:hover { background: color-mix(in srgb, var(--acc) 7%, transparent); }
  .none { padding: 40px 20px; text-align: center; color: var(--soft); }

  .bar { position: sticky; bottom: 0; z-index: 3; margin: 20px -16px 0; padding: 0 16px 16px; pointer-events: none; }
  .bar > div { pointer-events: auto; max-width: 860px; margin: 0 auto; background: var(--bg); border: 1px solid var(--acc); border-radius: var(--r); box-shadow: 0 6px 24px #0004; padding: 12px 16px; }
  .bar ul { list-style: none; margin: 0 0 10px; padding: 0 0 6px; max-height: 32vh; overflow: auto; border-bottom: 1px solid var(--line); }
  .bar li { padding: 5px 0; } .bar li small { color: var(--soft); display: block; }
  .foot { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; } .foot > :first-child { flex: 1; text-align: left; } .foot small { display: block; }
  .btn { padding: 8px 16px; border-radius: 8px; border: 1px solid var(--line); } .btn.go { background: var(--acc); border-color: var(--acc); color: var(--text-primary-color, #fff); font-weight: 500; }
  .btn:disabled { opacity: .5; cursor: default; }

  @container (min-width: 1100px) {
    .two { display: grid; grid: repeat(var(--rows), auto) / auto-flow minmax(0, 1fr); column-gap: 40px; }
    .two > div { grid-template-columns: 116px minmax(0, 1fr); gap: 0 16px; align-content: start; } .two .ctl { grid-area: 1 / 2; }
    .two .tag { grid-area: 2 / 2; justify-content: flex-end; } .two .like, .two .tag:empty, .two .pad { display: none; }
    .two .rest { grid-area: calc(var(--rows) + 1) / 1 / auto / span 2; }
  }
  @container (max-width: 820px) {
    .page { padding: 10px 10px 0; } .bar { margin: 16px -10px 0; padding: 0 10px 10px; }
    .body2 { grid-template-columns: minmax(0, 1fr); gap: 10px; }
    nav { position: static; min-width: 0; } nav hr { display: none; }
    .groups { flex-wrap: nowrap; overflow-x: auto; }
    .topics { display: flex; overflow-x: auto; gap: 6px; padding-bottom: 6px; scrollbar-width: none; }
    nav button { width: auto; flex: none; border: 1px solid var(--line); border-radius: 18px; padding: 6px 12px; gap: 7px; background: var(--bg); }
    .set { padding: 12px 14px; } .line { grid-template-columns: minmax(0, 1fr) 28px; gap: 6px 10px; } .line .ctl { grid-column: 1 / -1; grid-row: 2; }
    .line.flat { grid-template-columns: minmax(0, 1fr) auto 28px; } .line.flat .ctl { grid-column: 2; grid-row: 1; }
    .each > div { grid-template-columns: minmax(0, 1fr) auto; gap: 4px 10px; } .each .ctl { grid-column: 1 / -1; } .each .pad { display: none; } .seg { flex: 1; } .seg button { flex: 1; }
  }
  @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
`;
const CHEVRON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';

class Techo5ManagerCard extends (globalThis.HTMLElement ?? class {}) {
  _topic = "sound"; // topic id, or "diff" for everything that differs
  _scope = null; // null = all, else a Set of device ids
  _multi = false; // a tap adds or removes an Echo
  _open = new Map(); // open row → devices it shows at first; null = all
  _staged = new Map(); // entity_id → { row, cell, value, own, sent, error, before, wasOwn }
  _left = new Map(); // entity_id → { row, cell, why }: chosen, but cannot take the value
  _done = null; // what the last "Apply" set, for "Undo"
  _marks = []; // confirmed, but not yet marked as own (or no longer own)
  _pinning = Promise.resolve();

  static getStubConfig() { return {}; }
  setConfig() {}
  getCardSize() { return 12; }
  getGridOptions() { return { columns: "full" }; }

  set hass(hass) {
    const old = this._hass;
    this._hass = hass;
    this._lang = langOf(hass);
    this._t = TEXT[this._lang];
    if (this._model) this._confirm();
    if (!this._ready) this._start();
    else if (this._model && (!old || old.devices !== hass.devices || langOf(old) !== this._lang)) this._rebuild();
    else if (this._ids?.some((id) => old.states[id] !== hass.states[id])) {
      // Only the state tells that a text is a password, and it may come after the list.
      this._ids.some((id) => hass.states[id]?.attributes.mode === "password") ? this._rebuild() : this._soon();
    }
  }

  connectedCallback() { if (this._hass && !this._ready) this._start(); }

  disconnectedCallback() {
    this._ready = false;
    clearTimeout(this._later);
    // No more states from here on: mark what was sent without waiting for the Echo.
    for (const s of this._staged.values()) if (s.sent && !s.error) this._mark(s);
    this._unsub?.then((off) => off()).catch(() => {});
    this._unsub = undefined;
  }

  _start() {
    this._ready = true;
    if (!this.shadowRoot) this._frame();
    this._unsub = this._hass.connection.subscribeEvents(() => {
      clearTimeout(this._later);
      this._later = setTimeout(() => this._load(), 500);
    }, "entity_registry_updated");
    this._load();
  }

  async _load() {
    try {
      const [entries, labels] = await Promise.all([
        this._hass.callWS({ type: "config/entity_registry/list" }),
        this._hass.callWS({ type: "config/label_registry/list" }),
      ]);
      this._entries = entries;
      this._label = labels.find((l) => Object.values(PINS).includes(l.name))?.label_id;
      this._labels = labels.filter((l) => !Object.values(PINS).includes(l.name));
      this._rebuild();
    } catch (err) {
      if (!this._model) this._main.replaceChildren(h("p", { className: "none bad", textContent: this._t.loadFailed(why(err)) }));
      clearTimeout(this._later);
      if (this._ready) this._later = setTimeout(() => this._load(), 5000);
    }
  }

  _rebuild() {
    const m = this._model = build(this._entries, this._hass.devices, this._hass.states, this._label, this._lang);
    this._ids = [...m.rows.flatMap((r) => [...r.cells.values()].map((c) => c.id)),
      ...[...m.info.values()].flatMap((i) => [i.satellite, i.player, ...i.updates])].filter(Boolean);
    // An Echo may be gone from Home Assistant.
    const left = [...(this._scope ?? [])].filter((id) => m.info.has(id));
    this._scope = left.length ? new Set(left) : null;
    for (const list of [this._staged, this._left]) for (const [id, s] of list) if (!m.info.has(s.cell.dev)) list.delete(id);
    this._soon();
  }

  _frame() {
    this._devs = h("div", { className: "devs", role: "group" });
    this._find = h("input", { className: "find", type: "search", oninput: () => this._draw() });
    this._topics = h("div", { className: "topics" });
    this._main = h("main");
    this._bar = h("div", { className: "bar", hidden: true });
    new ResizeObserver(() => this._fit()).observe(this._devs);
    this.attachShadow({ mode: "open" }).append(h("style", { textContent: STYLE }), h("div", { className: "page" }, this._devs,
      h("div", { className: "body2" }, h("nav", {}, this._find, this._topics), this._main), this._bar));
    this.shadowRoot.addEventListener("focusout", () => setTimeout(() => this._waiting && this._soon()));
  }

  // Redrawing would close an open select or tear the slider away: wait until it loses focus.
  _soon() {
    const a = this.shadowRoot.activeElement;
    this._waiting = !!a && a !== this._find && a.matches("select, input:not(.sw)");
    if (!this._waiting) this._draw();
  }

  _value = (cell) => this._staged.get(cell.id)?.value ?? this._hass.states[cell.id]?.state;

  _text(cell, value = this._value(cell)) {
    const st = this._hass.states[cell.id];
    if (OFFLINE.includes(value) || !st) return this._t.offline;
    return (this._hass.formatEntityState?.(st, value) ?? value) || this._t.empty;
  }

  _dev(id) { return this._model.echos.find((d) => d.id === id); }
  // More tiles than two rows can hold: swipe sideways. The cut-off tile at the edge shows that there is more.
  _fit() {
    const tiles = this._devs.querySelector(".tiles"), width = this._devs.clientWidth - 4;
    if (!tiles || width <= 0) return;
    const col = width / (Math.max(2, Math.floor(width / 188 - 0.2)) + 0.2) - 8;
    tiles.classList.toggle("swipe", tiles.children.length > 2 * Math.floor((width + 8) / 188));
    tiles.style.setProperty("--col", `${Math.max(150, col)}px`);
  }
  _room(d) { return this._hass.areas?.[d.area_id]?.name; }
  // Its room, except where that only repeats the name ("Echo Kitchen" in the kitchen) and no other Echo is there.
  _place(d) {
    const room = this._room(d), alone = this._model.echos.filter((e) => e.area_id === d.area_id).length < 2;
    return alone && [nameOf(d), nameOf(d).replace(/^Echo /, "")].includes(room) ? undefined : room;
  }
  _full(d) { return [nameOf(d), this._place(d), typeOf(d)].filter(Boolean).join(" · "); }
  _fulls(cells) { return cells.map((c) => this._dev(c.dev)).filter(Boolean).map((d) => this._full(d)).join("\n"); }
  _names(cells, max = 6) {
    const all = cells.map((c) => this._dev(c.dev)).filter(Boolean).map(nameOf);
    return all.length > max + 1 ? this._t.names(all.slice(0, max).join(", "), all.length - max) : all.join(", ");
  }
  _cells(row) { return [...row.cells.values()].filter((c) => !this._scope || this._scope.has(c.dev)); }

  // A name has nothing in common with the others.
  _common(row, cells = row.cells.values()) { return row.single ? { value: undefined, mixed: false, others: [] } : common(cells, this._value); }

  // Does anything in the selection differ that is not marked as own?
  _differs(row) {
    if (row.single) return false;
    const { value, mixed, others } = this._common(row);
    if (!this._scope) return others.length > 0;
    return !mixed && this._cells(row).some((c) => !c.pinned && !UNSET.includes(this._value(c)) && !same(this._value(c), value));
  }

  // Only noted here; "Apply" sends it.
  _stage(row, cells, value) {
    this._note(row, cells, value);
    this._draw();
  }

  _note(row, cells, value) {
    if (row.door && value === "on" && cells.length > 1) return;
    this._done = null;
    const everyone = !this._scope && cells.length > 1;
    const all = [...row.cells.values()], admin = this._hass.user?.is_admin; // only an admin can mark own values
    const rest = this._common(row, all.filter((c) => !cells.includes(c) && !this._staged.get(c.id)?.own));
    for (const cell of cells) {
      const st = this._hass.states[cell.id];
      if (everyone && cell.pinned) continue;
      this._left.delete(cell.id);
      if (!accepts(row.domain, st, value)) {
        this._staged.delete(cell.id);
        this._left.set(cell.id, { row, cell, why: !st || OFFLINE.includes(st.state) ? this._t.offline : this._t.cannot });
        continue;
      }
      // A value set for some Echos that differs from the rest is meant to be their own.
      const own = !admin || everyone || rest.value === undefined ? cell.pinned : !same(value, rest.value);
      if (same(st.state, value) && own === cell.pinned) this._staged.delete(cell.id);
      else this._staged.set(cell.id, { row, cell, value, own });
    }
    // Brought to the same value one by one: nobody differs any more.
    const free = all.filter((c) => !c.pinned && !UNSET.includes(this._value(c)));
    if (byValue(free, this._value).length === 1) for (const c of free) {
      const s = this._staged.get(c.id);
      if (s && same(this._hass.states[c.id].state, s.value)) this._staged.delete(c.id);
      else if (s) s.own = false;
    }
    this._armed = false;
  }

  // Everything that differs in the selection gets the value of the others.
  _matchAll(rows) {
    for (const row of rows) {
      const { value } = this._common(row);
      this._note(row, this._cells(row).filter((c) => !c.pinned && !UNSET.includes(this._value(c)) && !same(this._value(c), value)), value);
    }
    this._detail = true;
    this._draw();
  }

  _draw() {
    if (!this._model) return;
    clearTimeout(this._held);
    // Replacing a control while it is pressed would swallow the click.
    if (this.shadowRoot.querySelector("button:active, input:active")) { this._held = setTimeout(() => this._draw(), 50); return; }
    this._waiting = false;
    this._devs.ariaLabel = this._t.which;
    this._find.placeholder = this._find.ariaLabel = this._t.search;
    const focus = this.shadowRoot.activeElement?.key;
    this._drawDevices();
    this._drawTopics();
    this._drawMain();
    this._drawBar();
    if (focus) [...this.shadowRoot.querySelectorAll("button, select, input")].find((el) => el.key === focus)?.focus({ preventScroll: true });
  }

  _drawDevices() {
    const t = this._t, { echos, info } = this._model, { states, areas, floors } = this._hass;
    const pick = (ids) => (e) => {
      if (ids && (this._multi || e.shiftKey || e.metaKey || e.ctrlKey)) {
        const next = new Set(this._scope), drop = ids.every((id) => next.has(id));
        for (const id of ids) drop ? next.delete(id) : next.add(id);
        this._scope = next.size ? next : null;
      } else [this._scope, this._multi] = [ids && new Set(ids), false];
      this._draw();
    };
    const isOn = (ids) => !!this._scope && ids.every((id) => this._scope.has(id)) && (this._multi || ids.length === this._scope.size);
    const updates = (d) => info.get(d.id).updates.filter((u) => states[u]?.state === "on").length;
    const gone = (d) => OFFLINE.includes(states[info.get(d.id).satellite]?.state);
    const online = t.online(echos.filter((d) => !gone(d)).length, echos.length);
    const tile = (d) => {
      const i = info.get(d.id), sat = states[i.satellite]?.state, busy = ["listening", "processing", "responding"].includes(sat), playing = states[i.player]?.state === "playing", ups = updates(d);
      const [status, sign] = gone(d) ? [t.offline, "mdi:wifi-off"] : busy ? [t[sat], "mdi:microphone"] : playing ? [t.playing, "mdi:music-note"] : [t.ready];
      return h("button", { key: d.id, className: `tile ${this._scope?.has(d.id) ? "on" : ""} ${gone(d) ? "gone" : busy ? "busy" : playing ? "play" : ""}`,
        ariaPressed: String(!!this._scope?.has(d.id)), title: `${this._full(d)} · ${status}`, onclick: pick([d.id]) },
        ups > 0 && h("span", { className: "up", textContent: ups, title: t.updates(ups) }),
        h("span", { className: "face" }, picture(shapeOf(typeOf(d))), h("span", { className: `state ${sign ? "" : "ready"}`, role: "img", ariaLabel: status }, sign && icon(sign))),
        h("b", { textContent: nameOf(d) }), h("small", { textContent: this._place(d) || typeOf(d) }));
    };
    const left = [...this._devs.children].map((el) => el.scrollLeft);
    // What needs attention first, then by name.
    const urgent = (d) => (gone(d) ? 2 : updates(d) ? 1 : 0);
    const sorted = [...echos].sort((a, b) => urgent(b) - urgent(a) || nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true }));
    this._devs.replaceChildren(
      h("div", { className: "groups" },
        h("button", { key: "all", className: this._scope ? "" : "on", ariaPressed: String(!this._scope), onclick: pick(null) }, picture("all"), t.all, h("small", { textContent: online })),
        ...groups(echos, areas, floors, this._labels).map((g) => h("button", { key: `t${g.name}${g.ids}`, className: isOn(g.ids) ? "on" : "", ariaPressed: String(isOn(g.ids)), onclick: pick(g.ids) },
        g.icon ? icon(g.icon) : picture(shapeOf(g.name)), g.name, h("small", { textContent: g.ids.length })))),
      h("div", { className: "tiles" }, ...sorted.map(tile)));
    this._fit();
    [...this._devs.children].forEach((el, i) => { el.scrollLeft = left[i] ?? 0; });
  }

  _drawTopics() {
    const rows = this._model.rows.filter((r) => this._cells(r).length);
    const diff = rows.filter((r) => this._differs(r));
    const go = (id) => () => { this._topic = id; this._find.value = ""; this._more = false; this._draw(); };
    const item = (id, ic, title, n) => h("button", { key: `n${id}`, className: this._topic === id && !this._find.value ? "on" : "", onclick: go(id) },
      icon(ic), h("span", { textContent: title }), n > 0 && h("i", { textContent: n, title: this._t.diffs(n) }));
    this._topics.replaceChildren(...TOPICS.filter((t) => rows.some((r) => r.topic === t.id))
      .map((t) => item(t.id, t.icon, t.title[this._lang], diff.filter((r) => r.topic === t.id).length)),
      h("hr"), item("diff", "mdi:not-equal-variant", this._t.diff, diff.length));
  }

  _drawMain() {
    const t = this._t, { rows, echos, info } = this._model, words = this._find.value.toLowerCase().trim();
    if (!echos.length) return this._main.replaceChildren(h("p", { className: "none", textContent: t.none }));
    const here = rows.filter((r) => this._cells(r).length), topic = TOPICS.find((x) => x.id === this._topic);
    const who = this._scope ? t.forSome(this._names([...this._scope].map((dev) => ({ dev })))) + (this._hass.user?.is_admin ? ` ${t.keeps}` : "") : this._multi ? t.pick : t.forAll;
    const lead = h("p", { className: "lead" }, who, " ", echos.length > 2 && h("button", { key: "multi", className: "link", textContent: this._multi ? t.done : t.multi, onclick: () => { this._multi = !this._multi; this._draw(); } }));
    if (this._scope?.size === 1) {
      const [id] = this._scope;
      for (const u of info.get(id).updates.filter((x) => this._hass.states[x]?.state === "on"))
        lead.append(" ", h("button", { className: "link", textContent: t.update(this._hass.states[u].attributes.title),
          onclick: () => this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: u }, bubbles: true, composed: true })) }));
      lead.append(" ", h("a", { href: `/config/devices/device/${id}`, textContent: t.device }));
    }
    const byTopic = (list) => TOPICS.flatMap((x) => { const l = list.filter((r) => r.topic === x.id); return l.length ? [h("h2", { textContent: x.title[this._lang] }), this._list(l)] : []; });
    let title, body;
    if (words) {
      const hits = here.filter((r) => `${r.title} ${r.name}`.toLowerCase().includes(words));
      [title, body] = [t.searchFor(this._find.value.trim()), hits.length ? byTopic(hits) : [h("p", { className: "none", textContent: t.noHits })]];
    } else if (!topic) {
      const hits = here.filter((r) => this._differs(r) || [...this._staged.values()].some((s) => s.row.key === r.key));
      const owns = here.filter((r) => !hits.includes(r) && this._cells(r).some((c) => c.pinned)), can = hits.filter((r) => !r.readOnly && this._differs(r) && !this._common(r).mixed);
      const match = can.filter((r) => !risky({ row: r })); // nobody should unmute a microphone in a list of twenty changes
      [title, body] = [t.diff, [match.length > 0 && h("button", { key: "matchall", className: "btn", textContent: t.matchAll(match.length), onclick: () => this._matchAll(match) }),
        match.length < can.length && h("p", { className: "lead", textContent: t.oneByOne }),
        ...(hits.length ? byTopic(hits) : [h("p", { className: "none", textContent: t.noDiff })]), owns.length > 0 && h("h1", { className: "next", textContent: t.owns }), ...(owns.length ? byTopic(owns) : [])].filter(Boolean)];
    } else {
      const mine = here.filter((r) => r.topic === topic.id), main = mine.filter((r) => r.main), rest = mine.filter((r) => !r.main);
      const [said, ...others] = new Set((main.length ? main : mine).map((r) => this._only(r)));
      if (said && !others.length && !this._multi) lead.firstChild.data = t.exists(said);
      const told = others.length ? "" : said;
      title = topic.title[this._lang];
      body = [main.length && this._list(main, told), rest.length && (this._more || !main.length ? h("div", {}, h("h2", { textContent: t.more }), this._list(rest, told))
        : h("button", { className: "rest", key: "more", textContent: t.moreSettings(rest.length), onclick: () => { this._more = true; this._draw(); } }))].filter(Boolean);
    }
    this._main.replaceChildren(h("h1", { textContent: title }), lead, ...body);
  }

  // If only some Echos have a whole topic, that is said once at the top instead of on every row.
  _only(row) {
    const has = [...row.cells.values()], not = this._model.echos.filter((d) => !row.cells.has(d.id)).map((d) => ({ dev: d.id }));
    return this._scope || !not.length ? "" : not.length < has.length ? this._t.not(this._names(not)) : this._t.only(this._names(has));
  }

  _list(rows, said) {
    const t = this._t;
    return h("div", { className: "list" }, ...rows.map((row) => {
      const cells = this._cells(row), all = [...row.cells.values()], shared = this._common(row, all);
      const many = cells.length > 1, open = many && this._open.has(row.key);
      const scoped = this._scope ? this._common(row, cells.map((c) => ({ ...c, pinned: false }))) : shared;
      const locked = many && (row.single || (!this._scope && cells.every((c) => c.pinned)));
      const toggle = () => {
        const odd = cells.filter((c) => this._staged.has(c.id) || c.pinned || (!UNSET.includes(this._value(c)) && !same(this._value(c), shared.value))).map((c) => c.dev);
        // Fixed when opening, so that no line vanishes while you set it.
        this._open.has(row.key) ? this._open.delete(row.key) : this._open.set(row.key, cells.length >= MANY && odd.length && !shared.mixed ? new Set(odd) : null);
        this._draw();
      };
      const only = this._only(row);
      const note = [row.title !== row.name && !row.main ? row.name : "", said && !only ? t.everywhere : only !== said && only].filter(Boolean).join(", ");
      const control = locked ? h("span", { className: "chip", textContent: t.eachOwn })
        : this._control(row, cells, scoped.value ?? this._value(cells[0]), scoped.mixed, row.title);
      return h("div", { className: `set ${cells.some((c) => this._staged.has(c.id)) ? "staged" : ""}` },
        h("div", { className: `line ${row.domain === "switch" || row.readOnly ? "flat" : ""}` },
          h("div", { className: "name", title: row.name }, row.title, note && h("small", { textContent: note })), control,
          many ? h("button", { key: `o${row.key}`, className: "more", ariaExpanded: String(open), ariaLabel: t.eachOf(row.title), title: t.each, innerHTML: CHEVRON, onclick: toggle }) : h("span")),
        !open && this._notes(row, cells, many && !this._scope ? shared : scoped, shared, many, toggle),
        open && this._each(row, cells, shared));
    }));
  }

  // Below the row: who differs, who has an own value.
  _notes(row, cells, seen, shared, many, toggle) {
    const t = this._t;
    if (!many) return this._tag(row, cells[0], shared, "chips");
    const wide = seen.others.length > 5 && row.domain === "number" && seen.others.map((o) => o.cells[0]).sort((a, b) => this._value(a) - this._value(b));
    const others = wide ? [h("span", { className: "chip" }, h("b", { textContent: `${this._text(wide[0])} ${t.to} ${this._text(wide.at(-1))}` }), `, ${t.span(wide.length)}`)]
      : seen.others.slice(0, seen.others.length > 5 ? 4 : 5).map((o) => h("span", { className: "chip", title: this._fulls(o.cells) }, h("b", { textContent: this._text(o.cells[0]) }), ` ${this._names(o.cells)}`));
    const own = this._scope ? [] : byValue(cells.filter((c) => c.pinned), this._value).map((o) => h("span", { className: "chip own", title: this._fulls(o.cells) }, h("b", { textContent: this._text(o.cells[0]) }), ` ${this._names(o.cells)} (${t.own})`));
    if (!wide && seen.others.length > 5) others.push(h("span", { className: "chip", textContent: t.moreValues(seen.others.length - 4) }));
    if (!others.length && !own.length) return null;
    const act = !others.length || this._scope || row.readOnly ? [] : [
      !seen.mixed && !(row.door && seen.value === "on") && h("button", { className: "link", key: `a${row.key}`, textContent: t.match, onclick: () => this._stage(row, cells, seen.value) }),
      this._hass.user?.is_admin && h("button", { className: "link", key: `k${row.key}`, textContent: t.keep, title: t.keepHint, onclick: () => this._pin(seen.others.flatMap((o) => o.cells), true) })];
    return h("div", { className: "chips" }, ...others, ...own, ...act, seen.mixed && h("button", { className: "link", key: `e${row.key}`, textContent: t.setEach, onclick: toggle }));
  }

  // How a single Echo relates to the shared value.
  _tag(row, cell, shared, className = "tag") {
    const t = this._t;
    const v = this._value(cell), st = this._staged.get(cell.id), own = st ? st.own : cell.pinned;
    if (row.single || row.cells.size < 2 || UNSET.includes(v)) return className === "tag" ? h("span", { className }) : null;
    const alike = shared.value !== undefined && same(v, shared.value);
    if (!own && (alike || shared.mixed)) return className === "tag" ? h("span", { className: `${className} like`, textContent: alike && !shared.mixed ? t.asAll : "" }) : null;
    const can = !row.readOnly && shared.value !== undefined && !shared.mixed;
    return h("span", { className }, h("span", { className: own ? "" : "warn", textContent: own ? t.ownValue : t.differs }),
      can && h("button", { className: "link", key: `g${cell.id}`, textContent: alike ? t.again : t.match, title: t.asAllIs(this._text(cell, shared.value)),
        onclick: () => (alike && !st ? this._pin([cell], false) : this._stage(row, [cell], shared.value)) }),
      !own && !row.readOnly && this._hass.user?.is_admin && h("button", { className: "link", key: `l${cell.id}`, textContent: t.keep, onclick: () => this._pin([cell], true) }));
  }

  _each(row, cells, shared) {
    const first = this._open.get(row.key), name = (c) => nameOf(this._dev(c.dev));
    const shown = (first ? cells.filter((c) => first.has(c.dev)) : [...cells]).sort((a, b) => name(a).localeCompare(name(b), undefined, { numeric: true }));
    const room = (c) => this._place(this._dev(c.dev));
    return h("div", { className: `each ${shown.length >= MANY ? "two" : ""}`, style: `--rows: ${Math.ceil(shown.length / 2)}` }, ...shown.map((c) => h("div", {}, h("span", { className: "name", title: this._full(this._dev(c.dev)) }, name(c), room(c) && h("small", { textContent: room(c) })), this._tag(row, c, shared),
      this._control(row, [c], this._value(c), false, `${row.title}, ${name(c)}`), h("span", { className: "pad" }))),
      shown.length < cells.length && h("button", { key: `m${row.key}`, className: "rest", textContent: this._t.moreEchos(cells.length - shown.length), onclick: () => { this._open.set(row.key, null); this._draw(); } }));
  }

  _control(row, cells, value, mixed, ariaLabel) {
    const live = cells.filter((c) => !OFFLINE.includes(this._hass.states[c.id]?.state)), first = live[0];
    const box = (...kids) => h("div", { className: `ctl ${mixed ? "mixed" : ""}` }, ...kids);
    if (!first) return box(h("span", { className: "chip", textContent: this._t.offline }));
    if (row.readOnly) return box(h("span", { textContent: this._text(first, value) }));
    const key = `c${cells.length}${first.id}`, set = (v) => this._stage(row, cells, v), a = this._hass.states[first.id].attributes;
    if (row.door && cells.length > 1) {
      // For all Echos, "Match" already closes the few that are open.
      const on = mixed || value === "on" || (this._scope && live.some((c) => this._value(c) === "on"));
      return box(h("span", { className: "chip", textContent: on ? (mixed ? this._t.mixed : this._text(first, value)) : this._t.openEach }),
        on && h("button", { key, className: "btn", ariaLabel: `${ariaLabel}: ${this._t.turnOff}`, textContent: this._t.turnOff, onclick: () => set("off") }));
    }
    if (row.domain === "switch") return box(mixed && h("span", { className: "chip", textContent: this._t.mixed }),
      h("input", { key, type: "checkbox", role: "switch", className: "sw", ariaLabel, checked: value === "on", onchange: (e) => set(e.target.checked ? "on" : "off") }));
    if (row.domain === "select") {
      const options = new Map(); // value → an Echo that knows it and can name it
      for (const c of live) for (const o of this._hass.states[c.id].attributes.options) if (!options.has(o)) options.set(o, c);
      const list = [...options].map(([o, c]) => [o, this._text(c, o)]);
      if (list.length <= 4 && list.reduce((n, [, t]) => n + t.length + 3, 0) <= 32) return box(h("div", { className: "seg", role: "group", ariaLabel },
        ...list.map(([o, t]) => h("button", { key: key + o, textContent: t, ariaPressed: String(!mixed && o === value), onclick: () => set(o) }))));
      const el = h("select", { key, ariaLabel, onchange: (e) => set(e.target.value) }, mixed && h("option", { value: "", textContent: this._t.mixed, disabled: true }),
        ...list.map(([o, t]) => h("option", { value: o, textContent: t })));
      el.value = mixed ? "" : value;
      return box(el);
    }
    if (row.domain === "text") return box(h("input", { key, type: "text", ariaLabel, value: value === "unknown" ? "" : value, onchange: (e) => {
      this._note(row, cells, e.target.value);
      // Leaving the field by a click: let that click arrive first, and do not close a select it opened.
      setTimeout(() => { if (this.shadowRoot.activeElement?.matches("select")) { this._drawBar(); this._soon(); } else this._draw(); });
    } }));
    const out = h("output", { textContent: mixed ? this._t.mixed : this._text(first, value) });
    return box(h("input", { key, type: "range", ariaLabel, min: a.min, max: a.max, step: a.step, value,
      // Safari does not focus a slider by itself, and without focus a new state would redraw it in the middle of a drag (_soon).
      onmousedown: (e) => setTimeout(() => e.target.focus({ preventScroll: true })),
      oninput: (e) => { e.target.focus({ preventScroll: true }); out.textContent = this._text(first, e.target.value); }, onchange: (e) => set(e.target.value),
      onclick: (e) => mixed && set(e.target.value) }), out); // no change event for the value it already shows
  }

  _drawBar() {
    const t = this._t;
    this._confirm();
    const list = [...this._staged.values()];
    if (!list.length) return this._drawDone();
    this._bar.hidden = false;
    const lines = new Map();
    for (const s of list) {
      const k = `${s.row.key}|${s.value}|${s.error ?? ""}|${!!s.sent}|${s.own && !s.cell.pinned}`;
      lines.set(k, [...(lines.get(k) ?? []), s]);
    }
    const bad = list.some((s) => s.error), busy = list.some((s) => s.sent && !s.error), danger = list.filter(risky);
    const left = [...this._left.values()].filter((l) => list.some((s) => s.row.key === l.row.key));
    const detail = this._detail || bad || this._armed;
    const items = [...lines.values()].map((l) => {
      const cells = l.map((s) => s.cell), all = this._names(cells, Infinity), { row, cell, value, own, sent, error } = l[0];
      const before = () => byValue(cells, (c) => this._hass.states[c.id]?.state).map((o) => t.before(this._text(o.cells[0], o.value), this._names(o.cells, Infinity))).join("; ");
      return h("li", {}, `${row.title}: ${this._text(cell, value)}`, h("small", { className: error ? "bad" : "",
        textContent: error ? `${all}: ${error}` : `${sent ? t.sent(all) : before()}${own && !cell.pinned ? ` (${t.becomesOwn})` : ""}` }),
        ...this._leftOut(left.filter((x) => x.row.key === row.key)));
    });
    this._bar.replaceChildren(h("div", {}, detail && h("ul", {}, ...items),
      this._armed && h("p", { className: "warn", textContent: t.sensitive([...new Set(danger.map((s) => s.row.title))].join(", ")) }),
      h("div", { className: "foot" }, h("button", { key: "detail", ariaExpanded: String(!!detail), onclick: () => { this._detail = !this._detail; this._draw(); } },
        `${t.changes(...this._count(list))}${left.length ? "," : ""} `, left.length > 0 && h("span", { className: "warn", textContent: `${t.left(this._count(left)[1])} ` }), h("span", { className: "link", textContent: detail ? "" : t.review })),
        h("button", { key: "drop", className: "btn", disabled: busy, textContent: t.discard, onclick: () => { this._staged.clear(); this._left.clear(); this._draw(); } }),
        h("button", { key: "go", className: "btn go", disabled: busy, textContent: busy ? t.applying : this._armed ? t.yes : bad ? t.retry : t.apply,
          onclick: () => {
            const now = [...this._staged.values()]; // may hold a text that was left by this very click
            if (now.some(risky) && !this._armed) { this._armed = true; this._draw(); } else this._apply(now, left);
          } }))));
  }

  // The Echo reports the value: done, and only now it may become its own.
  _confirm() {
    for (const [id, s] of this._staged) if (s.sent && same(this._hass.states[id]?.state, s.value)) {
      s.error = undefined;
      this._staged.delete(id);
      this._mark(s);
    }
  }

  // One after the other, and together what came in the meantime.
  _mark(s) {
    this._marks.push(s);
    this._pinning = this._pinning.then(async () => {
      const list = this._marks.splice(0).filter((x) => { const now = this._now(x); return now && now.pinned !== x.own; });
      for (const own of [true, false]) await this._pin(list.filter((x) => x.own === own).map((x) => x.cell), own);
    });
  }

  _now({ row, cell }) { return this._model.rows.find((r) => r.key === row.key)?.cells.get(cell.dev); }

  _count(list) { return [new Set(list.map((s) => s.row.key)).size, new Set(list.map((s) => s.cell.dev)).size]; }
  _leftOut(left) { return byValue(left, (l) => l.why).map((g) => h("small", { className: "warn", textContent: this._t.leftOut(this._names(g.cells.map((l) => l.cell), Infinity), g.value) })); }

  // Everything is set: say so, and offer the way back until the next change.
  _drawDone() {
    const t = this._t, set = [...(this._done?.items ?? [])].filter((s) => !s.error);
    this._detail = this._armed = false;
    this._left.clear();
    this._bar.hidden = !set.length;
    if (!set.length) return this._bar.replaceChildren();
    this._bar.replaceChildren(h("div", { role: "status" }, h("div", { className: "foot" },
      h("span", {}, t.isSet(...this._count(set)), ...this._leftOut(this._done.left)),
      h("button", { key: "close", className: "btn", textContent: t.close, onclick: () => { this._done = null; this._draw(); } }),
      h("button", { key: "undo", className: "btn", textContent: t.undo, onclick: () => this._undo(set.filter((s) => s.before !== "unknown")) }))));
  }

  // The old values go through the same bar, so opening an access again is asked for as well.
  async _undo(set) {
    this._done = null;
    this._bar.hidden = true;
    await this._pinning; // or a mark that is just being written would stay
    for (const s of set) {
      const now = this._now(s);
      if (now) this._staged.set(now.id, { row: s.row, cell: now, value: s.before, own: s.wasOwn });
    }
    const list = [...this._staged.values()];
    if (list.some(risky)) { this._armed = true; this._draw(); } else this._apply(list);
  }

  // One call per Echo, so that an error does not hold up the others and is shown at the right device.
  async _apply(list, left = []) {
    this._armed = false;
    this._done = { items: new Set([...(this._done?.items ?? []), ...list]), left };
    for (const s of list) {
      s.before ??= this._hass.states[s.cell.id]?.state;
      s.wasOwn ??= s.cell.pinned;
      s.sent = true;
      s.error = undefined;
    }
    this._draw();
    await Promise.all(list.map(async (s) => {
      const [service, data] = call(s.row.domain, s.value);
      try {
        await this._hass.callService(s.row.domain, service, data, { entity_id: s.cell.id }, false);
      } catch (err) { s.error = why(err); }
    }));
    setTimeout(() => {
      for (const s of list) if (this._staged.get(s.cell.id) === s && !same(this._hass.states[s.cell.id]?.state, s.value)) s.error ??= this._t.unconfirmed;
      this._draw();
    }, 8000);
    this._draw();
  }

  async _pin(cells, own) {
    if (!cells.length || !this._hass.user?.is_admin) return;
    const ws = (m) => this._hass.callWS(m);
    try {
      this._label ??= (await ws({ type: "config/label_registry/create", name: PINS[this._lang], icon: "mdi:pin" })).label_id;
      for (const { id } of cells) {
        const { labels } = await ws({ type: "config/entity_registry/get", entity_id: id }); // read fresh, or other labels would be lost
        const next = labels.filter((l) => l !== this._label);
        await ws({ type: "config/entity_registry/update", entity_id: id, labels: own ? [...next, this._label] : next });
      }
    } catch (err) {
      this.dispatchEvent(new CustomEvent("hass-notification", { detail: { message: this._t.pinFailed(why(err)) }, bubbles: true, composed: true }));
    }
    await this._load();
  }
}

if (globalThis.customElements && !customElements.get("techo5-manager-card")) {
  customElements.define("techo5-manager-card", Techo5ManagerCard);
  (window.customCards ??= []).push({ type: "techo5-manager-card", name: "TECHO5 Device Manager", description: "Set all your TECHO5 Echos together, by model or room, or one by one",
    documentationURL: "https://github.com/gitze/techo5-manager-card" });
}
