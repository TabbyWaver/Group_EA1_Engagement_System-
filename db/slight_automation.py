#!/usr/bin/env python3
"""
Simulate realistic room-by-room attendance for the events in seed.sql.

How it works
------------
Each attendee is an agent walking a graph of rooms (doors and stairs are the
edges), one hop per simulated minute. Agents:

  * arrive in waves around doors-open, queue at the entrance (limited by an
    entry rate), then pass through registration / bag search / the cloakroom;
  * choose what to attend from the activities table. A session's pull is
    (how big a draw it is) x (how much room is left), so popular rooms fill
    first and full rooms turn people away to the next best option;
  * mingle in social spaces (café, foyer, food village) between sessions;
  * leave in waves near the end, collecting coats and queueing at the exit.

Because people only move between neighbouring rooms and never exceed a room's
max_occupancy, the room counts always add up to the number of people on site.

The script reads events, floors, rooms and activities straight from seed.sql,
so the schedule lives in one place. The only thing it can't get from the SQL
is how rooms connect and how each venue behaves: that's the VENUES dict below,
keyed by event name and room name.

Usage
-----
    python simulate_attendance.py seed.sql -o attendance.sql
    python simulate_attendance.py seed.sql --format csv -o attendance.csv
    python simulate_attendance.py seed.sql --interval 2 --noise 0.03 --seed 42

Room IDs are taken from row order in seed.sql, so load seed.sql into fresh
tables (serial IDs starting at 1) before loading the generated attendance.
Standard library only; Python 3.9+.
"""

import argparse
import random
import re
import sys
from collections import Counter, defaultdict, deque
from datetime import datetime, timedelta, timezone

# --------------------------------------------------------------------------
# Venue behaviour. Times in *_peaks are minutes relative to doors-open
# (arrivals) or close (departures): (offset, share of people, spread in min).
# Whatever share is left over arrives / leaves at a random time.
# --------------------------------------------------------------------------
VENUES = {
    "Product Demo Day": dict(
        attendees=[220],
        entrance="Entrance Hall",
        arrival_stops=[("Registration", 1.0, (2, 6), False)],
        edges=[
            ("Entrance Hall", "Atrium"), ("Entrance Hall", "Registration"),
            ("Atrium", "Demo Zone A"), ("Atrium", "Demo Zone B"),
            ("Registration", "Demo Zone A"), ("Demo Zone A", "Demo Zone B"),
            ("Atrium", "Corridor"),  # stairs
            ("Corridor", "Auditorium"), ("Corridor", "Speaker Lounge"),
            ("Corridor", "Meeting Room A"), ("Corridor", "Meeting Room B"),
        ],
        social={"Atrium": 3, "Entrance Hall": 1, "Corridor": 0.4},
        staff={"Registration": (4, "08:10", "10:15"), "Atrium": 4, "Demo Zone A": 3,
               "Demo Zone B": 3, "Speaker Lounge": 5},
        arrive_peaks=[(35, 0.75, 20)],
        leave_peaks=[(-30, 0.2, 10), (-3, 0.55, 6)],
        engagement=(0.6, 0.95),
        entry_rate=25, exit_rate=30,
    ),
    "Business Conference (1 day)": dict(
        attendees=[480],
        entrance="Foyer",
        arrival_stops=[("Foyer", 1.0, (2, 5), False),          # registration desk
                       ("Cloakroom", 0.55, (1, 3), True)],     # True = collect on exit
        edges=[
            ("Foyer", "Main Hall"), ("Foyer", "Cloakroom"), ("Foyer", "Café"),
            ("Exhibition Hall", "Main Hall"), ("Exhibition Hall", "Cloakroom"),
            ("Main Hall", "Café"),
            ("Foyer", "Breakout Space"),       # stairs, ground -> first
            ("Breakout Space", "Landing"),     # stairs, first -> second
            ("Seminar Room 1", "Boardroom"), ("Seminar Room 1", "Meeting Room 1"),
            ("Seminar Room 1", "Breakout Space"), ("Boardroom", "Meeting Room 2"),
            ("Breakout Space", "Meeting Room 1"), ("Breakout Space", "Meeting Room 2"),
            ("Landing", "Workshop A"), ("Landing", "Workshop B"),
            ("Landing", "Lounge"), ("Landing", "Poster Gallery"),
            ("Landing", "Green Room"), ("Workshop A", "Workshop B"),
            ("Lounge", "Poster Gallery"), ("Poster Gallery", "Green Room"),
        ],
        social={"Foyer": 2, "Café": 2, "Exhibition Hall": 2,
                "Breakout Space": 1, "Lounge": 1, "Landing": 0.3},
        staff={"Foyer": 6, "Cloakroom": 2, "Café": 6, "Exhibition Hall": 12,
               "Main Hall": 4, "Green Room": 6},
        arrive_peaks=[(50, 0.7, 25), (170, 0.1, 30)],
        leave_peaks=[(-90, 0.35, 12), (-12, 0.4, 15)],
        engagement=(0.6, 0.95),
        entry_rate=40, exit_rate=45,
    ),
    "Winter Music Festival": dict(
        attendees=[3500, 5200, 4300],  # Friday, Saturday, Sunday
        entrance="Entrance Plaza",
        arrival_stops=[("Entrance Plaza", 1.0, (2, 8), False)],  # bag search
        edges=[
            ("Entrance Plaza", "Food & Bar Village"), ("Entrance Plaza", "Chill-out Zone"),
            ("Food & Bar Village", "Main Stage Arena"), ("Food & Bar Village", "Dance Tent"),
            ("Food & Bar Village", "Chill-out Zone"), ("Main Stage Arena", "Second Stage"),
            ("Main Stage Arena", "Dance Tent"), ("Second Stage", "Dance Tent"),
            ("Dance Tent", "Chill-out Zone"),
        ],
        social={"Food & Bar Village": 3, "Chill-out Zone": 1, "Entrance Plaza": 0.2},
        staff={"Entrance Plaza": 40, "Food & Bar Village": 60, "Main Stage Arena": 25,
               "Second Stage": 10, "Dance Tent": 10, "Chill-out Zone": 5},
        arrive_peaks=[(90, 0.3, 60), (330, 0.45, 90)],
        leave_peaks=[(-2, 0.65, 4)],
        engagement=(0.45, 0.9),
        mingle_minutes=(15, 45), ambient_minutes=(20, 60),
        entry_rate=150, exit_rate=300,
    ),
}

