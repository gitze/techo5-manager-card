# TECHO5 Manager

A Home Assistant dashboard card for [TECHO5](https://github.com/HuskerMinion/techo5) devices. It sets all your Echos at once, all of one model or room, or a single one.

With several Echos, changing the bass or the wake word threshold everywhere means opening every device page in Home Assistant. This card has one row per setting instead. It shows the value the Echos share and names the ones that differ.

![The card with six Echos](https://raw.githubusercontent.com/gitze/techo5-manager-card/main/images/overview.png)

## What it does

- Finds every TECHO5 device on its own. There is nothing to configure.
- Shows switches, selects, numbers and text settings by topic, from sound to system and access. The search finds a setting by name.
- Sends nothing until you press **Apply**. Before that you see each change and the old values.
- Asks a second time when a change affects the microphone, camera, calls, access or updates.
- Sends one call per Echo. If one does not answer, the others still get the value and the card names the one that failed.
- Remembers values that are meant to differ. **Keep** marks them as own values, and changes for all Echos leave them alone.
- Shows which devices have a firmware update. Installing it stays in Home Assistant's own update dialog.
- Shows only settings an Echo has. A Show has no light ring, a Dot has no screen.
- Uses smaller tiles and group buttons from ten Echos on.
- Speaks English and German, following the language set in Home Assistant. Names of further settings come from the device.

![Twenty Echos, dark theme](https://raw.githubusercontent.com/gitze/techo5-manager-card/main/images/many-dark.png)

## Install

You need Home Assistant 2025.7 or later with your TECHO5 devices added through the ESPHome integration.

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

## Own values

An own value is a normal Home Assistant label on the entity, named "Echo own value" (or "Echo eigen" if Home Assistant was set to German when it was created). The card creates it the first time you need it. Remove the label from an entity and the entity follows the others again.

## Development

The card is one plain JavaScript file with no build step.

```bash
node --test
python3 -m http.server
```

Then open `http://localhost:8000/dev/demo.html` for the card with a made-up Home Assistant. Add `?lang=de`, `&n=20`, `&dark` or `&off` to see other cases. The demo loads its icons from jsDelivr.

To add a language, copy the `en` block in `TEXT`, translate it, and extend `langOf`, `PINS` and the topic titles.

## Licence

MIT. This is a community project. It is not part of TECHO5 and not affiliated with Amazon.
