INSERT INTO users (email, password_hash, name) VALUES
  ('sam.main@northumbria.ac.uk', '$2b$12$ww.enVlONiFPNRGMqgLGfeXAgDa1JMHlXuUnRdTwCJK7D4U4vQdHW', 'Sam Secratary'),
  ('a', '$2b$12$ww.enVlONiFPNRGMqgLGfeXAgDa1JMHlXuUnRdTwCJK7D4U4vQdHW', 'Sam Secratary'),
  ('bob@example.com',   '$2b$12$ww.enVlONiFPNRGMqgLGfeXAgDa1JMHlXuUnRdTwCJK7D4U4vQdHW', 'Bob');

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
        {"name": "Atrium", "svgpath": "M 600 0 C 700 0 800 0 800 0 L 800 300 C 800 50.8 358.9 560.2 600 100 M 400 100 L 400 0 C 433.27 -28.13 466.53 -56.27 499.8 0 C 600 0 600 0 600 100 Z" },
        {"name": "Atrium", "svgpath": "M 0 0 C 100 0 200 0 200 0 L 200 300 C 800 400 -300 700 -200 700 M -200 300 L -500 600 C -500 700 -600 500 -600 400 C -600 200 -450.8 -16 0 100 Z" },
        {"name": "Atrium", "svgpath": "M 0 0 C 0 100 0 200 0 200 L 100 0 L 100 -100 L -200 -100 C -200 0 -200 100 -200 100 L -100 100 Z" }
  
      ]
    }'::jsonb
  
  ),
  (    'AI Takeover Complaint Management Meeting',
    '2026-11-14',
'{
      "second": [
        {"name": "Conference Hall", "svgpath": "M 91.4 -43 C 80.8 -7.2 76 28 100 60 L 25 60 M -25 60 L -100 60 L -175 60 M -225 60 L -300 60 L -300 -200 L 100 -200 C 124 -168 119.2 -132.8 108.6 -97" },
        {"name": "Boardroom", "svgpath": "M 175 60 L 100 60 C 76 28 80.8 -7.2 91.4 -43 M 108.6 -97 C 119.2 -132.8 124 -168 100 -200 L 300 -200 L 300 60 L 225 60" },
        {"name": "Meeting Room 1", "svgpath": "M -175 60 L -100 60 L -100 110 M -100 150 L -100 200 L -300 200 L -300 60 L -225 60" },
        {"name": "Breakout Space", "svgpath": "M 25 60 L 100 60 L 100 110 M 100 150 L 100 200 L -100 200 L -100 150 M -100 110 L -100 60 L -25 60" },
        {"name": "Meeting Room 2", "svgpath": "M 225 60 L 300 60 L 300 200 L 100 200 L 100 150 M 100 110 L 100 60 L 175 60" }
      ],
      "first": [
        {"name": "Workshop A", "svgpath": "M 0 -100 L 0 -40 L -120 -40 M -170 -40 L -300 -40 L -300 -200 L 0 -200 L 0 -140" },
        {"name": "Workshop B", "svgpath": "M 120 -40 L 0 -40 L 0 -100 M 0 -140 L 0 -200 L 300 -200 L 300 -40 L 170 -40" },
        {"name": "Landing", "svgpath": "M -120 -40 L 120 -40 M 170 -40 L 300 -40 L 300 40 L 235 40 M 185 40 L 45 40 M -5 40 L -165 40 M -215 40 L -300 40 L -300 -40 L -170 -40" },
        {"name": "Lounge", "svgpath": "M -165 40 L -80 40 C -96 60 -92.8 81.6 -85.8 103.5 M -74.2 136.5 C -67.2 158.4 -64 180 -80 200 L -300 200 L -300 40 L -215 40" },
        {"name": "Gallery", "svgpath": "M 45 40 L 120 40 L 120 100 M 120 140 L 120 200 L -80 200 C -64 180 -67.2 158.4 -74.2 136.5 M -85.8 103.5 C -92.8 81.6 -96 60 -80 40 L -5 40" },
        {"name": "Green Room", "svgpath": "M 235 40 L 300 40 L 300 200 L 120 200 L 120 140 M 120 100 L 120 40 L 185 40" }
      ],
      "ground": [
        {"name": "Reception", "svgpath": "M -57.2 -79 C -66 -51.2 -70 -24 -50 0 L -180 0 M -230 0 L -300 0 L -300 -200 L -50 -200 C -30 -176 -34 -148.8 -42.8 -121" },
        {"name": "Main Hall", "svgpath": "M 180 0 L 100 0 L 50 0 M 0 0 L -50 0 C -70 -24 -66 -51.2 -57.2 -79 M -42.8 -121 C -34 -148.8 -30 -176 -50 -200 L 300 -200 L 300 0 L 230 0" },
        {"name": "Cloakroom", "svgpath": "M -180 0 L -100 0 C -116 28 -112.8 54.4 -105.8 80.5 M -94.2 119.5 C -87.2 145.6 -84 172 -100 200 L -300 200 L -300 0 L -230 0" },
        {"name": "Foyer", "svgpath": "M 50 0 L 100 0 C 120 24 132 51.2 136 79 M 136 121 C 132 148.8 120 176 100 200 L 25 200 M -25 200 L -100 200 C -84 172 -87.2 145.6 -94.2 119.5 M -105.8 80.5 C -112.8 54.4 -116 28 -100 0 L 0 0" },
        {"name": "Café", "svgpath": "M 230 0 L 300 0 L 300 200 L 100 200 C 120 176 132 148.8 136 121 M 136 79 C 132 51.2 120 24 100 0 L 180 0" }
      ]
    }'::jsonb

);

INSERT INTO eventpermissions (user_id, event_id, permissions) VALUES
  (2, 1, 'view'),
  (1, 2, 'edit'),
  (1, 1, 'edit'),
  (3, 3, 'edit'),
  (3, 1, 'view');