DEFAULTS = dict(
    attendees=[200], arrival_stops=[], social={}, staff={},
    arrive_peaks=[(30, 0.7, 20)], leave_peaks=[(0, 0.6, 10)],
    engagement=(0.6, 0.95), mingle_minutes=(10, 30), ambient_minutes=(15, 45),
    entry_rate=60, exit_rate=60,
)

# Staff values are either a head count for the whole day, or
# (count, "HH:MM", "HH:MM") in UTC for a shift.

# How strongly an activity pulls people, matched on its name (first match wins).
DRAW_RULES = [
    (r"\(private\)", 0.0),            # staff-only rooms
    (r"^registration", 0.0),          # handled as an arrival stop instead
    (r"headliner", 6.0),
    (r"keynote|closing set", 3.0),
    (r"lunch", 3.0),
    (r"coffee|tea|breakfast|drinks", 2.0),
    (r"roundtable|office hours|mentoring|forum", 0.35),
    (r"quiet", 0.4),
]
AMBIENT_MINUTES = 150   # activities this long are open spaces people drop in and out of
LEAVE_EARLY_P = 0.1     # chance someone walks out of a session partway through
STAY_WINDOW = 45        # minutes: the next act in your room is soon enough to wait for
STAY_P = 0.3            # base chance of waiting (scaled by the next act's draw)
EXIT = -1


# --------------------------------------------------------------------------
# Reading seed.sql
# --------------------------------------------------------------------------
S, N = r"'((?:[^']|'')*)'", r"(-?\d+)"


def _rows(sql, table, fields):
    m = re.search(rf"INSERT\s+INTO\s+{table}\b[^;]*?VALUES(.*?);", sql, re.S | re.I)
    if not m:
        sys.exit(f"No INSERT INTO {table} found in the seed file")
    pattern = r"\(\s*" + r"\s*,\s*".join(fields) + r"\s*\)"
    return [tuple(v.replace("''", "'") for v in row) for row in re.findall(pattern, m.group(1))]


def _ts(s):
    s = s.strip()
    if re.search(r"[+-]\d\d$", s):  # Postgres-style "+00" -> "+00:00"
        s += ":00"
    dt = datetime.fromisoformat(s)
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def load_seed(path):
    with open(path, encoding="utf-8") as f:
        sql = re.sub(r"--[^\n]*", "", f.read())
    events = [dict(id=i, name=n, start=_ts(s), end=_ts(e))
              for i, (n, _, s, e) in enumerate(_rows(sql, "events", [S, S, S, S]), 1)]
    floors = {i: int(ev) for i, (_, ev) in enumerate(_rows(sql, "floors", [S, N]), 1)}
    rooms = {i: dict(id=i, event=floors[int(fl)], name=n, cap=int(cap))
             for i, (fl, n, cap, _) in enumerate(_rows(sql, "rooms", [N, S, N, S]), 1)}
    acts = [dict(room=int(r), name=n, start=_ts(s), end=_ts(e))
            for r, n, s, e in _rows(sql, "activities", [N, S, S, S])]
    return events, rooms, acts


