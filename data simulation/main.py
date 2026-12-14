"""
Simulate every attendee and staff member of the events in seed.sql as an individual
RFID badge, then produce
 
  1. head-count per room every few minutes  -> the existing `attendance` table
  2. individual badge detections (badge, receiver, timestamp, card category,
     entry/exit/presence) with movement between rooms, duplicate readings and
     missed detections -> CSV files
 
How the crowd is simulated
--------------------------
All venue data comes from seed.sql. A few name keywords (entrance, foyer, landing, cloakroom,
headliner, keynote, lunch...) are used to recognise entrances, stairs and popular acts.
 
  * Layout   - rooms are drawn as SVG paths in seed.sql. Two rooms on the same floor
               are connected when their outlines share a stretch of wall; floors are
               joined by stairs between each floor's entrance/landing-type room.
               Walking times come from the distance between rooms in the drawing.
  * Schedule - the activities decide where people want to be. Each activity gets a
               popularity from its name (headliners, keynotes, lunch... pull more
               than roundtables), and people arrive shortly before the sessions
               they want, so busy periods follow the programme.
  * People   - each badge plans its own day in real time order (event-driven, in
               seconds, not minute-by-minute): register, pick sessions by
               popularity and distance, drop in on open spaces, wander, and leave
               - often after the act they came for.
  * Capacity - a room-occupancy ledger is checked before anyone is sent
               anywhere, so full rooms turn people away to somewhere else.
  * Staff    - posted in rooms from before the first activity until after the last,
               walking short patrols to neighbouring rooms.
  * Variation- each run randomly shifts crowd size, arrival mix, session
               popularity, how keen people are, and when the readings are taken.
 
Receivers
---------
  * one reader per room; its receiver_id equals the room's id in seed.sql
  * per event, one entry gate and one exit gate (ids follow the last room id)
    placed in the entrance room
 
Detection types
---------------
  entry     badge scanned at the entry gate (arrives on site)
  exit      badge scanned at the exit gate (leaves site)
  presence  badge read by a room reader (walked in, or periodic ping)
 
Card categories: General, VIP, Staff.
 
Outputs (in --out-dir)
----------------------
  detections.csv           the noisy badge feed (files only - the database has no table for it)
  receivers.csv            receiver_id -> room mapping
  badges.csv               badge_id -> event and category
  ground_truth_stays.csv   where every badge REALLY was (for checking the maths)
  attendance.csv           head-count per room every --interval minutes, worked out from the
                           same badges, in the format of the existing attendance table
  attendance.sql           (only with --format sql/both) the same rows as INSERT statements
 
Database
--------
Unless you pass --no-db, the attendance rows are written straight into the EXISTING
attendance table (room_id, population, time) using connection.py / db.ini. For each
event it first deletes that event's existing attendance rows around the event, so
re-running replaces instead of duplicating. All in one transaction, and it asks
"Continue? [y/N]" first. No other table is touched and none are created.
 
Usage
-----
    python main.py                       # all events; asks before writing to the database
    python main.py --events 1 2          # just the small events
    python main.py --scale 0.2           # 20% of the crowd (fast)
    python main.py --miss-rate 0.05 --dup-rate 0.15
    python main.py --seed 7              # repeat an earlier run exactly
    python main.py --variation 0.6       # wilder day-to-day differences (0 = off)
    python main.py --format both
    python main.py --yes                 # no confirmation prompt
    python main.py --no-db               # files only, skip the database
    python main.py --interval 2 --noise 0.03   # attendance every 2 min with sensor noise
 
Python 3.9+. Writing to the database needs psycopg2 (pip install psycopg2-binary)
and the db.ini used by connection.py; --no-db needs nothing but the standard library.
Reads db/seed.sql (default ../db/seed.sql, or pass a path).
"""
 
import argparse
import csv
import heapq
import math
import os
import random
import re
import sys
import time
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from itertools import combinations
from math import ceil
 
HERE = os.path.dirname(os.path.abspath(__file__))
 
GENERAL, VIP, STAFF = "General", "VIP", "Staff"
ENTRY, EXIT_T, PRESENCE = "entry", "exit", "presence"
EXIT = -1
 
UNITS_PER_SEC = 8.0      # floor-plan units walked per second
STAIRS_SEC = 55.0        # time to change floor
WALL_MIN = 100.0         # shared wall length (plan units) for two rooms to count as connected
TURNOUT = 0.30           # share of the venue's public capacity that attends in a day
LOOKAHEAD = 40 * 60      # people commit to a session at most this long before it starts
LATE_OK = 10 * 60        # ... and will still join this long after it starts
DEFAULT_VIP_SHARE = 0.08
SEATED = 0.90            # people are planned into rooms up to this share of capacity;
                         # the rest is headroom for others walking through
 
 
# --------------------------------------------------------------------------
# 1. Reading seed.sql
# --------------------------------------------------------------------------
def strip_comments(sql):
    """Remove -- comments without touching text inside quotes."""
    out, i, n, quoted = [], 0, len(sql), False
    while i < n:
        c = sql[i]
        if quoted:
            out.append(c)
            if c == "'":
                if sql[i + 1:i + 2] == "'":
                    out.append("'")
                    i += 1
                else:
                    quoted = False
        elif c == "'":
            quoted = True
            out.append(c)
        elif c == "-" and sql[i + 1:i + 2] == "-":
            while i < n and sql[i] != "\n":
                i += 1
            continue
        else:
            out.append(c)
        i += 1
    return "".join(out)
 
 
NUMBER = re.compile(r"-?\d+(?:\.\d+)?")
 
 
def parse_values(sql, i):
    """Parse '(..), (..);' starting just after VALUES. Returns (rows, index after ';')."""
    rows, row, n = [], None, len(sql)
    while i < n:
        c = sql[i]
        if c == "'":
            buf, i = [], i + 1
            while True:
                if sql[i] == "'":
                    if sql[i + 1:i + 2] == "'":
                        buf.append("'")
                        i += 2
                        continue
                    break
                buf.append(sql[i])
                i += 1
            if row is not None:
                row.append("".join(buf))
            i += 1
        elif c == "(":
            row, i = [], i + 1
        elif c == ")":
            rows.append(row)
            row, i = None, i + 1
        elif c == ";" and row is None:
            return rows, i + 1
        else:
            m = NUMBER.match(sql, i)
            if m and row is not None:
                row.append(float(m.group()) if "." in m.group() else int(m.group()))
                i = m.end()
            else:
                i += 1
    return rows, i
 
 
