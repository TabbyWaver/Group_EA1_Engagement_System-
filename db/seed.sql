INSERT INTO users (email, password_hash, name) VALUES
  ('sam.main@northumbria.ac.uk', '$2b$10$8cTVNvxmzPDe6vlH.UHuG.a.5RhuYgveFn18ltTU0DtPaS/fKcO/K', 'Sam Secratary'),
  ('a', '$2b$10$8cTVNvxmzPDe6vlH.UHuG.a.5RhuYgveFn18ltTU0DtPaS/fKcO/K', 'Sam Secratary'),
  ('bob@example.com',   '$2b$10$8cTVNvxmzPDe6vlH.UHuG.a.5RhuYgveFn18ltTU0DtPaS/fKcO/K', 'Bob');

INSERT INTO events (name, date, rooms)
VALUES (
    'Demo Event',
    '2026-11-14',
    '{
      "second": [
        {"name": "Atrium",     "color": "#25dd78", "svgpath": "M 0 0 L 130 0 L 130 50 L 0 50 L 0 0" }
      ],
      "first": [
        {"name": "Atrium",     "color": "#dd6f25", "svgpath": "M 0 0 L 350 0 M 400 0 L 639 0 L 478 294 L 147 395 L 0 346 C 74 241 -135 119 0 0" }
      ],
      "ground": [
        {"name": "Atrium",     "color": "#7b25dd", "svgpath": "M -300 -200 L -50 -200 C 0 -140 -100 -60 -50 0 L -300 0 Z" },
        {"name": "Atrium",     "color": "#dd9325", "svgpath": "M -50 -200 L 300 -200 L 300 0 L -50 0 C -100 -60 0 -140 -50 -200 Z" },
        {"name": "Atrium",     "color": "#ddb225", "svgpath": "M -300 0 L -100 0 C -140 70 -60 130 -100 200 L -300 200 Z" },
        {"name": "Atrium",     "color": "#25dd6c", "svgpath": "M -100 0 L 100 0 C 150 60 150 140 100 200 L -100 200 C -60 130 -140 70 -100 0 Z" },
        {"name": "Atrium",     "color": "#2547dd", "svgpath": "M 100 0 L 300 0 L 300 200 L 100 200 C 150 140 150 60 100 0 Z" }
      ]
    }'::jsonb
);

INSERT INTO eventpermissions (user_id, event_id) VALUES
  (2, 1),
  (3, 1);