def draw_for(name):
    for pattern, value in DRAW_RULES:
        if re.search(pattern, name, re.I):
            return value
    return 1.0


# --------------------------------------------------------------------------
# Simulation
# --------------------------------------------------------------------------
class Agent:
    __slots__ = ("arrive", "leave", "eng", "room", "target", "until", "dwell",
                 "plan", "leaving", "coat", "stuck", "gone")

    def __init__(self, arrive, leave, eng):
        self.arrive, self.leave, self.eng = arrive, leave, eng
        self.room = self.target = self.dwell = None
        self.until, self.plan = 0, deque()
        self.leaving = self.coat = self.gone = False
        self.stuck = 0


def next_hops(room_ids, edges):
    """hop[a][b] = the neighbour of a to step into on a shortest path to b."""
    adj = defaultdict(set)
    for a, b in edges:
        adj[a].add(b)
        adj[b].add(a)
    hop = {r: {} for r in room_ids}
    for dst in room_ids:  # BFS outwards from each destination
        seen, q = {dst}, deque([dst])
        while q:
            cur = q.popleft()
            for nb in adj[cur]:
                if nb not in seen:
                    seen.add(nb)
                    hop[nb][dst] = cur
                    q.append(nb)
    for r in room_ids:
        missing = [d for d in room_ids if d != r and d not in hop[r]]
        if missing:
            sys.exit(f"Room {r} cannot reach rooms {missing}: check the edges in VENUES")
    return hop


def sample_time(rng, peaks, anchor, lo, hi):
    r, acc = rng.random(), 0.0
    for offset, share, spread in peaks:
        acc += share
        if r < acc:
            return int(min(max(anchor + rng.gauss(offset, spread), lo), hi))
    return int(rng.uniform(lo, hi))