def parse_time(s):
    s = s.strip()
    if re.search(r"[+-]\d\d$", s):
        s += ":00"
    dt = datetime.fromisoformat(s)
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
 
 
def parse_seed(path):
    """events, rooms and activities from seed.sql (ids follow insert order, as in the database)."""
    with open(path, encoding="utf-8") as f:
        sql = strip_comments(f.read())
    tables = defaultdict(list)
    for m in re.finditer(r"INSERT\s+INTO\s+(\w+)\s*\(([^)]*)\)\s*VALUES", sql, re.I):
        cols = [c.strip().lower() for c in m.group(2).split(",")]
        rows, _ = parse_values(sql, m.end())
        tables[m.group(1).lower()] += [dict(zip(cols, r)) for r in rows]
    for t in ("events", "floors", "rooms", "activities"):
        if not tables[t]:
            sys.exit(f"No INSERT INTO {t} found in {path}")
    events = [dict(id=i, name=r["name"], start=parse_time(r["start_time"]),
                   end=parse_time(r["end_time"])) for i, r in enumerate(tables["events"], 1)]
    floor_event = {i: int(r["event_id"]) for i, r in enumerate(tables["floors"], 1)}
    rooms = {i: dict(id=i, floor=int(r["floor_id"]), event=floor_event[int(r["floor_id"])],
                     name=r["name"], cap=int(r["max_occupancy"]), shape=r["shape"])
             for i, r in enumerate(tables["rooms"], 1)}
    acts = [dict(room=int(r["room_id"]), name=r["name"], start=parse_time(r["start_time"]),
                 end=parse_time(r["end_time"])) for r in tables["activities"]]
    return events, rooms, acts
 
 
# --------------------------------------------------------------------------
# 2. Floor-plan geometry: which rooms touch, how far apart they are
# --------------------------------------------------------------------------
def flatten(path):
    """SVG path (M, L, C, Z) -> list of polylines."""
    toks = re.findall(r"[MLCZ]|-?\d+(?:\.\d+)?", path)
    subs, cur, i, pen = [], [], 0, (0.0, 0.0)
    while i < len(toks):
        t = toks[i]
        if t == "M":
            if len(cur) > 1:
                subs.append(cur)
            pen = (float(toks[i + 1]), float(toks[i + 2]))
            cur, i = [pen], i + 3
        elif t == "L":
            pen = (float(toks[i + 1]), float(toks[i + 2]))
            cur.append(pen)
            i += 3
        elif t == "C":
            x1, y1, x2, y2, x3, y3 = (float(v) for v in toks[i + 1:i + 7])
            x0, y0 = pen
            for k in range(1, 9):
                u = k / 8
                a, b, c, d = (1 - u) ** 3, 3 * u * (1 - u) ** 2, 3 * u * u * (1 - u), u ** 3
                cur.append((a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3))
            pen, i = (x3, y3), i + 7
        elif t == "Z":
            if cur and cur[0] != cur[-1]:
                cur.append(cur[0])
            i += 1
        else:
            i += 1
    if len(cur) > 1:
        subs.append(cur)
    return subs
 
 
def sample_points(subs, step=4.0):
    pts = []
    for s in subs:
        for (x0, y0), (x1, y1) in zip(s, s[1:]):
            n = max(1, int(math.hypot(x1 - x0, y1 - y0) // step))
            pts += [(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n) for k in range(n + 1)]
    return pts
 
 
def point_segment(p, a, b):
    (px, py), (ax, ay), (bx, by) = p, a, b
    dx, dy = bx - ax, by - ay
    L2 = dx * dx + dy * dy
    t = 0 if L2 == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L2))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))
 
 
def points_near(pts, subs, tol=3.0):
    segs = [(a, b) for s in subs for a, b in zip(s, s[1:])]
    return sum(1 for p in pts if any(point_segment(p, a, b) <= tol for a, b in segs))
 
 
HUB_WORDS = ["entrance", "lobby", "foyer", "atrium", "landing", "corridor", "plaza", "reception"]
GATE_WORDS = ["entrance", "lobby", "foyer", "plaza", "reception", "atrium"]
 
 
def popularity(name, kind):
    """How strongly an activity pulls people, judged from its name."""
    n = name.lower()
    rules = [(r"headliner", 5.0), (r"keynote|closing set|opening", 3.0), (r"panel", 1.6),
             (r"lunch|reception", 2.6), (r"coffee|\btea\b|breakfast|drinks|networking", 1.8),
             (r"roundtable|office hours|mentoring|forum|showcase", 0.45),
             (r"quiet|yoga|storytelling|acoustic|poster", 0.55)]
    for pattern, w in rules:
        if re.search(pattern, n):
            return w
    return 1.0 if kind == "session" else 0.8
 
 
