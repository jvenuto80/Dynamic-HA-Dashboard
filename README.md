<p align="center">
  <img src="addon/logo-glance.png" alt="Glance — Dynamic HA Dashboard" width="520" />
</p>

<h1 align="center">Glance — HA Dashboard</h1>

<p align="center">
  A custom, high-polish <strong>Home Assistant</strong> dashboard — <strong>React 19 + TypeScript + Vite</strong>,
  talking directly to HA over its WebSocket API, with a fully editable tile/room
  layout and a lot of "premium feel" motion and ambient effects.
</p>

<p align="center">
  <a href="https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki"><img src="https://img.shields.io/badge/Docs-Wiki-blue?style=for-the-badge" alt="Wiki" /></a>
  <a href="https://venmo.com/u/jvenuto" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/badge/Buy%20me%20a%20beer-%F0%9F%8D%BA-FF8C42?style=for-the-badge" alt="Buy me a beer" /></a>
</p>

---

## 📖 Full documentation lives in the Wiki

This README is the quick tour. For step-by-step guides, configuration reference,
architecture, and troubleshooting, head to the **[Glance Wiki](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki)**:

| | |
|---|---|
| 🚀 **[Installation](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Installation)** | Run as an HA app or locally; kiosk / direct-port setup |
| ⚙️ **[Configuration](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Configuration)** | Connect to HA, no-code first-run setup, themes, persistence |
| ✨ **[Features](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Features)** | Tiles, glance strip, media + Music Assistant, vacuum, ambient |
| 🍳 **[Recipes](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Recipes)** | Quick how-tos: camera on a tile, reverse a slider, UniFi NOC |
| 🖥️ **[NOC / Servers Dashboard](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/NOC-Servers-Dashboard)** | Infrastructure monitoring board, switch port maps |
| 💾 **[Layout: Backup & Restore](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Layout-Backup-and-Restore)** | Export/import your dashboard between devices |
| 🏗️ **[Architecture](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Architecture)** | Source layout, data flow, settings persistence |
| 🛠️ **[App Development](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/App-Development)** | Build, versioning, releasing |
| ❓ **[Troubleshooting / FAQ](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Troubleshooting)** | Common issues and fixes |
| 🖼️ **[Screenshots & Motion](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Screenshots)** | The full gallery and animation clips |

---

## Screenshots

| | |
|---|---|
| ![Main dashboard](screenshots/01-main.png) | ![Assist voice/chat](screenshots/70-assist.png) |
| **Main dashboard** — editable tile/room layout | **Voice & Assist** — ask or command; answered inline |
| ![Now-playing flyout](screenshots/20-flyout-media.png) | ![NOC servers board](screenshots/10-noc.png) |
| **Media flyout** — now-playing artwork, scrubber, transport | **NOC (servers) board** — nodes, switch **port maps**, alerts |

The same layout reflows from a full-size wall display down to a phone, where the
sidebar gives way to **swipe navigation** and **pull-to-refresh**.

<p align="center"><img src="screenshots/60-mobile.png" alt="Mobile layout" width="280" /></p>

> 🖼️ **[See the full gallery and motion clips →](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Screenshots)** — light/vacuum/Music-Assistant flyouts, edit mode, settings, and every ambient backdrop.

### In motion

| | |
|---|---|
| ![View switching](media/01-view-switching.gif) | ![Scene color wash](media/10-scene-wash.gif) |
| **View switching** — staggered tile-entrance cascade | **Scene color wash** — the room flashes in the scene's color |
| ![Assist](media/09-assist.gif) | ![Pull to refresh](media/11-pull-refresh.gif) |
| **Assist** — voice or text, answered inline | **Pull-to-refresh** — elastic drag-to-reload |

---

## Highlights

