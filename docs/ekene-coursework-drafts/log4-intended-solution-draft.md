# Log 4 — Intended Solution, Architecture & Evidence (Draft for Ekene)

---

## K9 [SOL] — Technical Decisions Explained

- **Angular (`@angular/core ^22.2.0`):** Selected for structured component architecture, TypeScript type safety, reactive signals (`computed`, `linkedSignal`, `httpResource`), and built-in routing/testing (`Vitest`) across the login, dashboard, event analytics, and layout editor views.
- **Express.js (`express ^5.3.0`):** Selected for lightweight REST API routing (`events`, `floors`, `rooms`, `layouts`, `auth`), PostgreSQL-backed session authentication (`express-session` + `connect-pg-simple`), and serving the built Angular bundle from a single Render web service.
- **PostgreSQL (`pg ^8.23.1`):** Selected for relational integrity across `users`, `events`, `eventpermissions`, `floors`, `rooms`, `activities`, and `attendance`, with foreign-key enforcement preventing accidental deletion of rooms that have recorded attendance/activity data.
- **Three.js (`three ^0.186.1`):** Selected over Babylon.js for lightweight browser-based 3D floor-plan extrusion from SVG paths, real-time HSL occupancy heatmap coloring, raycast hover/tap selection, and floating room name sprites.
- **Simulated data (`db/slight_automation.py`):** Selected for the academic prototype so realistic multi-floor attendance curves across three seeded events can be replayed and tested reproducibly using Python's standard library without requiring physical RFID hardware.
- **Consent management:** Planned for Release 2 (**R2-F8**, Concept) rather than built in Release 1 because the prototype processes simulated room-level occupancy counts rather than live attendee personal data.

---

## K10 [SOL] — Consistent Physical RFID Status

Use this exact wording across Log 4 (and ensure Log 1 / Log 3 match):

> Physical RFID readers are designed only. The prototype and every test use simulated readings. R2-F1 describes how readers would be integrated.

**Action for Alex (Log 3 consistency check):** Ask Alex to review Log 3 for any statements implying live physical RFID scanners were connected, tested, or streaming badge detections during Release 1, and update them to reflect that all tests used simulated occupancy readings.

---

## K11 [SOL] — System Architecture Diagram (Release 1 Working vs. Release 2 Concept)

> **Hosting verification note:** **Render** is verified in `README.md` (`https://group-ea1-engagement-system.onrender.com/login`) and `apps/api/src/index.js:29` (`// Render sits behind a proxy`). Confirm whether PostgreSQL is hosted on **Neon** before adding "(Neon)" in the final submitted diagram.

```mermaid
flowchart LR
  subgraph R1["Release 1 — Implemented (Solid Boxes)"]
    SIM["R1-SIM: Python Attendance Simulator<br/>(db/slight_automation.py)<br/>[Working]"]
    DB[("R1-DB: PostgreSQL Database<br/>[Working]")]
    API["R1-API: Express.js REST API<br/>(Hosted on Render)<br/>[Working]"]
    WEB["R1-WEB: Angular Dashboard &<br/>Custom SVG Occupancy Chart<br/>(Hosted on Render)<br/>[Working]"]
    THREE["R1-3D: Three.js 3D Venue Map,<br/>Heatmap Legend & Replay<br/>[Working]"]

    SIM -->|"SQL / CSV seed"| DB
    API <-->|"pg Pool"| DB
    WEB <-->|"HTTPS /api/*"| API
    WEB --> THREE
  end

  subgraph R2["Release 2 — Planned Architecture (Dashed Boxes)"]
    R2F8["R2-F8: Consent Store<br/>[Concept]"]
    R2F4["R2-F4: Capacity Alert Service<br/>[Concept]"]
    R2F3["R2-F3: Reader Heartbeat Monitor<br/>[Concept]"]
    R2F11["R2-F11: Event Archive<br/>[Concept]"]

    R2F3 -.->|"Reader status"| API
    R2F4 -.->|"Over-capacity alerts"| API
    R2F8 -.->|"Attendee consent"| DB
    DB -.->|"Post-event export"| R2F11
  end

  classDef working fill:#e6f4ea,stroke:#137333,stroke-width:2px,color:#0d3b1e;
  classDef concept fill:#f8f9fa,stroke:#5f6368,stroke-width:2px,stroke-dasharray:6 4,color:#3c4043;

  class SIM,DB,API,WEB,THREE working;
  class R2F8,R2F4,R2F3,R2F11 concept;
```

---

## K12 [SOL] — What Changed Since Release 1 and Why (5 Verified Sentences)

