# Log 3 — Quality Assurance Feature Tests (Draft for Ekene)

> **Date conducted:** 2026-12-14  
> **Tester:** Ekene (automated Vitest & Node.js test verification on branch `ekene/audit-fixes`)  
> **Note:** Live browser console error counts and screenshots for Test 18 should be confirmed in a running browser session before final submission.

---

## K6 [QA] — Release 1 Feature Tests (Tests 1, 9, 13, 16, 18)

| Test # | Feature | Expected Result | Actual Result | Date | Tester | Evidence | Final Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Test 1** | Simulated RFID data generator | Generate 100 detections across 4 zones over 2 hours where every row contains non-empty Badge ID (no attendee names), Card category, Zone ID, and Timestamp. | The implemented Python simulator (`db/slight_automation.py`) generates **aggregate room-level occupancy counts** (`room_id, population, time`) rather than individual RFID badge detection rows (`badge_id`, `card_category`, `zone_id`, `timestamp`). Individual badge-level RFID stream generation is not built in the current prototype. | 2026-12-14 | Ekene | `db/slight_automation.py:469-473` (`room_id,population,time` CSV schema) and Figure 3 output. | **Not built** *(aggregate room simulator exists; per-badge RFID generator not built)* |
| **Test 9** | Hotspot heatmap | With controlled readings Room A = 100, Room B = 50, Room C = 10, threshold/capacity = 60: Room A is darkest/red and flagged; Rooms B and C are not flagged; changing the time position to exclude Room A's high reading changes its shading. | Verified with controlled fixture (`max_occupancy = 60` representing the threshold): at `10:00`, Room A (`100`) renders clamped red (`#ff2020`) and is flagged `Over capacity` (`isOverCapacity: true`), while Room B (`50`) and Room C (`10`) are not flagged. Advancing the timeline to `10:30` where Room A drops to `20` clears the flag and updates its color away from `#ff2020`. **Semantic note:** The current heatmap computes occupancy as a **percentage of each room's `max_occupancy`** (`population / max_occupancy`), not raw reading counts against a global numeric threshold. | 2026-12-14 | Ekene | `apps/web/src/app/components/map/map.spec.ts` (`K6 Test 9 & K8 Test 22/23`), `npm test` (85/85 passed). | **Pass** *(with documented capacity-ratio semantics)* |
| **Test 13** | Stall comparison chart | Display Stall A (40 visits/hr) vs Stall B (25 visits/hr) over 3 hours with values, labels, legend, and time axis. | No multi-stall comparison chart component exists in the codebase. The implemented analytics chart (`OccupancyChart`) displays single-room occupancy over time against room capacity. | 2026-12-14 | Ekene | Inspection of `apps/web/src/app/components/analytics/` (`occupancy-chart.ts` only). | **Not built** |
| **Test 16** | Route display | Display attendee route sequence `Entrance → Hall → Stall A → Exit` with no extra connections. | No attendee route/path visualization is implemented in the 3D map or dashboard. | 2026-12-14 | Ekene | Inspection of `apps/web/src/app/components/map/map.ts` and `apps/web/src/app/pages/event/`. | **Not built** |
| **Test 18** | Interactive 3D venue map | Switch between Ground, First, and Second floors; verify room counts match the floor plan; inspect a room to see its name and occupancy; record browser console errors. | Using Event 2 (`Business Conference (1 day)` in `db/seed.sql`, the 3-floor event): **Ground Floor = 5 rooms** (Exhibition Hall, Main Hall, Cloakroom, Foyer, Café), **First Floor = 5 rooms** (Seminar Room 1, Boardroom, Meeting Room 1, Breakout Space, Meeting Room 2), **Second Floor = 6 rooms** (Workshop A, Workshop B, Landing, Lounge, Poster Gallery, Green Room) — all 16 room SVG paths parse cleanly with zero errors. Floor switching, room hover/selection, and room name/occupancy display verified in Vitest (`map.spec.ts`: 17/17 passed). *(Live browser console error count: **to be confirmed by Ekene in browser DevTools**.)* | 2026-12-14 | Ekene | `db/seed.sql:60-80`, `apps/web/src/app/components/map/map.spec.ts` (17/17 passed). | **Pass** *(pending live browser console count check)* |

