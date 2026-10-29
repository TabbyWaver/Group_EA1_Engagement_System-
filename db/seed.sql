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
        {"name": "Atrium",     "origin": {"x": 0,    "y": 0},    "size": {"x": 300, "y": 200}, "color": "#25dd78", "doors": [[{"offset": 100, "width": 100}], [{"offset": 75, "width": 50}], [{"offset": 50, "width": 200}], [{"offset": 75, "width": 50}]]},
        {"name": "Gallery",    "origin": {"x": 0,    "y": -175}, "size": {"x": 300, "y": 150}, "color": "#7b25dd", "doors": [[], [{"offset": 50, "width": 50}], [{"offset": 100, "width": 100}], []]},
        {"name": "Café",       "origin": {"x": 0,    "y": 175},  "size": {"x": 300, "y": 150}, "color": "#256fdd", "doors": [[{"offset": 50, "width": 200}], [{"offset": 50, "width": 50}], [], []]},
        {"name": "Storeroom",  "origin": {"x": 225,  "y": 0},    "size": {"x": 150, "y": 200}, "color": "#888888", "doors": [[], [{"offset": 75, "width": 50}], [], []]},
        {"name": "Corridor",   "origin": {"x": -175, "y": 0},    "size": {"x": 50,  "y": 500}, "color": "#dd6f25", "doors": [[], [{"offset": 100, "width": 50}, {"offset": 200, "width": 50}], [{"offset": 0, "width": 50}], [{"offset": 50, "width": 50}, {"offset": 125, "width": 50}, {"offset": 125, "width": 50}]]},
        {"name": "Office 1",   "origin": {"x": -300, "y": -125}, "size": {"x": 200, "y": 250}, "color": "#dd2525", "doors": [[], [], [], [{"offset": 100, "width": 50}]]},
        {"name": "Office 2",   "origin": {"x": -300, "y": 125},  "size": {"x": 200, "y": 250}, "color": "#dd2525", "doors": [[], [], [], [{"offset": 100, "width": 50}]]}
      ],
      "first": [
        {"name": "Corridor",         "origin": {"x": -175, "y": 0},    "size": {"x": 50,  "y": 500}, "color": "#dd6f25", "doors": [[], [{"offset": 100, "width": 50}, {"offset": 200, "width": 50}], [], [{"offset": 75, "width": 50}, {"offset": 175, "width": 50}]]},
        {"name": "Office 3",         "origin": {"x": -300, "y": -125}, "size": {"x": 200, "y": 250}, "color": "#dd2525", "doors": [[], [], [], [{"offset": 100, "width": 50}]]},
        {"name": "Office 4",         "origin": {"x": -300, "y": 125},  "size": {"x": 200, "y": 250}, "color": "#dd2525", "doors": [[], [], [], [{"offset": 100, "width": 50}]]},
        {"name": "Meeting Room 1",   "origin": {"x": -50,  "y": -150}, "size": {"x": 200, "y": 200}, "color": "#256fdd", "doors": [[], [{"offset": 75, "width": 50}], [], [{"offset": 75, "width": 50}]]},
        {"name": "Meeting Room 2",   "origin": {"x": 175,  "y": -150}, "size": {"x": 250, "y": 200}, "color": "#256fdd", "doors": [[], [{"offset": 75, "width": 50}], [{"offset": 75, "width": 50}], []]},
        {"name": "Conference Hall",  "origin": {"x": 75,   "y": 100},  "size": {"x": 450, "y": 300}, "color": "#25dd78", "doors": [[{"offset": 275, "width": 50}], [{"offset": 100, "width": 50}], [], []]}
      ],
      "ground": [
        {"name": "Corridor",      "origin": {"x": -175, "y": 0},   "size": {"x": 50,  "y": 500}, "color": "#dd6f25", "doors": [[], [{"offset": 225, "width": 50}], [], [{"offset": 100, "width": 100}, {"offset": 225, "width": 50}]]},
        {"name": "Staff Lounge",  "origin": {"x": -300, "y": 0},   "size": {"x": 200, "y": 500}, "color": "#7b25dd", "doors": [[], [], [], [{"offset": 225, "width": 50}]]},
        {"name": "Roof Terrace",  "origin": {"x": 75,   "y": -75}, "size": {"x": 450, "y": 350}, "color": "#25dd78", "doors": [[], [{"offset": 100, "width": 100}], [], []]},
        {"name": "Plant Room",    "origin": {"x": 75,   "y": 175}, "size": {"x": 450, "y": 150}, "color": "#888888", "doors": [[], [{"offset": 75, "width": 50}], [], []]}
      ]
    }'::jsonb
),
(
    'Pac man',
    'Done the date 12th',
    '{
      "second": [
        {"name": "Hall",          "origin": {"x": 0,    "y": 0},    "size": {"x": 100, "y": 500}, "color": "#dd6f25", "doors": [[], [{"offset": 50, "width": 50}, {"offset": 200, "width": 50}, {"offset": 375, "width": 50}], [], [{"offset": 100, "width": 50}, {"offset": 275, "width": 50}, {"offset": 400, "width": 50}]]},
        {"name": "Stairwell",     "origin": {"x": -100, "y": -175}, "size": {"x": 100, "y": 150}, "color": "#555555", "doors": [[], [], [], [{"offset": 50, "width": 50}]]},
        {"name": "Server Room",   "origin": {"x": -225, "y": -175}, "size": {"x": 150, "y": 150}, "color": "#888888", "doors": [[], [], [{"offset": 50, "width": 50}], []]},
        {"name": "Office 1",      "origin": {"x": -175, "y": -25},  "size": {"x": 250, "y": 150}, "color": "#dd2525", "doors": [[{"offset": 50, "width": 50}], [], [], [{"offset": 50, "width": 50}]]},
        {"name": "Office 2",      "origin": {"x": -175, "y": 150},  "size": {"x": 250, "y": 200}, "color": "#dd2525", "doors": [[], [], [], [{"offset": 75, "width": 50}]]},
        {"name": "Boardroom",     "origin": {"x": 175,  "y": -125}, "size": {"x": 250, "y": 250}, "color": "#256fdd", "doors": [[], [{"offset": 100, "width": 50}], [], []]},
        {"name": "Kitchen",       "origin": {"x": 175,  "y": 50},   "size": {"x": 250, "y": 100}, "color": "#dddd25", "doors": [[], [{"offset": 25, "width": 50}], [{"offset": 75, "width": 100}], []]},
        {"name": "Roof Terrace",  "origin": {"x": 175,  "y": 175},  "size": {"x": 250, "y": 150}, "color": "#25dd78", "doors": [[{"offset": 75, "width": 100}], [{"offset": 50, "width": 50}], [], []]}
      ],
      "first": [
        {"name": "Hall",          "origin": {"x": 0,    "y": 0},    "size": {"x": 100, "y": 500}, "color": "#dd6f25", "doors": [[], [{"offset": 50, "width": 50}, {"offset": 250, "width": 100}], [], [{"offset": 75, "width": 100}, {"offset": 325, "width": 100}]]},
        {"name": "Stairwell",     "origin": {"x": -100, "y": -175}, "size": {"x": 100, "y": 150}, "color": "#555555", "doors": [[], [], [], [{"offset": 50, "width": 50}]]},
        {"name": "Archive",       "origin": {"x": -225, "y": -175}, "size": {"x": 150, "y": 150}, "color": "#888888", "doors": [[], [], [{"offset": 50, "width": 50}], []]},
        {"name": "Reading Room",  "origin": {"x": -175, "y": 75},   "size": {"x": 250, "y": 350}, "color": "#7b25dd", "doors": [[{"offset": 50, "width": 50}], [], [], [{"offset": 100, "width": 100}]]},
        {"name": "Gallery A",     "origin": {"x": 175,  "y": -125}, "size": {"x": 250, "y": 250}, "color": "#25dd78", "doors": [[], [{"offset": 75, "width": 100}], [{"offset": 75, "width": 100}], []]},
        {"name": "Gallery B",     "origin": {"x": 175,  "y": 125},  "size": {"x": 250, "y": 250}, "color": "#25dd78", "doors": [[{"offset": 75, "width": 100}], [{"offset": 75, "width": 100}], [], []]}
      ],
      "ground": [
        {"name": "Hall",            "origin": {"x": 0,    "y": 0},    "size": {"x": 100, "y": 500}, "color": "#dd6f25", "doors": [[], [{"offset": 50, "width": 50}, {"offset": 200, "width": 50}, {"offset": 350, "width": 100}], [], [{"offset": 75, "width": 50}, {"offset": 300, "width": 100}]]},
        {"name": "Stairwell",       "origin": {"x": -100, "y": -175}, "size": {"x": 100, "y": 150}, "color": "#555555", "doors": [[], [], [], [{"offset": 50, "width": 50}]]},
        {"name": "Toilets",         "origin": {"x": -225, "y": -175}, "size": {"x": 150, "y": 150}, "color": "#888888", "doors": [[], [], [{"offset": 50, "width": 50}], []]},
        {"name": "Cloakroom",       "origin": {"x": -175, "y": -25},  "size": {"x": 250, "y": 150}, "color": "#7b25dd", "doors": [[{"offset": 50, "width": 50}], [], [{"offset": 100, "width": 50}], [{"offset": 50, "width": 50}]]},
        {"name": "Entrance Lobby",  "origin": {"x": -175, "y": 150},  "size": {"x": 250, "y": 200}, "color": "#25dd78", "doors": [[{"offset": 100, "width": 50}], [], [{"offset": 75, "width": 100}], [{"offset": 50, "width": 100}]]},
        {"name": "Shop",            "origin": {"x": 175,  "y": -150}, "size": {"x": 250, "y": 200}, "color": "#dd2525", "doors": [[], [{"offset": 75, "width": 50}], [{"offset": 175, "width": 50}], []]},
        {"name": "Café",            "origin": {"x": 175,  "y": 100},  "size": {"x": 250, "y": 300}, "color": "#256fdd", "doors": [[{"offset": 175, "width": 50}], [{"offset": 100, "width": 100}], [], []]}
      ]
    }'::jsonb
);

INSERT INTO eventpermissions (user_id, event_id) VALUES
  (2, 1),
  (2, 2),
  (3, 2);
