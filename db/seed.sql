INSERT INTO users (email, password_hash, name) VALUES
  ('sam.main@northumbria.ac.uk', '$2b$10$8cTVNvxmzPDe6vlH.UHuG.a.5RhuYgveFn18ltTU0DtPaS/fKcO/K', 'Sam Secratary'),
  ('bob@example.com',   '$2b$10$8cTVNvxmzPDe6vlH.UHuG.a.5RhuYgveFn18ltTU0DtPaS/fKcO/K', 'Bob');

INSERT INTO events (name, date, rooms)
VALUES (
    'Demo Event',
    '2026-11-14',
    '{
      "second": [
        {"name": "Atrium",    "type": "floor", "origin": {"x": 0,    "y": 0},    "size": {"x": 300, "y": 200}, "color": "#25dd78", "doors": [[{"offset": 100, "width": 100}], [{"offset": 75, "width": 50}], [{"offset": 50, "width": 200}], [{"offset": 75, "width": 50}]]},
        {"name": "Gallery",   "type": "floor", "origin": {"x": 0,    "y": -175}, "size": {"x": 300, "y": 150}, "color": "#7b25dd", "doors": [[], [{"offset": 50, "width": 50}], [{"offset": 100, "width": 100}], []]},
        {"name": "Café",      "type": "floor", "origin": {"x": 0,    "y": 175},  "size": {"x": 300, "y": 150}, "color": "#256fdd", "doors": [[{"offset": 50, "width": 200}], [{"offset": 50, "width": 50}], [], []]},
        {"name": "Storeroom", "type": "floor", "origin": {"x": 225,  "y": 0},    "size": {"x": 150, "y": 200}, "color": "#888888", "doors": [[], [{"offset": 75, "width": 50}], [], []]},
        {"name": "Corridor",  "type": "floor", "origin": {"x": -175, "y": 0},    "size": {"x": 50,  "y": 500}, "color": "#dd6f25", "doors": [[], [{"offset": 100, "width": 50}, {"offset": 200, "width": 50}], [{"offset": 0, "width": 50}], [{"offset": 50, "width": 50}, {"offset": 125, "width": 50}, {"offset": 125, "width": 50}]]},
        {"name": "Office 1",  "type": "floor", "origin": {"x": -300, "y": -125}, "size": {"x": 200, "y": 250}, "color": "#dd2525", "doors": [[], [], [], [{"offset": 100, "width": 50}]]},
        {"name": "Office 2",  "type": "floor", "origin": {"x": -300, "y": 125},  "size": {"x": 200, "y": 250}, "color": "#dd2525", "doors": [[], [], [], [{"offset": 100, "width": 50}]]}
      ],
      "first": [
        {"name": "Corridor",        "type": "floor", "origin": {"x": -175, "y": 0},    "size": {"x": 50,  "y": 500}, "color": "#dd6f25", "doors": [[], [{"offset": 100, "width": 50}, {"offset": 200, "width": 50}], [], [{"offset": 75, "width": 50}, {"offset": 175, "width": 50}]]},
        {"name": "Office 3",        "type": "floor", "origin": {"x": -300, "y": -125}, "size": {"x": 200, "y": 250}, "color": "#dd2525", "doors": [[], [], [], [{"offset": 100, "width": 50}]]},
        {"name": "Office 4",        "type": "floor", "origin": {"x": -300, "y": 125},  "size": {"x": 200, "y": 250}, "color": "#dd2525", "doors": [[], [], [], [{"offset": 100, "width": 50}]]},
        {"name": "Meeting Room 1",  "type": "floor", "origin": {"x": -50,  "y": -150}, "size": {"x": 200, "y": 200}, "color": "#256fdd", "doors": [[], [{"offset": 75, "width": 50}], [], [{"offset": 75, "width": 50}]]},
        {"name": "Meeting Room 2",  "type": "floor", "origin": {"x": 175,  "y": -150}, "size": {"x": 250, "y": 200}, "color": "#256fdd", "doors": [[], [{"offset": 75, "width": 50}], [{"offset": 75, "width": 50}], []]},
        {"name": "Conference Hall", "type": "floor", "origin": {"x": 75,   "y": 100},  "size": {"x": 450, "y": 300}, "color": "#25dd78", "doors": [[{"offset": 275, "width": 50}], [{"offset": 100, "width": 50}], [], []]}
      ],
      "ground": [
        {"name": "Corridor",     "type": "floor", "origin": {"x": -175, "y": 0},   "size": {"x": 50,  "y": 500}, "color": "#dd6f25", "doors": [[], [{"offset": 225, "width": 50}], [], [{"offset": 100, "width": 100}, {"offset": 225, "width": 50}]]},
        {"name": "Staff Lounge", "type": "floor", "origin": {"x": -300, "y": 0},   "size": {"x": 200, "y": 500}, "color": "#7b25dd", "doors": [[], [], [], [{"offset": 225, "width": 50}]]},
        {"name": "Roof Terrace", "type": "floor", "origin": {"x": 75,   "y": -75}, "size": {"x": 450, "y": 350}, "color": "#25dd78", "doors": [[], [{"offset": 100, "width": 100}], [], []]},
        {"name": "Plant Room",   "type": "floor", "origin": {"x": 75,   "y": 175}, "size": {"x": 450, "y": 150}, "color": "#888888", "doors": [[], [{"offset": 75, "width": 50}], [], []]}
      ]
    }'::jsonb
);

INSERT INTO eventpermissions (user_id, event_id) VALUES
  (2, 1);
