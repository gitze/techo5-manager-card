# TECHO5 Device Manager

A Home Assistant dashboard card for [**TECHO5**](https://github.com/HuskerMinion/techo5) by [HuskerMinion](https://github.com/HuskerMinion), and only for TECHO5. It sets all your Echos at once, all of one model or room, or a single one.

> **TECHO5 comes first.** It is the open firmware that replaces Fire OS and Alexa on Amazon Echos and other smart displays with Linux, and makes them local Home Assistant voice devices. All the settings you see in this card are TECHO5's work. The card only puts them on one page. If you don't have TECHO5 yet, start with [its README](https://github.com/HuskerMinion/techo5#readme) and the list of [supported devices](https://github.com/HuskerMinion/techo5#supported-devices).

With several Echos, changing the bass or the wake word threshold everywhere means opening every device page in Home Assistant. This card has one row per setting instead. It shows the value the Echos share and names the ones that differ.

![The card with six Echos](https://raw.githubusercontent.com/gitze/techo5-manager-card/main/images/overview.png)

## Use

1. Choose who at the top. The buttons stand for all Echos, a model, a floor, a room or a [group of your own](#own-groups), the tiles below for a single Echo. A model, floor, room or group gets a button once it has two Echos. **Select several** lets you tap any mix.
2. Pick a topic on the left, or search for a setting by name.
3. Change what you want. Nothing is sent yet.
4. Press **Apply**. **review** first shows every change with the old values.
5. Changed your mind? **Undo** brings the old values back, until you make the next change.

Each tile shows the name of the Echo and its room, or its model if the room only repeats the name. The sign on the picture is its state: a green dot for ready, a note for playing, a microphone while the assistant is in use, and a crossed-out Wi-Fi symbol for offline. A blue number counts available updates. Echos that are offline or have an update come first.

The arrow on the right of a setting opens its value on each Echo:

![Volume on each Echo, and two changes waiting to be applied](https://raw.githubusercontent.com/gitze/techo5-manager-card/main/images/changes.png)

An orange number counts settings that differ between your Echos. **Differences** lists them all. For each you can **Match** the Echos to the common value, or **Keep** the difference as an own value. **Match all** prepares every setting that has a common value, and still sends nothing before you press Apply. Own values are listed below the differences:

![The differences, with Match all, and an own value below](https://raw.githubusercontent.com/gitze/techo5-manager-card/main/images/differences.png)

On a phone:

<img src="https://raw.githubusercontent.com/gitze/techo5-manager-card/main/images/phone.png" alt="The card on a phone" width="320">

The tiles never take more than two rows. If there are more, swipe or scroll them sideways. With twenty Echos:

![Twenty Echos in the dark theme](https://raw.githubusercontent.com/gitze/techo5-manager-card/main/images/many-dark.png)

## Good to know

- The card finds every TECHO5 device on its own. There is nothing to configure.
- It shows switches, selects, numbers and text settings. Settings that a new TECHO5 version adds appear by themselves.
- It shows only what an Echo has. A Show has no light ring, a Dot has no screen.
- It sends one call per Echo. If one fails, the others still get the value and the card names the one that failed.
- An Echo that is offline, or whose model does not offer the value, is left out, and the card says which one and why. It does not get the value later.
- Changes to the microphone, camera, calls, network, access or updates need a second confirmation. **Match all** leaves them alone, so you match them one by one.
- What lets someone in, like SSH, the Remote API, the setup page or web access to the camera, can only be turned on for one Echo at a time. Turning it off works for all together.
- A name, like the player name of the Squeezelite add-on, can only be set on one Echo at a time.
- Firmware updates are shown, but you install them in Home Assistant's own update dialog.
- The card speaks English and German, following the language set in Home Assistant. Less common settings keep the name the device gives them.

## Install

You need:

- one or more devices running [TECHO5](https://github.com/HuskerMinion/techo5#install). The card does nothing without them.
- Home Assistant 2026.8 or later, with these devices added through the ESPHome integration

<!-- ha-marketplace:exclude-start -->
### Marketplace (Home Assistant 2026.11 and later)

[![Open this repository in the Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=gitze&repository=techo5-manager-card&category=plugin)

Or by hand:

1. Go to **Settings > Marketplace** and select **Add from link**.
2. Enter `gitze/techo5-manager-card` and select **Add**.
3. Download the card and reload the browser page.

### HACS (earlier versions)

1. Open HACS, then the menu at the top right, then **Custom repositories**.
2. Enter `gitze/techo5-manager-card` with type **Dashboard**.
3. Download the card and reload the browser page.

### Without either

Copy `techo5-manager-card.js` to `/config/www/` and add `/local/techo5-manager-card.js` as a JavaScript module under **Settings > Dashboards > Resources**.

<!-- ha-marketplace:exclude-end -->

## Add it to a dashboard

The card needs room, so give it a view of its own with the type **Panel**:

```yaml
views:
  - title: Echos
    type: panel
    cards:
      - type: custom:techo5-manager-card
```

Use an administrator account. The card reads the entity registry, and only administrators can store own values.

## Own groups

Labels on your Echos become groups in the card, for example "Kids" or "Quiet at night":

1. Go to **Settings > Devices & services > Devices** and select the Echos.
2. Select **Add label** and choose or create a label. Label the Echo itself, not its sub-devices like "playback".
3. Open the dashboard again. The label is a button above the tiles.

An Echo can be in several groups. A label shows up when at least two of your Echos have it, but not all of them. The card only reads these labels. Any other label you gave your Echos shows up too.

## Own values

An own value is a normal Home Assistant label on the entity, named "Echo own value" (or "Echo eigen" if Home Assistant was set to German when it was created). The card creates it the first time you need it. Remove the label from an entity and the entity follows the others again.

## Help

Something wrong or missing? Open an [issue](https://github.com/gitze/techo5-manager-card/issues) with your Home Assistant version, TECHO5 version and Echo models. Questions about TECHO5 itself belong in the [TECHO5 project](https://github.com/HuskerMinion/techo5).

## Development

The card is one plain JavaScript file with no build step.

```bash
node --test
python3 -m http.server
```

The tests also drive the demo in a headless Chrome. Without Chrome they skip that part. Set `CHROME` to the path of another Chromium browser.

Then open `http://localhost:8000/dev/demo.html` for the card with a made-up Home Assistant. Add `?lang=de`, `&n=20`, `&dark`, `&shared` (two Echos in one room) or `&off` to see other cases. The demo loads its icons from jsDelivr.

`dev/home-assistant.mjs` tests the card in a real Home Assistant with three made-up Echos. GitHub runs it every night with Home Assistant 2026.8, the current version and the beta. To run it yourself you need Docker, Go and Chrome:

```bash
HA=stable node --test dev/home-assistant.mjs
```

To add a language, copy the `en` block in `TEXT`, translate it, and extend `langOf`, `PINS` and the topic titles.

## Credits

This card exists because of [TECHO5](https://github.com/HuskerMinion/techo5) and the people who build it. Thank you to [HuskerMinion](https://github.com/HuskerMinion) and all [contributors](https://github.com/HuskerMinion/techo5/graphs/contributors). TECHO5 names the projects it builds on under [Made possible by](https://github.com/HuskerMinion/techo5#made-possible-by).

If the card is useful to you, give [TECHO5](https://github.com/HuskerMinion/techo5) a star, or [buy HuskerMinion a coffee](https://buymeacoffee.com/huskerminion).

Also worth a look: [TECHO5 Controller](https://github.com/gsotti/techo5-controller) by gsotti. It runs as its own server next to Home Assistant, has nested groups and can keep devices on their values. This card has no server and works only inside Home Assistant.

## Licence

MIT, see [LICENSE](LICENSE). This is a community project, not an official part of TECHO5, and not affiliated with Amazon.
