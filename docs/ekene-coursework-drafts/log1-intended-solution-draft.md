# Log 1 — Intended Solution (Draft Additions for Ekene)

> **Note:** The official shared coursework logs are stored outside this Git repository. Copy the sections below into **Log 1 — Intended Solution** and verify before submission.

---

## K1 [TOOLS] — Name the real tools

Keep the original Release 1 planning sentence intact:

> The specific development tools and frameworks will be selected based on the team's requirements and experience.

Add the following paragraph directly underneath:

> **Update after Release 1:** The implemented prototype uses **Angular** (`@angular/core ^22.2.0`) with TypeScript for the web dashboard and layout editor, **Three.js** (`three ^0.186.1`) for interactive 3D venue rendering and occupancy heatmaps, a **custom Angular SVG chart component** (`OccupancyChart`) for room occupancy time-series analytics, **Express.js** (`express ^5.3.0`) on Node.js (`>=22`) for the REST API and session-backed authentication, **PostgreSQL** (`pg ^8.23.1`) for storing events, venue layouts, scheduled activities, and attendance records, and a **Python 3 standard-library simulation script** (`db/slight_automation.py`) for generating room-level attendance snapshots. The web application and API are deployed on **Render** (`https://group-ea1-engagement-system.onrender.com/login`). *(Note for Ekene: confirm whether the live PostgreSQL instance is hosted on **Neon** before adding "hosted on Neon" to the final log—Neon is not named in tracked repository files.)* Planned libraries **Apache ECharts** and **NumPy** were not used in the final prototype; each technology choice and substitution is justified in Log 2.

---

## K2 [SOL] — Use the agreed terminology

In Log 1's Intended Solution, locate the paragraph beginning:

> For the initial prototype...

Replace:

- `"anonymous badge identifier"`

with:

- `"pseudonymous badge identifier"`

Verify that the phrase `"anonymous badge"` no longer appears anywhere in Log 1's Intended Solution.