1. The occupancy chart was changed from linearly interpolated segments to a stepped (hold-last-value) polyline scoped to the official event start/end window, because audit test results revealed intermediate interpolated values disagreed with the 3D map's last-known-reading occupancy, shown in `occupancy-chart.spec.ts`.
2. Heatmap 1× playback was updated to snap to every recorded sample timestamp within the event window, because technical limitations of fixed-interval stepping (`Math.ceil(duration / 600)`) skipped 5-minute readings on the 3-day Winter Music Festival, shown in Test 22 (`map.spec.ts`).
3. A Low/Medium/High percentage-of-capacity heatmap legend, over-capacity badges, and toggleable 3D room labels were added to the venue map, because updated prototype requirements and usability review identified that colored rooms lacked an explicit scale and visible room names, shown in `map.spec.ts` (K16 / M16) and Figure 1.
4. Floor selection, persistent room inspection, keyboard chart stepping, and focus-trapped expanded map/chart dialogs were implemented, because accessibility testing showed that floor tabs, room details, and expanded overlays were not operable via keyboard or touch without continuous mouse hovering, shown in `selector.spec.ts`, `map.spec.ts`, and `occupancy-chart.spec.ts` (M25 / M26).
5. Per-room attendance loading was refactored from sequential N+1 queries to a single bulk `ANY($1)` query and layout-save transactions were updated to release pooled clients before post-commit reads, because backend reliability tests exposed repeated queries and connection-pool exhaustion under concurrent saves, shown in `floors-bulk-attendance.test.js` and `layout-editor-pool.test.js` (M17 / M20).

---

## K13 [TOOLS] — Release 2 Tools Note

- **Physical RFID readers (R2-F1):** Not chosen yet.
- **Reader heartbeat monitoring (R2-F3):** Not chosen yet.
- **Consent storage (R2-F8):** Not chosen yet.

---

## K14 [AGILE] — Dated Build Evidence (Verified Git Commits)

> **Action for Ekene:** Send the dated commit records below to **Alex** for the sprint/work-cycle log. (Do not fabricate formal sprint names if the team worked in informal cycles.)

| Date | Commit | Author | Verified Milestone / Build Change |
| --- | --- | --- | --- |
| 2026-11-27 | `3f99526`, `26ec7ba`, `991d570` | Sam Main, TabbyWaver | Core Express API routes, PostgreSQL attendance loading, and layout editor database persistence. |
| 2026-12-03 | `6e091b4`, `75acf58`, `2ebb93d` | Mona Lisa, Sam Main | Connected occupancy analytics to API, restored event layout, and set up Python simulation environment. |
| 2026-12-07 – 2026-12-08 | `1a79c1b`, `ace2150`, `d022380` | noora, Sam Main, TabbyWaver | UI improvements, session authentication routes, and layout editor styling alignment. |
| 2026-12-10 | `4eda842`, `b59f00f`, `55f115c`, `6fc0c42`, `d77bc69` | Mona Lisa, ekene ochonogor | Homepage redesign, map playback fix, expandable 3D map & occupancy chart, and historical peak API/UI. |
| 2026-12-14 | `f1c114c` → `22eeb12` + `ekene/audit-fixes` working tree | Ekene / audit-fixes | Full Vitest + Node.js test suite (85 frontend + 8 backend tests), analytics determinism/stepped charts, M15–M20/M25–M26 reliability & accessibility fixes, and K15/K16 UI polish. |

---

## K15 [SOL] — Interface Fixes Status

1. **Homepage "Lorem ipsum" placeholder text:** **Already fixed** (`apps/web/src/app/pages/home/home.html` displays `"Welcome back..."` and `"Manage your events, explore venue layouts and monitor attendance from one place."`).
2. **Unprofessional demo event naming ("AI Takeover Complaint Management Meeting"):** **Already replaced in `db/seed.sql`** with three realistic events: *Product Demo Day*, *Business Conference (1 day)*, and *Winter Music Festival*. *(Shared database was not modified.)*
3. **Homepage "Open Layout Editor" link (`home.html:34`):** **Documented** — Purpose: allows event organizers/administrators with `edit` permission to create and modify multi-floor venue layouts and room SVG shapes (`/editor`). Associated user group: Event Organizers / Venue Administrators. Associated user story: *"As an event organizer, I want to draw and update floor plans so the 3D heatmap reflects our actual venue."* *(Note: the button is currently shown to all signed-in users; permission gating on the homepage button can be added in Release 2 if viewer-only accounts should not see it.)*
4. **Login form spacing (`apps/web/src/app/pages/login/login.css`):** Verified `.login-card` has `gap: 18px` (fields do not touch) and updated `.login-card input` (`box-sizing: border-box`) and `.login-card a` (`align-self: center; white-space: nowrap`) so `"Reset password"` does not wrap.
5. **After-improvement screenshots required (Action for Ekene):** Capture genuine screenshots of the running **Login page**, **Homepage**, and **Events page**.

---

## K16 [SOL] — 3D Map Labels, Legend & Replay Status

- **Room labels:** **Implemented (`Working`)** — Added lightweight floating `THREE.Sprite` room labels centered above each room floor (`apps/web/src/app/components/map/map.ts`) with `raycast = () => {}` so they never block hover/click interactions, full resource disposal on floor change/destroy, and a `Labels: On / Off` toggle button in the map topbar.
- **Heatmap legend:** **Implemented (`Working`)** — `.map-heatmap-legend` displays explicit text `Low (0%)`, `Medium (50%)`, `High (100%)` along the green-yellow-red gradient, plus `>100% Over capacity` and `#9e9e9e` `No data / unavailable`.
- **Heatmap replay:** **Working** — Verified via Test 22 (`map.spec.ts`: forward/backward scrubbing, 1× playback visiting every 5-minute sample without skipping, and 2×/5×/10× speed controls). Ensure the Story Map, Test 22, and Intended Solution all list heatmap replay as **Working**.