def simulate_event(ev, rooms, acts, cfg, rng, interval, noise):
    cfg = {**DEFAULTS, **cfg}
    ev_rooms = {r["id"]: r for r in rooms.values() if r["event"] == ev["id"]}
    by_name = {r["name"]: r["id"] for r in ev_rooms.values()}

    def rid(name):
        if name not in by_name:
            sys.exit(f"{ev['name']}: no room called {name!r} in seed.sql")
        return by_name[name]

    cap = {r: v["cap"] for r, v in ev_rooms.items()}
    hop = next_hops(list(ev_rooms), [(rid(a), rid(b)) for a, b in cfg["edges"]])
    entrance = rid(cfg["entrance"])
    social = [(rid(n), w) for n, w in cfg["social"].items()]

    ev_acts = [a for a in acts if a["room"] in ev_rooms]
    t0 = min([ev["start"]] + [a["start"] for a in ev_acts]) - timedelta(minutes=30)
    t0 = t0.replace(second=0, microsecond=0)
    minute = lambda dt: int((dt - t0).total_seconds() // 60)
    T = minute(ev["end"]) + 31

    activities = []
    for a in ev_acts:
        s, e = minute(a["start"]), minute(a["end"])
        ambient = e - s >= AMBIENT_MINUTES
        draw = draw_for(a["name"]) * (0.5 if ambient else 1.0)
        activities.append((a["room"], s, e, draw, ambient))

    # Opening hours per day come from the first and last activity on each date.
    days = defaultdict(list)
    for a in ev_acts:
        days[a["start"].astimezone(timezone.utc).date()].append(a)
    dates = sorted(days)
    windows = [(minute(min(a["start"] for a in days[d])), minute(max(a["end"] for a in days[d])))
               for d in dates]
    counts = cfg["attendees"]

    # --- create attendees and staff --------------------------------------
    agents = []
    for d, (open_, close) in enumerate(windows):
        n = counts[d] if d < len(counts) else counts[-1]
        for _ in range(n):
            arrive = sample_time(rng, cfg["arrive_peaks"], open_, open_ - 15,
                                 open_ + 0.6 * (close - open_))
            leave = sample_time(rng, cfg["leave_peaks"], close, arrive + 60, close)
            agents.append(Agent(arrive, max(leave, arrive + 30), rng.uniform(*cfg["engagement"])))
    agents.sort(key=lambda a: a.arrive)

    staff_shifts = []  # (on_minute, off_minute, room, count)
    for date, (open_, close) in zip(dates, windows):
        for name, spec in cfg["staff"].items():
            if isinstance(spec, int):
                staff_shifts.append((open_ - 20, close + 10, rid(name), spec))
            else:
                k, on, off = spec
                at = lambda hhmm: minute(datetime.combine(
                    date, datetime.strptime(hhmm, "%H:%M").time(), timezone.utc))
                staff_shifts.append((at(on), at(off), rid(name), k))

    occ, committed = Counter(), Counter()

    def set_target(a, room):
        if a.target is not None:
            committed[a.target] -= 1
        a.target = room
        if room is not None:
            committed[room] += 1

    cand_cache = {}
    # Big draws pull people in earlier: 15 min before a normal session, 40 before a headliner.
    lookahead = lambda x: 10 + 5 * x[3]
    upcoming = defaultdict(list)  # room -> non-ambient activities, for "hold my spot"
    for x in activities:
        if not x[4] and x[3] > 0:
            upcoming[x[0]].append(x)

    def candidates(m):
        if m not in cand_cache:
            cand_cache[m] = [x for x in activities if x[3] > 0 and x[1] - lookahead(x) <= m
                             and m < x[2] - (15 if x[4] else 5)]
        return cand_cache[m]

    def pick(options):
        total = sum(w for _, w in options)
        if total <= 0:
            return None
        r = rng.uniform(0, total)
        for item, w in options:
            r -= w
            if r <= 0:
                return item
        return options[-1][0]

    def choose(a, m):
        """Decide what this person does next: a session, or a wander somewhere social."""
        a.stuck = 0
        # Between acts, some people hold their spot for the next one in the same room.
        for x in upcoming.get(a.room, ()):
            if m <= x[1] <= m + STAY_WINDOW and rng.random() < min(0.85, STAY_P * x[3]):
                set_target(a, a.room)
                a.dwell, a.until = None, x[2]
                return
        cands = candidates(m)
        if cands and rng.random() < a.eng:
            act = pick([(x, x[3] * max(0, cap[x[0]] - committed[x[0]])) for x in cands])
            if act:
                room, s, e, _, ambient = act
                set_target(a, room)
                if ambient:
                    a.dwell, a.until = rng.randint(*cfg["ambient_minutes"]), 10**9
                else:
                    a.dwell, a.until = None, e
                    if rng.random() < LEAVE_EARLY_P and e - s > 20:
                        a.until = max(m + 5, rng.randint(s + 10, e - 5))
                return
        room = pick([(r, w * max(0, cap[r] - committed[r])) for r, w in social])
        set_target(a, room if room else a.room)  # everywhere full: stay put a bit
        a.dwell, a.until = (rng.randint(*cfg["mingle_minutes"]) if room else 5), 10**9

    def start_leaving(a):
        a.leaving = True
        a.plan = deque()
        if a.coat:
            stop = next(s for s in cfg["arrival_stops"] if s[3])
            a.plan.append((rid(stop[0]), rng.randint(*stop[2])))
        a.plan.extend([(entrance, 0), (EXIT, 0)])

    exits_left = 0

    def advance(a, m):
        """Move on to the next planned stop, or decide something new."""
        nonlocal exits_left
        if a.plan:
            room, dwell = a.plan.popleft()
            if room == EXIT:
                if exits_left > 0:
                    exits_left -= 1
                    occ[a.room] -= 1
                    set_target(a, None)
                    a.gone = True
                else:
                    a.plan.appendleft((EXIT, 0))  # queue at the exit, try next minute
                return
            set_target(a, room)
            a.dwell, a.until = dwell, 10**9
            return
        choose(a, m)

    # --- run ----------------------------------------------------------------
    sample_from = minute(ev["start"] - timedelta(minutes=15))
    sample_to = minute(ev["end"] + timedelta(minutes=30))
    readings = []
    queue, present, nxt = deque(), [], 0
    staff_on = Counter()

    for m in range(T):
        for on, off, room, k in staff_shifts:
            if m == on:
                occ[room] += k; committed[room] += k; staff_on[room] += k
            elif m == off:
                occ[room] -= k; committed[room] -= k; staff_on[room] -= k

        while nxt < len(agents) and agents[nxt].arrive <= m:
            queue.append(agents[nxt]); nxt += 1

        admitted = 0
        while queue and admitted < cfg["entry_rate"] and occ[entrance] < cap[entrance]:
            a = queue.popleft(); admitted += 1
            a.room = entrance; occ[entrance] += 1
            set_target(a, entrance)
            a.dwell, a.until = 0, 10**9
            for name, p, dwell, remember in cfg["arrival_stops"]:
                if rng.random() < p:
                    a.plan.append((rid(name), rng.randint(*dwell)))
                    a.coat = a.coat or remember
            present.append(a)

        exits_left = cfg["exit_rate"]
        if m % 10 == 0:
            rng.shuffle(present)  # nobody gets permanent priority at doorways
        for a in present:
            if a.gone:
                continue
            if not a.leaving and m >= a.leave:
                start_leaving(a)
                advance(a, m)
            if a.room == a.target:
                if a.dwell is not None:
                    a.until, a.dwell = m + a.dwell, None
                if m >= a.until:
                    advance(a, m)
                    if a.gone:
                        continue
            elif m >= a.until and not a.leaving and not a.plan:
                choose(a, m)  # the thing they were heading to has finished
            if a.target is not None and a.room != a.target:
                step = hop[a.room][a.target]
                if occ[step] < cap[step]:
                    occ[a.room] -= 1; occ[step] += 1; a.room = step; a.stuck = 0
                else:
                    a.stuck += 1
                    if a.stuck >= 5 and not a.leaving and not a.plan:
                        choose(a, m)  # doorway jammed: give up and do something else
        if m % 30 == 0:
            present = [a for a in present if not a.gone]

        if sample_from <= m <= sample_to and (m - sample_from) % interval == 0:
            stamp = (t0 + timedelta(minutes=m)).astimezone(timezone.utc)
            for r in sorted(ev_rooms):
                value = occ[r]
                if noise and value:
                    value = max(0, round(value * (1 + rng.gauss(0, noise))))
                readings.append((r, value, stamp))
    return readings


# --------------------------------------------------------------------------
# Output
# --------------------------------------------------------------------------
def fmt(ts):
    return ts.strftime("%Y-%m-%d %H:%M:%S") + "+00"


def write_sql(rows, out, batch=1000):
    out.write("-- Generated by simulate_attendance.py\n")
    for i in range(0, len(rows), batch):
        chunk = rows[i:i + batch]
        out.write("INSERT INTO attendance (room_id, population, time) VALUES\n")
        out.write(",\n".join(f"  ({r}, {p}, '{fmt(t)}')" for r, p, t in chunk))
        out.write(";\n\n")


def write_csv(rows, out):
    out.write("room_id,population,time\n")
    for r, p, t in rows:
        out.write(f"{r},{p},{fmt(t)}\n")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("seed_file", metavar="seed.sql", help="path to seed.sql")
    ap.add_argument("-o", "--out", help="output file (default: stdout)")
    ap.add_argument("--format", choices=["sql", "csv"], default="sql")
    ap.add_argument("--interval", type=int, default=5, help="minutes between readings (default 5)")
    ap.add_argument("--noise", type=float, default=0.0,
                    help="sensor noise as a fraction, e.g. 0.03 for about ±3%% (default 0)")
    ap.add_argument("--seed", type=int, default=1, help="random seed (default 1)")
    ap.add_argument("--events", nargs="*", type=int, help="only simulate these event IDs")
    args = ap.parse_args()

    rng = random.Random(args.seed)
    events, rooms, acts = load_seed(args.seed_file)
    rows = []
    for ev in events:
        if args.events and ev["id"] not in args.events:
            continue
        if ev["name"] not in VENUES:
            print(f"Skipping {ev['name']!r}: no entry in VENUES", file=sys.stderr)
            continue
        readings = simulate_event(ev, rooms, acts, VENUES[ev["name"]], rng, args.interval, args.noise)
        rows.extend(readings)

        peaks = {}
        for r, p, t in readings:
            if r not in peaks or p > peaks[r][0]:
                peaks[r] = (p, t)
        print(f"\n{ev['name']}", file=sys.stderr)
        for r, (p, t) in sorted(peaks.items()):
            print(f"  {r:>3} {rooms[r]['name']:<22} peak {p:>5} / {rooms[r]['cap']:<5}"
                  f" at {t:%a %H:%M}", file=sys.stderr)

    rows.sort(key=lambda x: (x[0], x[2]))
    out = open(args.out, "w", encoding="utf-8") if args.out else sys.stdout
    (write_sql if args.format == "sql" else write_csv)(rows, out)
    if args.out:
        out.close()
        print(f"\nWrote {len(rows):,} readings to {args.out}", file=sys.stderr)


if __name__ == "__main__":
    main()