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
        {"name": "Atrium", "svgpath": "M 98 122 L 404 114 M 502 121 L 752 165 C 906 247 736 276 849 407 C 1001 520 579 626 458 482 M 319 466 L 109 453 Z" }
      ],
      "first": [
        {"name": "Atrium", "svgpath": "M 0 0 L 350 0 M 400 0 L 639 0 L 478 294 L 147 395 L 0 346 C 74 241 -135 119 0 0" }
      ],
      "ground": [
        {"name": "Atrium", "svgpath": "M -300 -200 L -50 -200 C 0 -140 -100 -60 -50 0 L -300 0 Z" },
        {"name": "Atrium", "svgpath": "M -50 -200 L 300 -200 L 300 0 L -50 0 C -100 -60 0 -140 -50 -200 Z" },
        {"name": "Atrium", "svgpath": "M -300 0 L -100 0 C -140 70 -60 130 -100 200 L -300 200 Z" },
        {"name": "Atrium", "svgpath": "M -100 0 L 100 0 C 150 60 150 140 100 200 L -100 200 C -60 130 -140 70 -100 0 Z" },
        {"name": "Atrium", "svgpath": "M 100 0 L 300 0 L 300 200 L 100 200 C 150 140 150 60 100 0 Z" }
      ]
    }'::jsonb
),
  (
'Diddy Party',
  '2001, 09, 11',
  '{
      "second": [
        {"name": "Atrium", "svgpath": "M 0 0 L 350 0 M 400 0 L 639 0 L 478 294 L 147 395 L 0 346 C 74 241 -135 119 0 0" }
      ],
      "first": [
        {"name": "Atrium", "svgpath": "M 0 0 L 350 0 M 400 0 L 639 0 L 478 294 L 147 395 L 0 346 C 74 241 -135 119 0 0" }
      ],
      "ground": [
        {"name": "Atrium", "svgpath": "M -500 -200 C -499.3333 -200 -498.6667 -200 -498 -200 L -498 -197 C -498.26 -199.492 -502.411 -194.398 -500 -199 M -502 -199 L -502 -200 C -501.6673 -200.2813 -501.3347 -200.5627 -501.002 -200.844 C -500.6683 -200.5623 -500.3347 -200.2807 -500.001 -199.999 Z" },
        {"name": "Atrium", "svgpath": "M -500 -200 C -499.3333 -200 -498.6667 -200 -498 -200 L -498 -197 C -492.511 -196.826 -503.507 -193.304 -502.696 -193.602 M -502.219 -197.101 L -505.268 -194.893 C -505.792 -193.425 -506.603 -195.191 -506.192 -196.69 C -506.069 -198.004 -504.508 -200.16 -500.001 -199.999 Z" },
        {"name": "Atrium", "svgpath": "M -600 -300 C -600 -299.3333 -600 -298.6667 -600 -298 L -599 -300 L -599 -301 L -602 -301 C -602 -300.3333 -602 -299.6667 -602 -299 L -601 -299 Z" },
  
      ]
    }'::jsonb
  
  );

INSERT INTO eventpermissions (user_id, event_id) VALUES
  (2, 1),
  (1, 1),
  (3, 1);