def build_venue(ev, rooms, acts):
    """Everything the crowd model needs to know about one event, taken from seed.sql."""
    ids = sorted(r for r in rooms if rooms[r]["event"] == ev["id"])
    ev_acts = [a for a in acts if a["room"] in ids]
    private = {a["room"] for a in ev_acts if "(private)" in a["name"].lower()}
    public = [r for r in ids if r not in private]
 
    subs = {r: flatten(rooms[r]["shape"]) for r in ids}
    samp = {r: sample_points(subs[r]) for r in ids}
    box, cent = {}, {}
    for r in ids:
        xs, ys = [p[0] for p in samp[r]], [p[1] for p in samp[r]]
        box[r] = (min(xs), min(ys), max(xs), max(ys))
        cent[r] = ((box[r][0] + box[r][2]) / 2, (box[r][1] + box[r][3]) / 2)
 
    seg = {}                     # (a, b) -> seconds to walk between neighbouring rooms
    for a, b in combinations(ids, 2):
        if rooms[a]["floor"] != rooms[b]["floor"]:
            continue
        shared = min(points_near(samp[a], subs[b]), points_near(samp[b], subs[a])) * 4.0
        if shared >= WALL_MIN:
            seg[(a, b)] = seg[(b, a)] = math.dist(cent[a], cent[b]) / UNITS_PER_SEC + 3.0
 
    rad = {r: math.sqrt(max(1.0, (box[r][2] - box[r][0]) * (box[r][3] - box[r][1]))) / 2 for r in ids}
    floors = sorted({rooms[r]["floor"] for r in ids})
 
    def named_hub(f, words):
        pool = [r for r in public if rooms[r]["floor"] == f]
        for w in words:
            for r in pool:
                if w in rooms[r]["name"].lower():
                    return r
        return None
 
    def overlap(p, q):
        return max(0, min(p[2], q[2]) - max(p[0], q[0])) * max(0, min(p[3], q[3]) - max(p[1], q[1]))
 
    hubs, prev = {}, None
    for f in floors:
        pool = [r for r in public if rooms[r]["floor"] == f]
        h = named_hub(f, HUB_WORDS)
        if h is None and prev is not None:          # stairs stack above the previous hub
            h = max(pool, key=lambda r: overlap(box[r], box[prev]))
        if h is None:
            h = max(pool, key=lambda r: rooms[r]["cap"])
        hubs[f] = prev = h
    for f1, f2 in zip(floors, floors[1:]):
        seg[(hubs[f1], hubs[f2])] = seg[(hubs[f2], hubs[f1])] = STAIRS_SEC
 
    entrance = named_hub(floors[0], GATE_WORDS) or hubs[floors[0]]
 
    # Walking from room a to b: the wall is crossed this fraction of the way along
    frac = {(a, b): (0.5 if rooms[a]["floor"] != rooms[b]["floor"] else rad[a] / (rad[a] + rad[b]))
            for (a, b) in seg}
    # Time still spent inside a room after "leaving" it, before reaching the next room
    pad = {r: 1.25 * max([frac[(r, b)] * seg[(r, b)] for (a, b) in seg if a == r] or [0]) + 5
           for r in ids}
 
    # All-pairs shortest paths (private rooms are only ever visited as a last stop)
    adj = defaultdict(list)
    for (a, b), s in seg.items():
        adj[a].append((b, s + (600.0 if a in private or b in private else 0.0)))
    nxt = {r: {} for r in ids}
    for dst in ids:
        d, heap = {dst: 0.0}, [(0.0, dst)]
        while heap:
            du, u = heapq.heappop(heap)
            if du > d[u]:
                continue
            for v, w in adj[u]:
                if du + w < d.get(v, 1e18):
                    d[v] = du + w
                    nxt[v][dst] = u
                    heapq.heappush(heap, (d[v], v))
        if len(d) != len(ids):
            lost = sorted(rooms[r]["name"] for r in ids if r not in d)
            sys.exit(f"{ev['name']}: rooms {lost} are not connected to the rest of the "
                     f"floor plan. Check their shapes in seed.sql.")
 
    def path(a, b):
        p = [a]
        while p[-1] != b:
            p.append(nxt[p[-1]][b])
        return p
 
    def shortest_avoiding(a, b, banned):
        d, prev, heap = {a: 0.0}, {}, [(0.0, a)]
        while heap:
            du, u = heapq.heappop(heap)
            if u == b:
                break
            if du > d[u]:
                continue
            for v, w in adj[u]:
                if v not in banned and du + w < d.get(v, 1e18):
                    d[v], prev[v] = du + w, u
                    heapq.heappush(heap, (d[v], v))
        if b not in prev and a != b:
            return None
        p = [b]
        while p[-1] != a:
            p.append(prev[p[-1]])
        return p[::-1]
 
    route_cache = {}
 
    def routes(a, b):
        """The shortest route first, then detours that avoid each room on it in turn."""
        if (a, b) not in route_cache:
            best = path(a, b)
            found = [best]
            for x in best[1:-1]:
                alt = shortest_avoiding(a, b, {x})
                if alt and alt not in found:
                    found.append(alt)
            route_cache[(a, b)] = found
        return route_cache[(a, b)]
 
    tt = {a: {b: sum(seg[(x, y)] for x, y in zip(path(a, b), path(a, b)[1:])) for b in ids}
          for a in ids}
 
    # Schedule
    t0 = (min([ev["start"]] + [a["start"] for a in ev_acts]).replace(second=0, microsecond=0)
          - timedelta(minutes=45))
    sec = lambda dt: (dt - t0).total_seconds()
    A = []
    for a in ev_acts:
        n, dur = a["name"].lower(), (a["end"] - a["start"]).total_seconds() / 60
        if "(private)" in n:
            kind = "private"
        elif n.startswith("registration"):
            kind = "registration"
        elif dur >= 300 or re.search(r"lunch|coffee|\btea\b|breakfast|drinks|networking|\bopen\b", n):
            kind = "open"           # all-day spaces and refreshments: people drop in and out
        else:
            kind = "session"
        A.append(dict(room=a["room"], name=a["name"], s=sec(a["start"]), e=sec(a["end"]),
                      kind=kind, w=popularity(n, kind),
                      date=a["start"].astimezone(timezone.utc).date()))
    days = []
    for date in sorted({a["date"] for a in A}):
        day = [a for a in A if a["date"] == date]
        live = [a for a in day if a["kind"] != "private"]
        reg = next((a for a in day if a["kind"] == "registration"), None)
        days.append(dict(date=date, acts=day, open=min(a["s"] for a in live),
                         close=max(a["e"] for a in live), reg=reg))
 
    return dict(
        ids=ids, cap={r: rooms[r]["cap"] for r in ids}, private=private, public=public,
        entrance=entrance, seg=seg, nxt=nxt, tt=tt, path=path, routes=routes, frac=frac, pad=pad, days=days, t0=t0,
        nbrs={r: [b for (a, b) in seg if a == r and rooms[a]["floor"] == rooms[b]["floor"]]
              for r in ids},
        cloak=next((r for r in public if "cloak" in rooms[r]["name"].lower()), None),
        public_cap=sum(rooms[r]["cap"] for r in public),
        t_end=max([sec(ev["end"])] + [a["e"] for a in A]) + 2 * 3600)
 
 
# --------------------------------------------------------------------------
# 3. The crowd: every badge plans its own day, in time order
# --------------------------------------------------------------------------
class Person:
    __slots__ = ("badge", "cat", "day", "arrive", "leave", "eng", "bias", "speed", "room",
                 "trail", "reg", "cloak_wanted", "cloak_used", "seen", "anchor", "tries")
 
    def __init__(self, badge, cat):
        self.badge, self.cat = badge, cat
        self.room = None
        self.trail = []                  # [(seconds since t0, room_id)], -1 = left the site
        self.speed, self.eng, self.bias = 1.0, 0.7, 1.0
        self.reg = self.cloak_used = self.cloak_wanted = False
        self.seen, self.anchor, self.tries = set(), None, 0
 
 