- 🧩 **Editable tile / room layout** — drag-and-drop tiles, multiple pages, per-tile settings. No JSON editing. → [Features](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Features)
- 🏠 **Room Summary tiles** — pick a Home Assistant area and see its temperature, humidity, lights on and any problems at a glance, with a device flyout. → [Features](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Features#room-summary-tiles)
- 🎚️ **Rich device controls** — slide-to-dim lights, slide-to-position covers, climate, locks, alarm panels (arm/disarm with keypad), scenes, scripts.
- 🗣️ **Voice & Assist** — a floating mic button opens **Home Assistant Assist**; speak or type a command and your conversation agent answers, inline. → [Features](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Features#voice--assist)
- 🎵 **Media + Music Assistant** — auto now-playing page, device de-dup, library search and cast. → [Features](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Features#media--music-assistant)
- 🧹 **Vacuum control center** — live map, room select, suction & mode (built for Dreame, degrades gracefully).
- 🖥️ **NOC monitoring board** — servers, switches, UPSes, Docker, UniFi-style **switch port maps** with PoE power-cycle. → [NOC Dashboard](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/NOC-Servers-Dashboard)
- 🌦️ **Ambient backdrop** — weather-reactive rain/snow, lightning in storms, time-of-day tint.
- ✨ **Delightful motion** — spring-open flyouts, staggered tile cascades, and a **scene color wash** that flashes the room in the scene's own color (burst / curtain / glow). → [Features](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Features#premium-feel-polish)
- 🎨 **Theming** — 4 themes, full accent recolor, configurable date/time & duration formats.
- 🌍 **Seven languages** — English, Russian, German, French, Polish, Dutch & Spanish; switch in **Settings → Appearance → Interface language**, remembered per device.
- 👥 **Zero-config people & weather** — `person.*` and `weather.*` entities are auto-discovered.
- 🗺️ **Threat map tile** (opt-in) — plot IPs from any sensor's list attribute on an inline world map, with IP masking. → [Threat map tile](#threat-map-tile)
- ⏲️ **Voice timers tile** (opt-in) — live countdowns for timers set on your Home Assistant voice satellites; hides when none are running. → [Voice timers tile](#voice-timers-tile)
- 💾 **Backup & restore** — export your whole dashboard to a portable JSON file; API tokens are stripped. → [Backup & Restore](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Layout-Backup-and-Restore)
- 📱 **Responsive + kiosk-ready** — wall display to phone, with **swipe navigation**, **pull-to-refresh**, and Fully Kiosk support.
- 🏠 **Runs as a Home Assistant app** — Supervisor-managed, served in the sidebar via Ingress.

---

## Quick start

```bash
npm install
npm run dev        # Vite dev server on http://localhost:3000
npm run build      # tsc -b + vite build  → dist/
npm run preview    # serve the production build
```

Strict TypeScript is enforced (`noUnusedLocals`); **the build must be 0 errors.**

## Personalising

Nothing about a particular home is hard-coded. A new install starts from the
generic starter in `addon/layouts.template.json` (`light.living_room`,
`scene.good_morning`, and similar placeholders). After that, entity choices
live in the add-on's layout and settings:

- **Cameras** — a Cameras page lists every `camera.*` entity until you edit the
  page and add or remove cameras. That saved list is the view's `cameras` array
  in `layouts.json` (`{ "entity_id", "name?" }`).
- **Scene pills** — each view's `scenes` array is the entity ids. Optional
  `sceneStyles`, keyed by entity id, sets `name`, `icon`, and `color`. Without
  a style the pill uses the entity's friendly name, `mdi-palette`, and `#6366f1`.
- **People** — every `person.*` entity is discovered automatically. Set `people`
  in settings (`settings.json`, synced through `/settings`) to an ordered list
  of `{ "entity_id", "name?" }` when you want a custom order or display name.
  A listed `name` wins over the friendly name.

Set your connection in the in-app **Settings** modal (HA URL + long-lived token),
or copy `.env.example` → `.env`. Full first-run walkthrough → **[Configuration](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Configuration)**.

## Threat map tile

An opt-in tile that plots a list of IP addresses from **any** sensor onto a small
world map. Nothing about a particular firewall is built in: you point it at a
sensor and tell it which attribute holds the list.

**Feed it** a sensor whose attributes contain a list of rows. Each row needs an
IP plus a country name or 2-letter code (`cc`); `lat`/`lon` are optional. An
optional `home` attribute (`{ "lat", "lon" }`) draws a home marker.

```json
{
  "state": "3",
  "attributes": {
    "threats": [
      { "ip": "203.0.113.24", "country": "Brazil", "cc": "BR" },
      { "ip": "198.51.100.77", "country": "Germany", "cc": "DE", "lat": 50.1, "lon": 8.7 },
      { "ip": "2001:db8:4c2:9::17", "cc": "AU" }
    ],
    "home": { "lat": 39.8, "lon": -98.6 }
  }
}
```

One way to get there, e.g. for UniFi blocked traffic or any other firewall: a
`command_line` (or template) sensor that polls your firewall's blocked-traffic
list and exposes it as a list attribute:

```yaml
command_line:
  - sensor:
      name: Blocked threats
      command: "python3 /config/scripts/blocked_threats.py"  # prints {"threats": [...]}
      value_template: "{{ value_json.threats | length }}"
      json_attributes: [threats]
      scan_interval: 300
```

**Add it** in edit mode: **+ Add tile → Threat Map**. Its settings open right
away. Pick the sensor and, if your data differs from the defaults, set the list
path (`threats`, dotted paths like `data.blocked` work), the IP field (`ip`),
country field (`country`, `cc` is always accepted), optional latitude/longitude
fields (`lat`/`lon`), home path (`home`) and max points (`50`). Everything is
stored on the tile in your layout.

- **Mask IP addresses** (on by default) hides the last IPv4 octet
  (`203.0.113.x`) and the IPv6 interface ID (`2001:db8:4c2:9::/64`).
- **Hide when empty** (on by default) makes the tile take no space when the list
  is empty or the sensor is unavailable. Edit mode always shows it, with the
  configured path, so you can fix a wrong setting.
- Rows without `lat`/`lon` are placed at a bundled **country centroid**. That is
  coarse, country-level placement only. Rows whose country can't be resolved are
  listed as text under the map instead of being guessed.
- The map is an inline SVG drawn in the browser. **No external requests**: no
  map tiles, CDNs, fonts or images. Tap the tile for a list of the points.
- **Animation** (off by default, opt-in per tile) adds pulsing dots on each
  source and animated attack lines arcing from each source to your home. It is
  pure CSS/SVG (no timers, no extra requests), draws at most 12 lines (one per
  source location, taken from the first rows of the list) and 50 pulsing dots,
  and pauses while the tab is hidden. Existing tiles stay static until you turn
  it on.
- **Home location** for the lines: the tile's **Home latitude / Home longitude**
  override if both are set, else the sensor's home path, else Home Assistant's
  home (`zone.home`, or the latitude/longitude in its core config), read at
  runtime and never saved in the layout. With no home location, only the
  pulsing dots are shown, no lines. Note that an override is saved on the tile,
  so it is included in a layout export.
- **Reduced motion:** if the device or browser asks for reduced motion
  (`prefers-reduced-motion`), the map stays static even with Animation on.

## Voice timers tile

An opt-in tile with live countdowns for timers you start by voice ("set a 10
minute pasta timer") on Home Assistant voice satellites. It needs Home Assistant
**2026.12 or newer**, where each satellite exposes a `timer_list` entity (its
state is the number of running timers). On older versions the tile stays hidden
and edit mode shows a short hint.

**Add it** in edit mode: **+ Add tile → Voice Timers**. Its settings open right
away. Use **Add timer list** to pick one or more `timer_list` entities. Each
source can have an optional **speaker / room label**; the default is the
entity's area, then its friendly name. Everything is stored on the tile:

```json
{
  "entity_id": "glance.voice_timers",
  "voiceTimers": {
    "sources": [
      { "entity_id": "timer_list.demo_kitchen_timers", "label": "Kitchen" },
      { "entity_id": "timer_list.demo_office_timers" }
    ],
    "hideWhenEmpty": true,
    "finishedVisibleSec": 300,
    "showCancelled": false
  }
}
```

- Each row shows the label, the timer name (or "10 min timer"), a big countdown
  and a slim progress bar. Active timers come first (soonest first), then
  paused (frozen, with a **Paused** badge), then finished ones (**Done**, most
  recent first).
- **Show finished timers for** (seconds, default `300`, `0` = never) controls
  how long a finished timer stays. **Show cancelled timers** is off by default.
- **Hide when empty** (on by default) makes the tile take no space when no timer
  is shown. Edit mode always shows it, with the number of sources.
- Default size is 2×1; with more than two timers it grows to two rows and adds
  a "+N more" line when they don't fit. Set a size in the tile settings to pin
  it.
- Updates are pushed by Home Assistant (`timer_list/item/subscribe`) over the
  existing connection. Countdowns run in the browser on one shared 1-second
  ticker, only while a timer is counting down. After a reconnect each list is
  replaced by a fresh snapshot; an unavailable satellite shows nothing and is
  retried when it comes back.
- Honors `prefers-reduced-motion`: no progress-bar transitions and no pulse on
  finished timers. The tile is read-only (no pause/cancel buttons).

## Tiles on network-monitor pages

A network-monitor (NOC) page can also hold ordinary tiles. They show below the
monitor panels, in the same grid and with the same tiles as any other page
(Threat Map and Up Next included). In edit mode, use the **Monitor / Tiles**
switch at the top of the page: **Monitor** is the NOC builder, **Tiles** is the
normal tile editor for that page. A NOC page with no tiles looks the same as
before.

## Layout API: revisions (ETag / If-Match)

The layout is shared by every device, so writes are checked against a revision
to stop a stale tab or tablet from overwriting newer changes. If you script
against `/layout`:

- `GET /layout` → `200` layout JSON, or `204` when nothing is saved. Both carry
  `ETag: "<revision>"` (sha256 of the stored file).
- `POST`/`PUT /layout` (body = layout JSON) and `DELETE /layout` (reset) accept
  `If-Match: "<revision>"`. If it doesn't match the current revision you get
  `409 {"error":"layout changed","revision":"<current>"}` and nothing is
  written: GET again, reapply your change, retry.
- Success → `200 {"ok":true,"revision":"<new>"}` plus the new `ETag`.
- `If-Match` is optional for backward compatibility. Writes without it are still
  accepted (and logged), but they can overwrite someone else's newer edit.

In the dashboard, a refused save reloads the newer layout and shows a notice
asking you to redo your last edit. A tab that becomes visible again (with no
unsaved edit, not in edit mode) quietly picks up layout changes made elsewhere.

---

## Run as a Home Assistant App

Prefer to run it on the HA server itself? Glance ships as a Supervisor-managed
app, served in the sidebar via **Ingress**.

[![Open your Home Assistant instance and show the add app repository dialog with a specific repository URL pre-filled.](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fjvenuto80%2FDynamic-HA-Dashboard)

Click the button to add the repository in your own HA, then install **Glance — HA
Dashboard**. This install method needs a Supervisor (HA OS or Supervised); on HA
Container/Core (no app store) you can self-host Glance instead and point it at HA
— see the **[Installation](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Installation)** guide (Option 2).

> 📘 **Full install guide** — manual steps, kiosk / direct-port access, and updating →
> **[Installation](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Installation)**. First-time token setup →
> **[Configuration](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Configuration)**.

---

## Tech stack

React 19.1 · TypeScript ~5.8 (strict) · Vite 6 · `home-assistant-js-websocket` ·
`@dnd-kit` · Material Design Icons · single stylesheet (`src/styles/theme.css`).

More detail → **[Architecture](https://github.com/jvenuto80/Dynamic-HA-Dashboard/wiki/Architecture)**.

---

## Credits

Built and maintained by [@jvenuto80](https://github.com/jvenuto80).

With thanks to community contributors:

- **Translations & multi-language (i18n) support** — English, Russian, German,
  French, Polish, Dutch & Spanish by [@efimofline](https://github.com/efimofline)
  ([#35](https://github.com/jvenuto80/Dynamic-HA-Dashboard/pull/35),
  [#36](https://github.com/jvenuto80/Dynamic-HA-Dashboard/pull/36)).
- **Room Summary tiles** — the area-based room card, summary engine and room
  flyout by [@efimofline](https://github.com/efimofline)
  ([#50](https://github.com/jvenuto80/Dynamic-HA-Dashboard/pull/50)).

---

## Contributing

Install the privacy hook once, and point it at a denylist that stays **outside**
this repository (names, hostnames, and anything else that must not be published):

```bash
npm run hooks:install
export GLANCE_PRIVACY_DENYLIST=/path/outside/the/repo/privacy-denylist.txt
```

`npm run privacy:check` (also run by `npm run lint`) scans tracked files for
private addresses. Documented examples such as `192.168.1.10`, `10.0.0.10`, and
`homeassistant.local` are listed in `.privacy-allowlist`. When
`GLANCE_PRIVACY_DENYLIST` or `GLANCE_PRIVACY_DENYLIST_CONTENT` is unset, that
half of the check is skipped and only the generic address rules run. A matched
denylist term is never printed.

### Regenerating screenshots and clips

Committed images are captured from a built-in **demo home** (generic people,
rooms, devices and servers served by a mocked Home Assistant), never from a real
instance. With Playwright and `ffmpeg` installed:

```bash
npm run screenshots   # screenshots/*.png
npm run shots:noc     # screenshots/10-noc.png, 11-noc-port-flyout.png
npm run record        # media/*.mp4, *.gif, *.jpg (CLIPS=02,04 re-records only those)
```

Each script starts its own dev server with the demo data in `scripts/demo/`.
Capturing a live instance needs `GLANCE_CAPTURE_LIVE=1` plus `BASE_URL`, and
those images must not be committed.

## License

Copyright (c) 2026 jvenuto80. All rights reserved. See [LICENSE](./LICENSE).

You may use, modify, and share this project **for free, with attribution** to the
Owner and a link back to this repository. You may **not sell it** or use it for
commercial gain, and derivatives must keep these same terms.

---

## Support

If this dashboard made your home feel a little more premium, you can say thanks:

<a href="https://venmo.com/u/jvenuto" target="_blank" rel="noopener noreferrer"><img src="https://img.shields.io/badge/Buy%20me%20a%20beer-%F0%9F%8D%BA-FF8C42?style=for-the-badge" alt="Buy me a beer" /></a>

> Companion file: [TODO.md](./TODO.md) tracks remaining ideas and decisions.
