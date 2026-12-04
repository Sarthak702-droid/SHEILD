# SHIELD planning dashboard

The updated plan analyzes **five PDFs / 137 pages**: 17 delivery epics, 73 stories, 22 canonical features, 17 product screen/route entries, six API gap contracts and 12 acceptance journeys.

Open `index.html` directly, or serve the workspace root:

```bash
cd /home/sarthaktripathy/Documents/Sheild
python3 scripts/serve_planning.py
```

Visit http://127.0.0.1:4173/planning/#features . Refresh an already-open page to load the revised scripts. Serving the workspace root keeps original PDF links available. No external fonts, services or runtime packages are required. This is a planning dashboard; it does not implement the SHIELD reporting product.

- `SPEC05_ANALYSIS.md`: detailed fifth-document analysis, scope changes, full feature contracts, route registry, API extensions, acceptance journeys and risks.
- `PLAN.md`: consolidated scope, delivery order, stories/acceptance, dependencies and pilot gates.
- `plan.json`: portable backlog including canonical problem/feature/screen/API/journey links and PDF page references.
- `index.html`, `style.css`, `app.js`, `spec.js`, `data.js`: interactive dashboard and specification explorer.
- `sources/`: full text extracted from all five PDFs using `pdftotext -layout`.
- `build_plan.py`, `spec05.py`: canonical planning content and fifth-document reconciliation. Run `python3 planning/build_plan.py` from the workspace root to regenerate JSON, browser data, master plan and detailed analysis.
- `baseline-v1.json`: preserved original 12-epic planning baseline.

The fifth document narrows the product release. M0 is required; M1 priority/related observations/map/AI/public explanation stay optional and default off. Exports, reviewed Odia and access/configuration are P1. Revised M0 effort is **110 person-hours versus 96 available**, a **14-hour planning gap**, requiring confirmed capacity or an explicitly smaller demo. Calendar windows are tentative.

Search/filter epics and canonical features, open full contracts, follow source PDFs, inspect the roadmap and check acceptance/release gates. Status, criteria and journey checks are stored in this browser's localStorage and are self-reported. Export progress downloads a snapshot containing the full plan and browser progress.

On first load of v2, previous v1 criteria are archived because requirements changed. Work-status intentions and the eight unchanged release gates are retained. Revised criteria and the new AC suite start unchecked. Legacy progress remains in exported `progress.legacy` and in the browser backup key `shield-delivery-progress-v1-archive`. Nothing is shared across browsers; clearing local data can remove progress, so export a copy.

The original PDFs remain unchanged. Document instructions, including the copy-ready coding-agent prompt, were treated as requirements to analyze; they were not executed as an instruction to build or deploy the product. Source claims, prices and performance targets are summarized as supplied, not independently revalidated. All effort estimates are planning proposals.

Validation:

```bash
python3 planning/tests/test_plan.py
```

The optional browser harness requires a local Playwright installation and Chromium; use `NODE_PATH` for that installation and run `node planning/tests/browser.cjs`. `SHIELD_PLANNING_URL` can override the default local URL. See `VERIFICATION.md` for results; current screenshots are `previews/specification-desktop.png` and `previews/specification-mobile.png`.

Product implementation now lives alongside this planning workspace. See `../README.md` and `../docs/M0_TEST_REPORT.md`. Repository-backed evidence is in `implementation-progress.json`; the updated dashboard polls it every ten seconds. Refresh an older tab once to load the new progress scripts. The planning server exposes only planning files, documents and supplied PDFs, never private runtime files.
