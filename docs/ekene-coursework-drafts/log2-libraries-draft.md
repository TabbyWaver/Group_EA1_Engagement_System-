# Log 2 — Libraries (Draft for Ekene)

> **Note:** Every library status below has been verified directly against `package.json`, `apps/web/package.json`, `apps/api/package.json`, TypeScript imports, and Python scripts in the repository.

---

## K3 & K4 [TOOLS] — Verified Library Decisions & Usage Audit

### 1. Three.js — **Verified Used** (`three ^0.186.1`, `@types/three ^0.186.0` in `apps/web/package.json`)

- **Decision:** Selected **Three.js** for interactive 3D venue floor-plan rendering, occupancy heatmap coloring, room hovering/selection, and 3D layout preview.
- **Alternative considered:** **Babylon.js**.
- **Why we chose it:** Three.js is lightweight, widely documented, integrates directly with Angular canvas elements (`apps/web/src/app/components/map/map.ts` and `apps/web/src/app/pages/editor/layout-preview.component.ts`), and provides built-in `ShapeGeometry`, `BufferGeometry`, `MapControls`, `OrbitControls`, `Raycaster`, and `Sprite` labels needed to turn database-stored SVG room paths into extruded 3D floor plans without the heavier game-engine overhead of Babylon.js.
- **Link to the challenge:** Enables event organizers to visually inspect multi-floor venue occupancy hotspots, room names, and spatial crowd distribution over time.
- **System connection:** The Angular `Map` component fetches room SVG shapes and attendance series from the Express API (`/api/floors/:id/rooms`), parses each SVG path into a Three.js `ShapeGeometry` floor mesh and wall `BufferGeometry`, colors room floors via HSL interpolation (`#2ecc40` → `#ff2020`, `#9e9e9e` for unavailable data), and updates mesh colors in real time as the user scrubs or plays the event timeline.

### 2. Apache ECharts — **Planned, not used**

- **Decision:** **Planned, not used.** Replaced by a **custom Angular SVG chart component** (`apps/web/src/app/components/analytics/occupancy-chart.ts`).
- **Alternative considered:** **Chart.js** (and originally Apache ECharts).
- **Why we chose the replacement:** Verification of `apps/web/package.json` and all `.ts` files confirms zero `echarts` dependencies or imports. A custom Angular SVG component avoided external charting bundle bloat and gave direct control over Angular signal reactivity, stepped (hold-last-value) polyline rendering that matches the 3D map's last-known-reading semantics, custom capacity reference lines, wheel/button zoom and pan, keyboard reading inspection (`←`/`→`), and an accessible expanded dialog.
- **Link to the challenge:** Allows organizers to inspect exact room occupancy against room capacity over the official event window without interpolated values disagreeing with the 3D heatmap.
- **System connection:** `Event` (`apps/web/src/app/pages/event/event.html`) binds the selected room's occupancy history and official `event.start_time` / `event.end_time` directly into `<app-occupancy-chart>`, sharing the same deduplicated occupancy utilities (`analytics.utils.ts`) used across the dashboard.

### 3. NumPy — **Planned, not used**

- **Decision:** **Planned, not used.** Replaced by **Python 3.9+ standard library only** (`random`, `argparse`, `collections`, `datetime`, `re`) in `db/slight_automation.py`.
- **Alternative considered:** **Python's built-in `random` module** (which is what was actually used).
- **Why we chose the replacement:** Verification of `db/slight_automation.py` and `data simulation/main.py` confirms zero `numpy` imports. Using Python's built-in `random.Random` (seeded for reproducibility via `--seed`), `deque`, and `Counter` allowed the team to run the agent-based room-graph simulator on any machine with Python 3.9+ without managing binary scientific-package installations.
- **Link to the challenge:** Generates realistic, reproducible multi-room attendance datasets across all three seeded events (`Product Demo Day`, `Business Conference (1 day)`, and `Winter Music Festival`) so the dashboard and 3D heatmap can be demonstrated and tested without physical RFID hardware.
- **System connection:** `db/slight_automation.py` parses events, floors, rooms, and activities directly from `db/seed.sql` and outputs SQL (`db/attendance.sql`) or CSV rows `(room_id, population, time)` at configurable intervals (default 5 minutes) with optional Gaussian sensor noise (`--noise`).
- **Simulator fault-generation check (K4):** Inspection of `db/slight_automation.py` confirms the script generates clean, aggregate room-level occupancy snapshots (`room_id, population, time`). It does **not** generate individual RFID badge detections, missing detections, or duplicate `(room_id, time)` rows (`0` duplicates verified across all `7,496` rows in `db/attendance.sql`).

---

## K5 [TOOLS] — Evidence Figures

### Figure 1: Interactive 3D venue model *(Human screenshot required)*
- **Caption:** `Figure 1: Interactive 3D venue model showing floor selection, floating room labels, Low/Medium/High occupancy heatmap legend, and timeline replay controls.`
- **Action for Ekene:** Capture a genuine screenshot of the running Event page (`Business Conference (1 day)` or `Product Demo Day`) showing the 3D Three.js venue map with room labels enabled and the heatmap legend visible. **Send this 3D screenshot to Ethan for the design specification.**

### Figure 2: Occupancy analytics chart *(Human screenshot required)*
- **Caption:** `Figure 2: Custom Angular SVG stepped occupancy chart displaying recorded room occupancy against room capacity with zoom, pan, and full-event/visible-range statistics.`
- **Action for Ekene:** Capture a genuine screenshot of the `<app-occupancy-chart>` component (standard or expanded view) on the running Event page.

### Figure 3: First ten lines of the attendance simulator's CSV output *(Verified genuine output)*
- **Command run (read-only):** `python3 db/slight_automation.py db/seed.sql --format csv --events 1`
- **Caption:** `Figure 3: First ten data rows of CSV output generated by the Python attendance simulator (db/slight_automation.py) for Product Demo Day (Event 1).`

```csv
room_id,population,time
1,0,2026-11-14 08:15:00+00
1,1,2026-11-14 08:20:00+00
1,0,2026-11-14 08:25:00+00
1,1,2026-11-14 08:30:00+00
1,2,2026-11-14 08:35:00+00
1,0,2026-11-14 08:40:00+00
1,4,2026-11-14 08:45:00+00
1,2,2026-11-14 08:50:00+00
1,4,2026-11-14 08:55:00+00
1,11,2026-11-14 09:00:00+00
```
