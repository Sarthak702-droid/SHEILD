# Live Joda–Barbil virtual feed

This demo polls real Open-Meteo/CAMS regional model estimates, then adds illustrative road offsets (0, +4, −2, +8 µg/m³) to both pollutants. The four coordinates are virtual demonstration points, not surveyed sensor installations. PM concentrations are not an Indian AQI index. Open-Meteo returns a model grid coordinate that can differ from the requested coordinate. Its global CAMS source has roughly 45 km resolution, so it cannot resolve individual roads. Attribution: [Open-Meteo](https://open-meteo.com/en/docs/air-quality-api) and [CAMS](https://atmosphere.copernicus.eu/).

## Prepare the backend

Apply `migrations/20261212140000_telemetry.sql` through the existing local `scripts/setup.py` migration workflow. Hosted Supabase uses the matching migration in `supabase/migrations/`; deploy the updated API and frontend together after applying it. The backup/transfer allowlists include the telemetry and device sensor tables.

Use a dedicated demo site and a user with reporter membership there. Set that site’s `observation_map` and `priority_rules` features through Console → Settings as its configuration owner. The local fictional site can use `scripts/enable_demo_features.py`. Geographic boundary configuration remains independent of these virtual road points; the map reports outside-site points honestly.

## Free phone notifications: Telegram

Ordinary bot messaging is free within Telegram’s rate limits. This sends a Telegram notification, not an SMS. On your phone:

1. Open [@BotFather](https://t.me/BotFather), use `/newbot`, and save the token privately.
2. Open your new bot and press **Start** (or send `/start`). Enable Telegram phone notifications.
3. Obtain your own numeric chat ID from the Bot API `getUpdates` response (`message.chat.id`). Do this privately; the request URL contains the bot token. No webhook is needed.
4. Configure the **backend** process with `SHIELD_TELEGRAM_BOT_TOKEN` and `SHIELD_TELEGRAM_CHAT_ID`, then restart it. Never put the bot token in frontend variables, source control, or screenshots.

The backend sends only the virtual road ID, demo warning and case ID. `sent` means Telegram accepted the message, not proof the phone displayed it. Missing settings return `not_configured`; failures return `failed`. Each incident is claimed once after the database commit. A process crash or network ambiguity can leave `sending` or `failed`; no automatic resend is attempted, to avoid duplicate notifications. This is a hackathon delivery path, not a production notification queue.

## Run the feed

The 20-line entrypoint uses a standard-library helper, so no Python package install or Open-Meteo account is required. SHIELD itself still requires authenticated, site-scoped access.

```bash
export SHIELD_URL=http://127.0.0.1:4180
export SHIELD_SITE_ID='<demo-site UUID>'
export SHIELD_IDENTIFIER='<local reporter identifier>'
read -rs -p 'SHIELD password: ' SHIELD_PASSWORD; echo
export SHIELD_PASSWORD
python3 scripts/joda_feed.py
```

For hosted Supabase, use `SHIELD_URL=https://your-host` and a reporter’s `SHIELD_ACCESS_TOKEN` instead of identifier/password. The token must be from a current signed-in session. Expiry or revoked access stops the feed; refresh the token before rehearsal. The client obtains the session CSRF token and supplies Origin and an idempotency key to the API.

The default interval is 60 seconds, configurable with `--interval` (minimum 30). Polling does not increase the model’s actual update frequency. Every record preserves both the source timestamp and sampling time. Missing, invalid or older-than-six-hour source values stop the feed; no fallback readings are fabricated. Transient POST network failures retry the same body and operation ID. Map readings show stale after three minutes without receipt; source age is also shown.

Open **Console → Observation map** for this site. Four virtual markers and a numerical feed list update every ten seconds, including in offline vector view. This latest feed is independent of the report date and geofence filters. A stopped feed remains visibly marked stale.

## Stage the truck convoy

```bash
python3 scripts/joda_feed.py --spike
```

Stop the baseline feed with Ctrl+C before starting the spike feed. The first cycle adds **250 µg/m³ to joda-1 PM10 only**, explicitly marked simulated. Subsequent cycles return to the live regional baseline plus offsets. `--once` posts just one cycle and exits; after `--once --spike`, run a baseline cycle to restore the displayed value.

Crossing the demonstration trigger of PM10 ≥250 creates one ordinary, audited dust case with `inspect_first` priority in the enabled priority queue and sends the configured Telegram alert. This threshold is an application demo rule, not a regulatory or health classification. Continuing above the trigger creates no extra cases or alerts. A below-trigger reading re-arms that road; a later crossing creates another incident. If the regional baseline is already above the trigger, a baseline incident may exist and `--spike` will not create another until the road falls below it. No inspection, mitigation or closure is automatically approved.

## Honest judge narration

“Right now, Shield is running on live Open-Meteo/CAMS model estimates for Joda–Barbil plus a virtual sensor feed. In a real DMF pilot, a local Odisha hardware partner could plug physical sensors into this API after adding device authentication. The road offsets and truck spike are simulated; no physical sensors are installed.”

Only name a specific hardware partner such as Aurassure if you have verified the proposed integration; do not imply an existing partnership. The current endpoint accepts the explicitly virtual source only; physical devices need their own authenticated ingestion contract.
