# Planning dashboard verification

Updated 4 December 2026 for Document 05. This verifies the planning artifact only; operational SHIELD acceptance remains untested until the team implements the product and records evidence.

Data and source checks passed:

- Five PDFs / 137 pages, including all 31 pages of the fifth specification.
- 17 unique epics, 73 stories, 22 canonical features, 17 screen/route entries, six API extensions, 12 acceptance journeys and ten problem IDs.
- Nine M0 epics / four M1 / four P1. FEAT-19 spans M0 English and P1 reviewed Odia; M0 has 15 feature entries and 12 screen/route entries.
- Revised M0 demand 110 person-hours, available focus 96, gap 14; optional/pilot work is unallocated.
- Acyclic dependencies, valid feature/problem/screen/epic cross-links and exact source-section page references.
- Browser data matches portable JSON; full detailed feature source contracts are present.

Headless Chromium / Playwright checks passed:

- Six dashboard views and five specification modes render without JavaScript errors.
- Epic phase filters return nine M0, four M1 and four P1 epics; canonical feature search resolves the expected epic.
- Feature release filters return 15 M0 entries and three P1 entries, with FEAT-19 intentionally in both. Full source contract dialogs and feature-to-epic navigation work.
- All 17 screen rows, five state vocabularies, six API cards, 12 journey cards and six reconciliation notes render.
- Legacy v1 acceptance checks are archived rather than silently reused. Work statuses and unchanged release gates are retained; revised criteria start unchecked.
- Revised epic checks, statuses and AC journey checks persist after reload. Checkbox focus survives rerender.
- Export contains the full revised plan, current checks/journeys and archived legacy progress.
- Original PDFs and extracted-text links for all five sources return successfully from the local server.
- All six views and all five specification modes fit a 360px viewport without page-level horizontal overflow; the roadmap scrolls within its own container.
- Mobile full-feature detail, Escape dismissal and desktop/mobile screenshots were inspected.

Tests use isolated browser contexts; they do not change the user's existing browser progress. See `tests/test_plan.py` and optional `tests/browser.cjs`. The dashboard remains dependency-free at runtime and stores self-reported progress per browser origin. These checks do not prove product offline durability, permissions, API correctness, field reliability or production readiness.

## Implementation update

M0 product code and live evidence now accompany the plan. See `../docs/M0_TEST_REPORT.md` for 14 backend integration tests, five browser scenarios, actual API-restart replay and the database/media restore drill. Repository evidence retains physical Android, actual event eligibility and five-member acceptance as pending. The planning server now restricts access to planning, documents and supplied PDFs, excluding all private runtime files.