def simulate_event(V, ev, rng, scale, vip_share, new_badge, v):
    """Simulate one event. Returns every badge's trail of (time, room) arrivals."""
    ids, cap, entrance = V["ids"], V["cap"], V["entrance"]
    seg, private, public = V["seg"], V["private"], V["public"]
    u = lambda sigma: math.exp(rng.gauss(0, sigma))     # lognormal multiplier around 1
    t0 = V["t0"]
    minute = lambda dt: int((dt - t0).total_seconds() // 60)
    horizon = V["t_end"]
    nmin = int(horizon // 60) + 30
 
    # Room-occupancy ledger: head-count per room per minute, including future bookings
    occ = {r: [0] * nmin for r in ids}
 
    def fits(room, a, b, share=SEATED):
        lo, hi = max(0, int(a // 60)), min(nmin - 1, int((b - 1e-6) // 60))
        return max(occ[room][lo:hi + 1], default=0) < cap[room] * share
 
    def book(room, a, b):
        arr = occ[room]
        for i in range(max(0, int(a // 60)), min(nmin - 1, int((b - 1e-6) // 60)) + 1):
            arr[i] += 1
 
    pad, frac = V["pad"], V["frac"]
 
    def stay_fits(room, a, b):
        return fits(room, a, b + pad[room])
 
    def stay_book(room, a, b):
        book(room, a, b + pad[room])
 
    # Run-to-run randomness
    for day in V["days"]:
        for a in day["acts"]:
            a["w_run"] = a["w"] * (u(0.9 * v) if v else 1.0)
    before = rng.randint(8, 30) if v else 15
    after = rng.randint(15, 75) if v else 30
    phase_frac = rng.random() if v else 0.0
 
    def walk(p, src, dst, t, force=False):
        """Walk src -> dst, leaving src's centre at time t. Each room entered is recorded at the
        moment the wall is crossed, and the rooms passed through are booked. Takes a route whose
        rooms have space if there is one, else waits a little. Returns the time the wall of dst is
        crossed, or None if the way is blocked (unless force=True, which squeezes through)."""
        if src == dst:
            return t
 
        def times(route):
            c, x = t, [None]
            for j in range(len(route) - 1):
                d = seg[(route[j], route[j + 1])] * p.speed * rng.uniform(0.9, 1.15)
                x.append(c + frac[(route[j], route[j + 1])] * d)
                c += d
            return x
 
        options = []
        for route in V["routes"](src, dst):
            x = times(route)
            options.append((route, x))
            if all(fits(route[k], x[k], x[k + 1] + 30, 1.0) for k in range(1, len(route) - 1)):
                options = [(route, x)]
                break
        route, x = options[0] if len(options) == 1 else options[0]
        shift, plan = 0.0, []
        for k in range(1, len(route) - 1):
            a, b = x[k] + shift, x[k + 1] + shift + 30
            for _ in range(10):
                if fits(route[k], a, b, 1.0):
                    break
                d = rng.uniform(10, 25)
                shift, a, b = shift + d, a + d, b + d
            else:
                if not force:
                    return None
            plan.append((route[k], a, b))
        for room, a, b in plan:
            book(room, a, b)
        for k in range(1, len(route)):
            p.trail.append((x[k] + (shift if k else 0.0), route[k]))
        return x[-1] + shift
 
    heap, counter = [], [0]
 
    def push(p, t):
        counter[0] += 1
        heapq.heappush(heap, (t, counter[0], p))
 
    # ---------------- staff: pre-booked posts with short patrols --------------
    staff_pool = {}
 
    def staff_shift(room, i, start, end):
        p = staff_pool.setdefault((room, i), Person(new_badge(), STAFF))
        t = start - V["tt"][entrance][room] - rng.uniform(20, 120)
        p.trail.append((t, entrance))
        t += rng.uniform(8, 20)
        p.room = entrance
        t = walk(p, entrance, room, t, force=True)
        while True:
            dwell = min(max(rng.expovariate(1 / (35 * 60)), 600), 5400)
            if t + dwell + 900 >= end:
                stay_book(room, t, end)
                t = end
                break
            stay_book(room, t, t + dwell)
            t += dwell
            options = [x for x in V["nbrs"][room] if x not in private]
            if options and rng.random() < 0.7:
                nb = rng.choice(options)
                stay = rng.uniform(180, 480)
                go = V["tt"][room][nb]
                if stay_fits(nb, t + go * 0.5, t + go + stay + 60):
                    t = walk(p, room, nb, t, force=True)
                    stay_book(nb, t, t + stay)
                    t += stay
                    t = walk(p, nb, room, t, force=True)
        t = walk(p, room, entrance, t, force=True)
        p.trail.append((t + rng.uniform(20, 55), EXIT))
        p.room = None
 
    for day in V["days"]:
        by_room = defaultdict(list)
        for a in day["acts"]:
            by_room[a["room"]].append(a)
        posts = {}
        for room, lst in by_room.items():
            if room in private:
                posts[room] = (day["open"] - 20 * 60, day["close"] + 10 * 60,
                               max(1, round(cap[room] * 0.15)))
            else:
                posts[room] = (min(a["s"] for a in lst) - 20 * 60, max(a["e"] for a in lst) + 10 * 60,
                               max(1, round(cap[room] / 70)))
        s, e, n = posts.get(entrance, (0, 0, 0))
        posts[entrance] = (day["open"] - 30 * 60, day["close"] + 15 * 60, max(n, 2))
        if V["cloak"]:
            posts[V["cloak"]] = (day["open"] - 10 * 60, day["close"] + 10 * 60, 1)
        for room, (start, end, n) in posts.items():
            for i in range(max(1, round(n * scale))):
                staff_shift(room, i, start, end)
 
    # ---------------- attendees ----------------------------------------------
    def go_exit(p, now):
        t = now
        tt = V["tt"][p.room][entrance]
        if p.tries < 8 and not fits(entrance, now + tt * 0.5 * p.speed, now + tt * p.speed + 100, 1.0):
            p.tries += 1                     # entrance is full: wait a moment, then try again
            wait = rng.uniform(20, 60)
            book(p.room, now, now + wait)
            return push(p, now + wait)
        if V["cloak"] and p.cloak_used and rng.random() < 0.9:
            c = V["cloak"]
            t_in = walk(p, p.room, c, t)
            if t_in is not None:
                stay_book(c, t_in, t_in + 90)
                p.room, t = c, t_in + rng.uniform(40, 150)
        x = walk(p, p.room, entrance, t)
        if x is None:                        # entrance blocked: wait a moment and try again
            wait = rng.uniform(60, 150)
            book(p.room, now, now + wait)
            return push(p, now + wait)
        t_out = x + rng.uniform(20, 55)
        stay_book(entrance, x, t_out)
        p.trail.append((t_out, EXIT))
        p.room = None
 
    def commit(p, room, now, kind, s, e, dwell, early):
        t_in = walk(p, p.room, room, now) if room != p.room else now
        if t_in is None:                    # the way is blocked: wait where we are, then rethink
            wait = rng.uniform(90, 240)
            book(p.room, now, now + wait)
            return push(p, now + wait)
        if kind == "session":
            t_out = e if not early else t_in + early * max(0.0, e - t_in)
        else:
            t_out = min(e, max(t_in, s) + dwell)
        t_out = max(t_out, t_in + 90)
        while t_out > t_in + 90 and not stay_fits(room, t_in, t_out):
            t_out -= 60                      # someone filled the room meanwhile: leave sooner
        stay_book(room, t_in, t_out)
        p.room = room
        push(p, t_out)
 
    def wander(p, now):
        remaining = p.leave - now
        if remaining < 150:
            return go_exit(p, now)
        dwell = min(max(rng.lognormvariate(math.log(11 * 60), 0.5), 180), 2100, remaining)
        day = V["days"][p.day]
        weight = defaultdict(float)
        for a in day["acts"]:
            if a["kind"] == "open" and a["s"] <= now + 600 < a["e"]:
                weight[a["room"]] += a["w_run"]
        opts = []
        for r in public:
            base = weight[r] + (0.6 if r == p.room else 0.12)
            tt = V["tt"][p.room][r]
            opts.append((r, base / (1 + tt / 150)))
        for _ in range(4):
            total = sum(w for _, w in opts)
            if total <= 0:
                break
            x, pick = rng.uniform(0, total), opts[-1][0]
            for r, w in opts:
                x -= w
                if x <= 0:
                    pick = r
                    break
            tt = V["tt"][p.room][pick]
            if stay_fits(pick, now + tt * 0.5 * p.speed, now + tt * p.speed + dwell + 120):
                return commit(p, pick, now, "open", now, horizon, dwell, 0)
            opts = [(r, w) for r, w in opts if r != pick]
        go_exit(p, now)
 
    def decide(p, now):
        if now >= p.leave:
            return go_exit(p, now)
        day = V["days"][p.day]
        reg = day["reg"]
        if reg and not p.reg and now < reg["e"] + 600:
            p.reg = True
            dwell = rng.uniform(100, 360) * (0.45 if p.cat == VIP else 1.0)
            tt = V["tt"][p.room][reg["room"]]
            if stay_fits(reg["room"], now + tt * 0.5 * p.speed, now + tt * p.speed + dwell + 120):
                return commit(p, reg["room"], now, "open", now, horizon, dwell, 0)
        if V["cloak"] and p.cloak_wanted and not p.cloak_used:
            p.cloak_used = True
            tt = V["tt"][p.room][V["cloak"]]
            if stay_fits(V["cloak"], now + tt * 0.5 * p.speed, now + tt * p.speed + 300):
                return commit(p, V["cloak"], now, "open", now, horizon, rng.uniform(60, 180), 0)
 
        cands = []
        for a in day["acts"]:
            if a["kind"] in ("private", "registration") or a["e"] - now < 480:
                continue
            if a["s"] - now > LOOKAHEAD + 600:
                continue
            tt = V["tt"][p.room][a["room"]]
            est_in = now + tt * 0.5 * p.speed
            arrive = now + tt * p.speed
            if a["kind"] == "session":
                if a["s"] - arrive > LOOKAHEAD or arrive > a["s"] + LATE_OK:
                    continue
                dwell, t_out_est = 0.0, a["e"]
            else:
                if a["s"] - arrive > 10 * 60:
                    continue
                dwell = min(max(rng.lognormvariate(math.log(25 * 60), 0.5), 480), 4500)
                t_out_est = min(a["e"], max(arrive, a["s"]) + dwell)
            if t_out_est > p.leave + 1200 and a["kind"] == "open":
                t_out_est = max(arrive + 300, p.leave)
                dwell = t_out_est - max(arrive, a["s"])
            if not stay_fits(a["room"], est_in, t_out_est + (120 if a["kind"] == "open" else 0)):
                continue
            w = a["w_run"] * p.bias / (1 + tt / 150)
            if p.cat == VIP and a["w"] >= 3:
                w *= 1.3
            if (a["room"], a["name"]) in p.seen:
                w *= 0.35
            cands.append((w, a, dwell))
        if cands and rng.random() < p.eng:
            x = rng.uniform(0, sum(w for w, _, _ in cands))
            pick = cands[-1]
            for item in cands:
                x -= item[0]
                if x <= 0:
                    pick = item
                    break
            _, a, dwell = pick
            p.seen.add((a["room"], a["name"]))
            early = rng.uniform(0.45, 0.85) if (a["kind"] == "session" and rng.random() < 0.1
                                                 and a["e"] - a["s"] > 20 * 60) else 0
            return commit(p, a["room"], now, a["kind"], a["s"], a["e"], dwell, early)
        wander(p, now)
 
    attendees = []
    for d, day in enumerate(V["days"]):
        hours = (day["close"] - day["open"]) / 3600
        n_day = max(1, round(TURNOUT * V["public_cap"] * math.sqrt(max(1.0, hours / 6))
                             * scale * (u(0.8 * v) if v else 1.0)))
        share = vip_share
        mix = [0.22 * (u(1.2 * v) if v else 1), 0.53 * (u(1.2 * v) if v else 1),
               0.25 * (u(1.2 * v) if v else 1)]
        norm = sum(mix)
        mix = [m / norm for m in mix]
        anchors = [a for a in day["acts"] if a["kind"] == "session" and a["e"] - a["s"] <= 5 * 3600]
        anchor_w = [a["w_run"] for a in anchors]
        keen = rng.uniform(-0.25, 0.25) * min(1.0, v)
        stay_p = min(0.9, max(0.35, 0.65 * (u(0.4 * v) if v else 1.0)))   # share who stay for a favourite act
        lo, hi = day["open"] - 12 * 60, day["close"] - 45 * 60
        for _ in range(n_day):
            p = Person(new_badge(), VIP if rng.random() < share else GENERAL)
            p.day, p.eng = d, min(0.97, max(0.3, rng.uniform(0.5, 0.95) + keen))
            p.bias = u(0.25) * (1.15 if p.cat == VIP else 1.0)
            p.speed = u(0.18)
            p.cloak_wanted = rng.random() < 0.3
            r = rng.random()
            if r < mix[0]:                                  # doors-open rush
                t = day["open"] - 5 * 60 + rng.expovariate(1 / (35 * 60))
            elif r < mix[0] + mix[1] and anchors:           # shortly before a session they want
                p.anchor = rng.choices(anchors, weights=anchor_w)[0]
                t = p.anchor["s"] - rng.gammavariate(2.5, 14 * 60)
            else:                                           # drift in during the day
                t = rng.uniform(day["open"] - 5 * 60, day["close"] - 60 * 60)
            p.arrive = min(max(t, lo), hi)
            later = [a for a in anchors if a["e"] >= p.arrive + 40 * 60]
            if later and rng.random() < stay_p:
                # a "stayer": heads home after the act they most want to see before leaving
                last = rng.choices(later, weights=[a["w_run"] ** 1.6 for a in later])[0]
                p.leave = last["e"] + rng.uniform(3, 20) * 60
            else:
                # a "drifter": goes home whenever they have had enough
                span = day["close"] + 5 * 60 - p.arrive
                p.leave = p.arrive + max(40 * 60, span * rng.betavariate(2.2, 1.6))
            p.leave = min(p.leave, day["close"] + 15 * 60)
            push(p, p.arrive)
            attendees.append(p)
 
    while heap:
        now, _, p = heapq.heappop(heap)
        if p.room is None and not p.trail:                  # arriving at the gate
            t = now
            for _ in range(60):
                if fits(entrance, t, t + 40, 1.0):
                    break
                t += rng.uniform(8, 25)
            p.trail.append((t, entrance))
            p.room = entrance
            t_out = t + rng.uniform(8, 25)
            stay_book(entrance, t, t_out)
            push(p, t_out)
        elif p.room is not None:
            decide(p, now)
 
    badges = {p.badge: {"cat": p.cat, "events": p.trail} for p in attendees}
    badges.update({p.badge: {"cat": STAFF, "events": p.trail} for p in staff_pool.values()})
    return dict(t0=t0, T=nmin, entrance=entrance, ev_rooms={r: None for r in ids}, badges=badges,
                sample_from=minute(ev["start"] - timedelta(minutes=before)),
                sample_to=minute(ev["end"] + timedelta(minutes=after)),
                phase_frac=phase_frac)
 
 
# --------------------------------------------------------------------------
# 4. From true movement to noisy detections
# --------------------------------------------------------------------------
def stays_from(events, horizon):
    """[(room, t_in, t_out)] from a badge's arrival list (-1 = left the site)."""
    stays, cur = [], None
    for t, room in events:
        if cur:
            stays.append((cur[0], cur[1], t))
        cur = None if room == -1 else (room, t)
    if cur:
        stays.append((cur[0], cur[1], horizon))
    return stays
 
 
def detections_for(events, horizon, recv, gate_in, gate_out, args, rng, stats):
    """Turn one badge's true movement into [(seconds, receiver_id, type)]."""
    out = []
 
    def emit(t, receiver, dtype, gate=False):
        stats["expected"] += 1
        if rng.random() < (args.gate_miss_rate if gate else args.miss_rate):
            stats["missed"] += 1
            return
        out.append((t, receiver, dtype))
        if rng.random() < args.dup_rate:
            for _ in range(rng.randint(1, args.max_dups)):
                stats["duplicates"] += 1
                out.append((t + rng.uniform(0.5, 4.0), receiver, dtype))
 
    on_site = False
    for t, room in events:
        if room == -1:
            emit(t + rng.uniform(0, 2), gate_out, EXIT_T, gate=True)
            on_site = False
        elif not on_site:
            emit(t, gate_in, ENTRY, gate=True)
            on_site = True
        else:
            emit(t + rng.uniform(0, 4), recv[room], PRESENCE)    # door reading
 
    # Periodic presence pings while the badge stays in a room.
    period = args.ping_interval * 60
    if period > 0:
        phase = rng.uniform(0, period)
        for room, t_in, t_out in stays_from(events, horizon):
            k = ceil((t_in - phase) / period)
            tick = phase + k * period
            while tick < t_out:
                emit(min(max(tick + rng.uniform(-8, 8), t_in), max(t_in, t_out - 1)), recv[room], PRESENCE)
                tick += period
    return out
 
 
# --------------------------------------------------------------------------
# 5. Output
# --------------------------------------------------------------------------
def stamp(epoch):
    return time.strftime("%Y-%m-%d %H:%M:%S+00", time.gmtime(epoch))
 
 
def write_csv(path, header, rows):
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)
 
 
def sql_str(s):
    return "'" + str(s).replace("'", "''") + "'"
 
 
def write_attendance_sql(path, rows, batch=1000):
    """INSERTs for the existing attendance table, same shape as db/attendance.sql."""
    with open(path, "w", encoding="utf-8") as f:
        f.write("-- Generated by main.py\n")
        for i in range(0, len(rows), batch):
            f.write("INSERT INTO attendance (room_id, population, time) VALUES\n")
            f.write(",\n".join(f"  ({r}, {pop}, '{t}')" for r, pop, t in rows[i:i + batch]) + ";\n\n")
 
 
def attendance_rows(sim, stays, interval, noise, rng):
    """Head-count per room every `interval` minutes, like db/attendance.sql.
 
    `stays` are (room, t_in, t_out) in seconds since sim["t0"]. A badge counts
    in a room at sample time t when t_in <= t < t_out. Staff are counted too.
    Returns [(room_id, population, 'YYYY-MM-DD HH:MM:SS+00')] sorted by time, room.
    """
    t0e = int(sim["t0"].timestamp())
    # Grid start. With variation on, readings never land on the old :00/:05 marks.
    phase = (1 + int(sim["phase_frac"] * (interval - 1))) if (interval > 1 and sim["phase_frac"]) else 0
    sf = sim["sample_from"] + phase
    if sim["phase_frac"] and interval > 1 and (sim["t0"].minute + sf) % interval == 0:
        sf += 1                              # clock minute would be a multiple of the interval
    n = len(range(sf, sim["sample_to"] + 1, interval))
    diff = {r: [0] * (n + 1) for r in sim["ev_rooms"]}
    for room, t_in, t_out in stays:
        lo = max(0, ceil((t_in / 60 - sf) / interval))
        hi = min(n, ceil((t_out / 60 - sf) / interval))
        if lo < hi:
            diff[room][lo] += 1
            diff[room][hi] -= 1
    rows = []
    for room in sorted(diff):
        level = 0
        for k in range(n):
            level += diff[room][k]
            value = level
            if noise and value:
                value = max(0, round(value * (1 + rng.gauss(0, noise))))
            rows.append((room, value, stamp(t0e + 60 * (sf + k * interval))))
    rows.sort(key=lambda r: (r[2], r[0]))
    return rows
 
 
# --------------------------------------------------------------------------
# 6. Add the attendance rows to the existing database table
# --------------------------------------------------------------------------
def connect_db():
    """Open the connection with connection.py (which reads db.ini)."""
    try:
        from connection import connect
    except ImportError as e:
        sys.exit(f"Could not import connection.py ({e}). Is psycopg2 installed? "
                 "pip install psycopg2-binary   (or run with --no-db)")
    here = os.getcwd()
    os.chdir(HERE)              # config.py looks for db.ini in the current folder
    try:
        conn = connect()
    finally:
        os.chdir(here)
    if conn is None:            # connection.py prints the error and returns None
        sys.exit("Could not connect to the database (see the error above). "
                 "Check db.ini, or run with --no-db to only write files.")
    conn.set_client_encoding("UTF8")
    return conn
 
 
def load_attendance_into_db(args, per_event):
    """Insert attendance rows into the existing `attendance` table.
 
    per_event: {event_id: {"name", "rooms": [ids], "rows": [(room, pop, time)]}}
    For each event, existing attendance rows for ITS rooms inside the time range
    being written are replaced, so re-running never creates duplicates.
    """
    conn = connect_db()
    info = conn.get_dsn_parameters()
    target = f"{info.get('user')}@{info.get('host') or 'local socket'}/{info.get('dbname')}"
    total = sum(len(v["rows"]) for v in per_event.values())
 
    print(f"\nAbout to write {total:,} rows to the attendance table in {target}.\n"
          f"For {', '.join(v['name'] for v in per_event.values())} this REPLACES existing "
          f"attendance rows for those events' rooms (from 3 hours before each event starts "
          f"to 3 hours after it ends). No other table is touched.", file=sys.stderr)
    if not args.yes and input("Continue? [y/N] ").strip().lower() not in ("y", "yes"):
        conn.close()
        sys.exit("Cancelled - nothing was written to the database.")
 
    import psycopg2
    from psycopg2.extras import execute_values
    try:
        with conn, conn.cursor() as cur:        # one transaction: all or nothing
            all_rooms = sorted({r for v in per_event.values() for r in v["rooms"]})
            cur.execute("SELECT id FROM rooms WHERE id = ANY(%s)", (all_rooms,))
            missing = set(all_rooms) - {row[0] for row in cur.fetchall()}
            if missing:
                raise RuntimeError(f"The database does not match seed.sql (missing room ids "
                                   f"{sorted(missing)}). Was it seeded from the same seed.sql?")
            replaced = 0
            for v in per_event.values():
                times = [t for _, _, t in v["rows"]]
                lo, hi = min(min(times), v["from"]), max(max(times), v["to"])
                cur.execute("DELETE FROM attendance WHERE room_id = ANY(%s) "
                            "AND time BETWEEN %s AND %s", (v["rooms"], lo, hi))
                replaced += cur.rowcount
                execute_values(cur, "INSERT INTO attendance (room_id, population, time) VALUES %s",
                               v["rows"], page_size=5000)
                cur.execute("SELECT count(*) FROM attendance WHERE room_id = ANY(%s) "
                            "AND time BETWEEN %s AND %s", (v["rooms"], lo, hi))
                stored = cur.fetchone()[0]
                if stored != len(v["rows"]):
                    raise RuntimeError(f"{v['name']}: wrote {len(v['rows']):,} rows but the table "
                                       f"holds {stored:,} for that range. Rolled back.")
    except (psycopg2.Error, RuntimeError) as e:
        conn.close()
        sys.exit(f"Load failed, nothing was changed: {str(e).strip()}")
    conn.close()
    print(f"Added {total:,} rows to attendance in {target} (replaced {replaced:,} earlier rows).",
          file=sys.stderr)
 
 
def main():
    ap = argparse.ArgumentParser(description="Simulate badge detections and attendance.")
    ap.add_argument("seed_file", nargs="?", default=os.path.join(HERE, "..", "db", "seed.sql"),
                    metavar="seed.sql", help="path to seed.sql (default ../db/seed.sql)")
    ap.add_argument("-o", "--out-dir", default=os.path.join(HERE, "output"))
    ap.add_argument("--format", choices=["csv", "sql", "both"], default="csv",
                    help="CSV files are always written; 'sql' or 'both' also write "
                         "attendance.sql (INSERTs for the attendance table)")
    ap.add_argument("--variation", type=float, default=0.4,
                    help="how much the crowd differs from run to run, 0-1: crowd size, arrival "
                         "mix, session popularity, how keen people are, and when readings are "
                         "taken (default 0.4; 0 = no run-to-run changes, readings on a 5-minute grid)")
    ap.add_argument("--interval", type=int, default=5,
                    help="minutes between attendance readings (default 5)")
    ap.add_argument("--noise", type=float, default=0.0,
                    help="attendance sensor noise as a fraction, e.g. 0.03 for about +/-3%% (default 0)")
    ap.add_argument("--events", nargs="*", type=int, help="only these event IDs")
    ap.add_argument("--seed", type=int,
                    help="random seed; default is a new random one each run, so every run gives "
                         "different data (the seed used is printed so you can repeat a run)")
    ap.add_argument("--scale", type=float, default=1.0,
                    help="scale crowd and staff sizes, e.g. 0.2 for a quick run (default 1)")
    ap.add_argument("--ping-interval", type=float, default=5.0,
                    help="minutes between presence pings while in a room; 0 = door readings only")
    ap.add_argument("--miss-rate", type=float, default=0.03,
                    help="chance a room reading is never recorded (default 0.03)")
    ap.add_argument("--gate-miss-rate", type=float, default=0.005,
                    help="chance an entry/exit gate reading is missed (default 0.005)")
    ap.add_argument("--dup-rate", type=float, default=0.08,
                    help="chance a recorded reading is repeated (default 0.08)")
    ap.add_argument("--max-dups", type=int, default=2, help="max extra copies of a duplicate")
    ap.add_argument("--vip-share", type=float, help="fraction of attendees with VIP cards")
    ap.add_argument("--no-db", action="store_true",
                    help="only write files; do not touch the database")
    ap.add_argument("--yes", action="store_true",
                    help="skip the confirmation prompt before writing to the database")
    args = ap.parse_args()
 
    if args.seed is None:
        args.seed = random.SystemRandom().randrange(1, 100_000)
    print(f"Random seed: {args.seed}  (run with --seed {args.seed} to get exactly this data again)",
          file=sys.stderr)
 
    events, rooms, acts = parse_seed(args.seed_file)
    os.makedirs(args.out_dir, exist_ok=True)
 
    # Work out every venue first: the layout decides the entrance, and so the gate receivers.
    venues = {ev["id"]: build_venue(ev, rooms, acts) for ev in events}
 
    # Receivers: one per room (same id), then an entry and exit gate per event.
    # Gate ids are assigned up front so they don't change when --events filters.
    receivers = [(r, f"R{r:03d}", r, f"{rooms[r]['name']} reader", "room") for r in sorted(rooms)]
    gates, next_id = {}, max(rooms) + 1
    for ev in events:
        entrance = venues[ev["id"]]["entrance"]
        gates[ev["id"]] = (next_id, next_id + 1)
        receivers.append((next_id, f"R{next_id:03d}", entrance,
                          f"{rooms[entrance]['name']} entry gate", "entry_gate"))
        receivers.append((next_id + 1, f"R{next_id + 1:03d}", entrance,
                          f"{rooms[entrance]['name']} exit gate", "exit_gate"))
        next_id += 2
 
    all_det, all_badges, all_stays, per_event = [], [], [], {}
    for ev in events:
        if args.events and ev["id"] not in args.events:
            continue
        V = venues[ev["id"]]
 
        rng = random.Random(args.seed * 1000 + ev["id"])   # stable whatever --events says
        counter = [0]
 
        def new_badge(e=ev["id"]):
            counter[0] += 1
            return f"B{e}-{counter[0]:05d}"
 
        vip_share = (args.vip_share if args.vip_share is not None
                     else (0.05 if V["public_cap"] > 5000 else DEFAULT_VIP_SHARE))
        sim = simulate_event(V, ev, rng, args.scale, vip_share, new_badge, args.variation)
        t0e = int(sim["t0"].timestamp())
        horizon = sim["T"] * 60
        recv = {r: r for r in sim["ev_rooms"]}
        gate_in, gate_out = gates[ev["id"]]
 
        stats, cats, deltas, ev_stays = Counter(), Counter(), [], []
        n_before = len(all_det)
        for badge, info in sorted(sim["badges"].items()):
            events_ = sorted(info["events"])
            cats[info["cat"]] += 1
            all_badges.append((badge, ev["id"], info["cat"]))
            for t, receiver, dtype in detections_for(events_, horizon, recv, gate_in, gate_out,
                                                     args, rng, stats):
                all_det.append((t0e + int(round(t)), badge, receiver, info["cat"], dtype))
            for room, t_in, t_out in stays_from(events_, horizon):
                ev_stays.append((room, t_in, t_out))
                all_stays.append((badge, room, stamp(t0e + t_in),
                                  stamp(t0e + t_out) if t_out != horizon else ""))
            on = False
            for t, room in events_:
                if room == -1:
                    deltas.append((t, -1)); on = False
                elif not on:
                    deltas.append((t, 1)); on = True
 
        att = attendance_rows(sim, ev_stays, args.interval, args.noise, rng)
        per_event[ev["id"]] = {"name": ev["name"], "rooms": sorted(sim["ev_rooms"]), "rows": att,
                               "from": stamp(int((ev["start"] - timedelta(hours=3)).timestamp())),
                               "to": stamp(int((ev["end"] + timedelta(hours=3)).timestamp()))}
        level = peak = 0
        for _, d in sorted(deltas):
            level += d
            peak = max(peak, level)
        n = len(all_det) - n_before
        print(f"\n{ev['name']}  (event {ev['id']}, entrance: {rooms[sim['entrance']]['name']})",
              file=sys.stderr)
        print(f"  badges      {sum(cats.values()):>8,}   "
              + "  ".join(f"{c}: {cats[c]:,}" for c in (GENERAL, VIP, STAFF)), file=sys.stderr)
        print(f"  peak on site{peak:>8,}", file=sys.stderr)
        print(f"  attendance  {len(att):>8,}   rows ({len(sim['ev_rooms'])} rooms, every "
              f"{args.interval} min)", file=sys.stderr)
        print(f"  detections  {n:>8,}   ({stats['expected']:,} true readings, "
              f"{stats['missed']:,} missed = {stats['missed'] / max(1, stats['expected']):.1%}, "
              f"{stats['duplicates']:,} duplicate rows = {stats['duplicates'] / max(1, n):.1%})",
              file=sys.stderr)
 
    all_det.sort(key=lambda r: (r[0], r[1]))
    p = lambda name: os.path.join(args.out_dir, name)
    write_csv(p("receivers.csv"), ["receiver_id", "code", "room_id", "name", "kind"], receivers)
    write_csv(p("badges.csv"), ["badge_id", "event_id", "card_category"], all_badges)
    write_csv(p("ground_truth_stays.csv"), ["badge_id", "room_id", "entered_at", "left_at"],
              all_stays)
    write_csv(p("detections.csv"),
              ["badge_id", "receiver_id", "timestamp", "card_category", "detection_type"],
              ((b, r, stamp(t), c, d) for t, b, r, c, d in all_det))
    all_att = sorted((row for v in per_event.values() for row in v["rows"]),
                     key=lambda r: (r[2], r[0]))
    write_csv(p("attendance.csv"), ["room_id", "population", "time"], all_att)
    if args.format in ("sql", "both"):
        write_attendance_sql(p("attendance.sql"), all_att)
 
    print(f"\nWrote {len(all_det):,} detections, {len(all_att):,} attendance rows to {args.out_dir}",
          file=sys.stderr)
 
    if not args.no_db:
        load_attendance_into_db(args, per_event)
 
 
if __name__ == "__main__":
    main()
