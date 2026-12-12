# Joda–Barbil device telemetry demo

Open-Meteo provides real regional CAMS model estimates. The two demo devices, their small per-sample variations, dust spike and stuck-sensor fault are simulated. PM values are µg/m³, not an AQI score. No installed roadside sensors or hardware partnership is claimed. Attribution: [Open-Meteo / CAMS](https://open-meteo.com/en/docs/air-quality-api).

## Local setup

Load `.runtime/env`, then run these commands from the repository root:

```bash
.venv/bin/python scripts/setup.py
.venv/bin/python scripts/setup_sensor_demo.py
.venv/bin/python scripts/enable_demo_features.py
```

The setup creates two virtual device keys in `.runtime/joda-barbil-devices.json` (mode 0600), plus `hardware_partner@shield.demo`, using the existing local demo password. Re-running rotates the two device keys. It refuses hosted databases. The dedicated demo hardware partner has `field.sync`, `task.assigned`, and `sensor.maintain`, with no review/closure/admin permissions. It can open assigned maintenance tickets under `/app/tasks` and record maintenance online. Recording a cleaning does not clear the fault or close a pollution case; varied, fresh measurements establish recovery.

For hosted deployments, apply the matching new SQL files in `supabase/migrations/`, then deploy the API and frontend. Invite or grant the hardware-partner role through the usual site administrator. An administrator can enroll a site-scoped sensor via `POST /api/v1/sites/{site_id}/sensors`, with `name`, an active site `reporter_id`, and `source` (`virtual_open_meteo` or `physical_sensor`). The authenticated admin request needs the normal Origin and CSRF headers. The response returns `device_id` and a secret `device_key` once. The reporting account must retain site reporting access. Revoke a key using `POST /api/v1/sites/{site_id}/sensors/{device_id}/revoke`. Never expose device keys in frontend code.

## Run the stage feed

Start the API and worker with the existing local workflow. `scripts/run-local.sh` now loads private `.runtime/telegram.env` if present. The worker needs both Telegram settings; the API needs neither to ingest readings. For separate processes, load the Telegram file into the worker environment explicitly.

```bash
python3 scripts/simulate_joda_barbil.py
python3 scripts/simulate_joda_barbil.py --spike
python3 scripts/simulate_joda_barbil.py --clog
```

Only one simulator runs per config. When it is already running, invoking `--spike` or `--clog` queues the trigger for its next cycle instead of starting a competing feed. Stop the main feed with Ctrl+C when running it in your terminal. Both locations are fetched every 15 seconds. `--spike` raises Joda PM10 by 250, to at least the 300 demo trigger, for one cycle only. `--clog` holds the first Joda PM10 identical for five cycles (about one minute), then resumes variation. Both flags may be combined. Use `--once` for one normal or spike sample; a clog demonstration requires five samples. Configuration defaults to `.runtime/joda-barbil-devices.json`; `--config` selects another file. Set `SHIELD_URL` for another server or put `url` in that private JSON.

Open the reviewer queue or map. The **Live Corridor Sensors** strip polls every five seconds and labels green OK, red Dust Spike, yellow Needs Cleaning, and gray stale/offline. The regional baseline shows Joda and Barbil source times; it is cached for five minutes, because model cadence is slower than sensor polling. API failures are shown; no baseline is invented.

## Device ingestion contract

`POST /api/v1/ingest/telemetry` authenticates only with `X-Device-Key`; it does not use a browser cookie. Example body:

```json
{
  "id": "<stable reading UUID>",
  "site_id": "<enrolled site UUID>",
  "device_id": "<enrolled device UUID>",
  "latitude": 22.0225,
  "longitude": 85.4251,
  "pm25": 45.2,
  "pm10": 340.1,
  "recorded_at": "<current UTC ISO timestamp>",
  "source_time": "<Open-Meteo model UTC ISO timestamp>",
  "simulated_event": "spike"
}
```

`source_time` is required for virtual devices. `simulated_event` is optional (`spike` or `clog`); physical devices cannot set it. Sample time must be within five minutes, source time within six hours. The stable reading ID makes retries safe; changing its input is rejected. Samples must increase in time and be at least ten seconds apart. Keys are stored only as SHA-256 hashes and bound to one tenant/site/device. Source identity comes from enrollment, not the payload.

The last five PM10 values being exactly equal flags `fouled_sensor` before considering the dust threshold. This simple stage heuristic can flag legitimate flat data too; it is a maintenance prompt, not a calibrated hardware diagnosis. A healthy PM10 ≥300 creates a normal audited report/case on entry into `dust_spike`. Entry into `fouled_sensor` creates a maintenance case and assigns the first active site hardware partner if available; otherwise the live strip shows that assignment is needed. Repeated readings in the same state do not create duplicate cases. Fresh varied samples re-arm transitions. Human inspection and independent case closure stay required.

`GET /api/v1/sites/{site_id}/telemetry/live` is reviewer-only, with fresh/latest sensor status, event links, alert state and an Open-Meteo baseline. Device secrets are never returned. `sensor_readings` preserves the sample history and source metadata. Nearby latest healthy readings within 500 metres and five minutes provide `C=min(1,PM10/350)` in priority contexts. Fouled, stale, revoked and other-site sensors are excluded. Virtual corroboration is labeled simulated, not independent physical evidence. Healthy PM10 ≥300 promotes inspection priority. A recorded dust-spike case retains inspect-first priority after readings recover; current corroboration still excludes fouled and stale samples. Reviewer overrides remain explicit.

The earlier four-road session-authenticated demo is retained at `/api/v1/ingest/telemetry/virtual` for compatibility with `scripts/joda_feed.py`; it is separate from the new device-key contract.

## Telegram delivery

The bot token is in `.runtime/telegram.env`, never committed. Open [@Detan_bot](https://t.me/Detan_bot) and send `/start`. Run `python3 scripts/configure_telegram.py` to resolve your sole private chat and save `SHIELD_TELEGRAM_CHAT_ID` privately. If several people have contacted the bot, pass `--chat-id` explicitly. The backend worker must load the settings. Telegram bot messaging is free for normal demo traffic; enable phone notifications.

The worker claims durable `sensor_events` after the ingest transaction commits. Telegram alerts include the source disclosure, fault/spike status and case/task IDs. Provider acceptance marks `sent`; it does not prove the phone displayed the alert. No destination means events stay pending. A failed or interrupted HTTP send is not automatically retried, to avoid duplicate alerts after an ambiguous provider reply. `failed` and interrupted `sending` events need operator reconciliation. Hosted delivery requires the existing scheduled worker trigger to be running with bot settings.

Honest narration: “Shield is running on live Open-Meteo/CAMS estimates for Joda–Barbil plus a virtual sensor feed. The truck convoy and clogged sensor are simulated. A pilot hardware partner can send authenticated physical-device readings to this API.”