---

## K7 [QA] — Worked Testing Example (Based on Test 18 / 3D Venue Geometry)

1. **Test setup:** Create a rectangular room (`100 × 80`, area `8000`) in the layout editor (`M 0 0 L 100 0 L 100 80 L 0 80 Z`), cut a 20-unit doorway along the top wall at `(50, 0)`, serialize the SVG path, and load it into the 3D venue map (`Map.parseSvgPath2`).
2. **Expected result:** The 3D map renders a complete rectangular floor (`area = 8000`) with a 20-unit gap in the top wall (two wall segments: `(0,0)→(40,0)` and `(60,0)→(100,0)→(100,80)→(0,80)→(0,0)`) and no misplaced wall cutting across the floor.
3. **Actual result (before fix — Audit H06):** Previously, cutting a doorway split or malformed the SVG path in ways that could break the closed room floor polygon or misplace wall segments when parsed by `parseSvgPath2`.
4. **Root cause:** `path-utils.ts` lacked a doorway-cutting helper (`cutDoor`) that re-anchored the path at the doorway gap (`M` command separating wall polylines while preserving the continuous room floor perimeter).
5. **Correction implemented:** Added `cutDoor()` in `apps/web/src/app/pages/editor/path-utils.ts` and validated all 32 seeded room shapes in `db/seed.sql` against `Map.parseSvgPath2()`.
6. **Before-and-after evidence:**
   - Regression test added in `apps/web/src/app/components/map/map.spec.ts:28-40` (`reads an editor doorway as a gap in the wall without cutting across the room floor`).
   - Verified `Math.abs(ShapeUtils.area(shape.getPoints())) === 8000` and exact wall polylines `[[(0,0),(40,0)], [(60,0),(100,0),(100,80),(0,80),(0,0)]]`.
7. **Retest result:** **Fail (fixed, retested)** — `map.spec.ts` passes (17/17 tests), and all 32 seeded venue rooms render with intact floor geometry.

---

## K8 [QA] — Release 2 Feature Tests (Tests 22 and 23)

| Test # | Feature | Expected Result | Actual Result | Date | Tester | Evidence | Final Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Test 22** | Heatmap replay | Selecting a historical timestamp shows readings for that time; advancing forward updates occupancy & color when data changes; scrubbing backward restores the earlier historical state; 1× playback visits recorded samples without skipping. | Verified with controlled fixture (`10:00` → `10:30` → `10:00`) and 3-day 5-minute sample playback test: moving forward changed Room A from `100` (`#ff2020`, Over capacity) to `20` (green/low, not flagged); moving backward restored `100` (`#ff2020`, Over capacity); 1× playback visited 5-minute samples (`5`, `10` min) without skipping. | 2026-12-14 | Ekene | `apps/web/src/app/components/map/map.spec.ts` (`visits every recorded sample at 1x playback...` & `K6 Test 9 & K8 Test 22/23`), `npm test` (85/85 passed). | **Pass** |
| **Test 23** | Room-level detail | Selecting a room displays occupancy matching the authoritative dataset / database fixture. | Verified in `map.spec.ts` (persistent room selection displays `Room B: 50 / 60` matching the authoritative fixture; hovered & selected room details also match `12 / 40` and `28 / 40` across timestamps) and verified backend `calculateOccupancyPeaks` against local `db/seed.sql` + `db/attendance.sql` (exact venue peaks preserved: Product Demo Day `214`, Business Conference `468`, Winter Music Festival `4832`). | 2026-12-14 | Ekene | `apps/web/src/app/components/map/map.spec.ts` (`K6 Test 9 & K8 Test 22/23`, `M25`), `apps/api/test/occupancy-peaks.test.js` (3/3 passed). | **Pass** |
