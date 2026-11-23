EA1 Connected Floor Plan Demo (revision 2)

Uses the user's hand-drawn Rooms A–E venue layout.
- Rooms A–E plus central hall and entrance/security are independent occupancy regions.
- Shared WALLS are separate shapes, preserving a visually connected venue and door gaps.
- Green #5DFF00, red #FF0000, neutral hover (not green).
- Three independently editable demo floors, same sample building layout.

Install:
1. Stay on your feature branch.
2. Extract this ZIP at the ROOT of your repository, preserving folders, allowing replacement.
3. From the repository root: npm install
4. Then: npm start -w apps/web
5. Open http://localhost:4200/demo-occupancy
6. Use the floor selector on the map; use the matching floor selector under the map to adjust values.

This page is frontend-only. It doesn't save real events, touch PostgreSQL, or change Render.
The map component can also handle per-room occupancy from the API later.
Do not run schema/seed/reset on the shared database.
