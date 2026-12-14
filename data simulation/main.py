"""
Simulate individual badge detections for the events in seed.sql.

Every attendee and staff member is a badge. People walk the venue (the same
agent simulation as db/slight_automation.py, reused so venue behaviour lives
in ONE place), and the readers they pass produce detection records:

    badge_id, receiver_id, timestamp, card_category, detection_type

On top of the true movement the script adds the messiness of real RFID/BLE
readers:

  * movement   - a reading each time a badge walks into a room, plus a
                 periodic "presence" ping while it stays there
  * duplicates - a reader sometimes reports the same badge 2-3 times within
                 a few seconds
  * misses     - some readings are simply never recorded (gates miss far
                 less often than room readers)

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
event it first deletes that event's existing attendance rows inside the same time
range, so re-running replaces instead of duplicating. All in one transaction, and
it asks "Continue? [y/N]" first. No other table is touched and none are created.

Usage
-----
    python main.py                       # all events; asks before writing to the database
    python main.py --events 1 2          # just the small events
    python main.py --scale 0.2           # 20% of the crowd (fast)
    python main.py --miss-rate 0.05 --dup-rate 0.15 --seed 7
    python main.py --format both
    python main.py --yes                 # no confirmation prompt
    python main.py --no-db               # files only, skip the database
    python main.py --interval 2 --noise 0.03   # attendance every 2 min with sensor noise

Python 3.9+. Writing to the database needs psycopg2 (pip install psycopg2-binary)
and the db.ini used by connection.py; --no-db needs nothing but the standard library.
Also needs db/slight_automation.py (found next to this script or in ../db).
"""

import argparse
import csv
import importlib.util
import os
import random
import sys
import time
from collections import Counter, defaultdict, deque
from datetime import datetime, timedelta, timezone
from math import ceil

HERE = os.path.dirname(os.path.abspath(__file__))

GENERAL, VIP, STAFF = "General", "VIP", "Staff"
ENTRY, EXIT_T, PRESENCE = "entry", "exit", "presence"

# Share of attendees holding a VIP card (anything not listed uses the default).
DEFAULT_VIP_SHARE = 0.08
VIP_SHARE = {"Winter Music Festival": 0.05}


def load_base(path=None):
    """Import the existing simulator so VENUES/seed parsing are not duplicated."""
    candidates = [path] if path else [
        os.path.join(HERE, "slight_automation.py"),
        os.path.join(HERE, "..", "db", "slight_automation.py"),
    ]
    for p in candidates:
        if p and os.path.isfile(p):
            spec = importlib.util.spec_from_file_location("slight_automation", p)
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            return mod
    sys.exit("Could not find slight_automation.py (looked next to this script and in ../db). "
             "Pass --base /path/to/slight_automation.py")


# --------------------------------------------------------------------------
# 1. True movement (ground truth): who is in which room, second by second
# --------------------------------------------------------------------------
def simulate_event(base, ev, rooms, acts, cfg, rng, scale, vip_share, new_badge):
    """Run the agent simulation for one event and return every badge's trail.

    A trail is a list of (seconds_since_t0, room_id) arrivals, the first being
    the arrival at the entrance (entry gate) and a final (t, -1) for leaving.
    """
    EXIT = base.EXIT
    cfg = {**base.DEFAULTS, **cfg}
    ev_rooms = {r["id"]: r for r in rooms.values() if r["event"] == ev["id"]}
    by_name = {r["name"]: r["id"] for r in ev_rooms.values()}

    def rid(name):
        if name not in by_name:
            sys.exit(f"{ev['name']}: no room called {name!r} in seed.sql")
        return by_name[name]

    cap = {r: v["cap"] for r, v in ev_rooms.items()}
    hop = base.next_hops(list(ev_rooms), [(rid(a), rid(b)) for a, b in cfg["edges"]])
    entrance = rid(cfg["entrance"])
    social = [(rid(n), w) for n, w in cfg["social"].items()]
    entry_rate = max(1, round(cfg["entry_rate"] * scale))
    exit_rate = max(1, round(cfg["exit_rate"] * scale))

    ev_acts = [a for a in acts if a["room"] in ev_rooms]
    t0 = min([ev["start"]] + [a["start"] for a in ev_acts]) - timedelta(minutes=30)
    t0 = t0.replace(second=0, microsecond=0)
    minute = lambda dt: int((dt - t0).total_seconds() // 60)
    T = minute(ev["end"]) + 31

    activities = []
    for a in ev_acts:
        s, e = minute(a["start"]), minute(a["end"])
        ambient = e - s >= base.AMBIENT_MINUTES
        draw = base.draw_for(a["name"]) * (0.5 if ambient else 1.0)
        activities.append((a["room"], s, e, draw, ambient))

    days = defaultdict(list)
    for a in ev_acts:
        days[a["start"].astimezone(timezone.utc).date()].append(a)
    dates = sorted(days)
    windows = [(minute(min(a["start"] for a in days[d])), minute(max(a["end"] for a in days[d])))
               for d in dates]
    counts = [max(1, round(c * scale)) for c in cfg["attendees"]]

    class Person(base.Agent):
        __slots__ = ("badge", "cat", "trail")

        def __init__(self, arrive, leave, eng, cat, badge):
            super().__init__(arrive, leave, eng)
            self.cat, self.badge, self.trail = cat, badge, []

    # --- attendees --------------------------------------------------------
    drafts = []
    for d, (open_, close) in enumerate(windows):
        n = counts[d] if d < len(counts) else counts[-1]
        for _ in range(n):
            arrive = base.sample_time(rng, cfg["arrive_peaks"], open_, open_ - 15,
                                      open_ + 0.6 * (close - open_))
            leave = base.sample_time(rng, cfg["leave_peaks"], close, arrive + 60, close)
            vip = rng.random() < vip_share
            eng = rng.uniform(*cfg["engagement"])
            drafts.append((arrive, max(leave, arrive + 30), min(1.0, eng + 0.05) if vip else eng,
                           VIP if vip else GENERAL))
    drafts.sort(key=lambda x: x[0])
    agents = [Person(a, l, e, c, new_badge()) for a, l, e, c in drafts]

    # --- staff shifts ------------------------------------------------------
    staff_shifts = []  # (on_minute, off_minute, room, count)
    scale_k = lambda k: max(1, round(k * scale))
    for date, (open_, close) in zip(dates, windows):
        for name, spec in cfg["staff"].items():
            if isinstance(spec, int):
                staff_shifts.append((open_ - 20, close + 10, rid(name), scale_k(spec)))
            else:
                k, on, off = spec
                at = lambda hhmm: minute(datetime.combine(
                    date, datetime.strptime(hhmm, "%H:%M").time(), timezone.utc))
                staff_shifts.append((at(on), at(off), rid(name), scale_k(k)))

    occ, committed = Counter(), Counter()

    # Moves inside one simulated minute happen in the order the loop processed
    # them (that order is what enforces room capacities), so seconds are handed
    # out afterwards, sorted, in that same order. Keeps per-badge time monotonic
    # and never lets a room exceed its capacity in continuous time.
    pending = defaultdict(list)

    def log(a, m, room):
        pending[m].append((a.trail, len(a.trail)))
        a.trail.append([None, room])

    def set_target(a, room):
        if a.target is not None:
            committed[a.target] -= 1
        a.target = room
        if room is not None:
            committed[room] += 1

    cand_cache = {}
    lookahead = lambda x: 10 + 5 * x[3]
    upcoming = defaultdict(list)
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
        a.stuck = 0
        for x in upcoming.get(a.room, ()):
            if m <= x[1] <= m + base.STAY_WINDOW and rng.random() < min(0.85, base.STAY_P * x[3]):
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
                    if rng.random() < base.LEAVE_EARLY_P and e - s > 20:
                        a.until = max(m + 5, rng.randint(s + 10, e - 5))
                return
        room = pick([(r, w * max(0, cap[r] - committed[r])) for r, w in social])
        set_target(a, room if room else a.room)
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
        nonlocal exits_left
        if a.plan:
            room, dwell = a.plan.popleft()
            if room == EXIT:
                if exits_left > 0:
                    exits_left -= 1
                    occ[a.room] -= 1
                    set_target(a, None)
                    a.gone = True
                    log(a, m, EXIT)          # leaves through the exit gate
                else:
                    a.plan.appendleft((EXIT, 0))
                return
            set_target(a, room)
            a.dwell, a.until = dwell, 10**9
            return
        choose(a, m)

    # --- run ----------------------------------------------------------------
    queue, present, nxt = deque(), [], 0

    for m in range(T):
        for on, off, room, k in staff_shifts:   # staff keep the room counts honest
            if m == on:
                occ[room] += k; committed[room] += k
            elif m == off:
                occ[room] -= k; committed[room] -= k

        while nxt < len(agents) and agents[nxt].arrive <= m:
            queue.append(agents[nxt]); nxt += 1

        admitted = 0
        while queue and admitted < entry_rate and occ[entrance] < cap[entrance]:
            a = queue.popleft(); admitted += 1
            a.room = entrance; occ[entrance] += 1
            set_target(a, entrance)
            a.dwell, a.until = 0, 10**9
            log(a, m, entrance)                  # entry gate
            for name, p, dwell, remember in cfg["arrival_stops"]:
                if rng.random() < p:
                    d = rng.randint(*dwell)
                    if a.cat == VIP:
                        d = max(1, d // 2)       # VIPs get fast-tracked
                    a.plan.append((rid(name), d))
                    a.coat = a.coat or remember
            present.append(a)

        exits_left = exit_rate
        if m % 10 == 0:
            rng.shuffle(present)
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
                choose(a, m)
            if a.target is not None and a.room != a.target:
                step = hop[a.room][a.target]
                if occ[step] < cap[step]:
                    occ[a.room] -= 1; occ[step] += 1; a.room = step; a.stuck = 0
                    log(a, m, step)              # walked into a new room
                else:
                    a.stuck += 1
                    if a.stuck >= 5 and not a.leaving and not a.plan:
                        choose(a, m)
        if m % 30 == 0:
            present = [a for a in present if not a.gone]

    for m, items in pending.items():
        secs = sorted(rng.uniform(0, 60) for _ in items)
        for (trail, idx), sec in zip(items, secs):
            trail[idx][0] = m * 60 + sec

    # --- staff: walk from the entrance to their post, stay, walk back -------
    def path_to(room):
        p = [entrance]
        while p[-1] != room:
            p.append(hop[p[-1]][room])
        return p

    staff = {}      # badge -> {"cat", "events"}
    pool = {}       # (room, n) -> badge (the same steward returns every day)
    for on, off, room, k in staff_shifts:
        path = path_to(room)
        dd = len(path) - 1
        for i in range(k):
            badge = pool.setdefault((room, i), new_badge())
            evs = staff.setdefault(badge, {"cat": STAFF, "events": []})["events"]
            for j, r in enumerate(path):                      # arrive at post by `on`
                evs.append(((on - dd + j) * 60 + rng.randrange(60), r))
            for j in range(1, dd + 1):                        # walk back after `off`
                evs.append(((off + j) * 60 + rng.randrange(60), path[dd - j]))
            evs.append(((off + dd + 1) * 60 + rng.randrange(60), EXIT))

    badges = {a.badge: {"cat": a.cat, "events": a.trail} for a in agents}
    badges.update(staff)
    return dict(t0=t0, T=T, entrance=entrance, ev_rooms=ev_rooms, badges=badges,
                # same window slight_automation.py uses for attendance readings
                sample_from=minute(ev["start"] - timedelta(minutes=15)),
                sample_to=minute(ev["end"] + timedelta(minutes=30)))


# --------------------------------------------------------------------------
# 2. From true movement to noisy detections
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
# 3. Output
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
    sf = sim["sample_from"]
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
# 4. Add the attendance rows to the existing database table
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
          f"attendance rows for those events' rooms within the same time range. "
          f"No other table is touched.", file=sys.stderr)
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
                cur.execute("DELETE FROM attendance WHERE room_id = ANY(%s) "
                            "AND time BETWEEN %s AND %s", (v["rooms"], min(times), max(times)))
                replaced += cur.rowcount
                execute_values(cur, "INSERT INTO attendance (room_id, population, time) VALUES %s",
                               v["rows"], page_size=5000)
                cur.execute("SELECT count(*) FROM attendance WHERE room_id = ANY(%s) "
                            "AND time BETWEEN %s AND %s", (v["rooms"], min(times), max(times)))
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
    ap = argparse.ArgumentParser(description="Simulate badge detections (entry/exit/presence).")
    ap.add_argument("seed_file", nargs="?", default=os.path.join(HERE, "..", "db", "seed.sql"),
                    metavar="seed.sql", help="path to seed.sql (default ../db/seed.sql)")
    ap.add_argument("-o", "--out-dir", default=os.path.join(HERE, "output"))
    ap.add_argument("--format", choices=["csv", "sql", "both"], default="csv",
                    help="CSV files are always written; 'sql' or 'both' also write "
                         "attendance.sql (INSERTs for the attendance table)")
    ap.add_argument("--interval", type=int, default=5,
                    help="minutes between attendance readings (default 5)")
    ap.add_argument("--noise", type=float, default=0.0,
                    help="attendance sensor noise as a fraction, e.g. 0.03 for about +/-3%% (default 0)")
    ap.add_argument("--events", nargs="*", type=int, help="only these event IDs")
    ap.add_argument("--seed", type=int, default=1, help="random seed (default 1)")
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
    ap.add_argument("--base", help="path to slight_automation.py if not found automatically")
    args = ap.parse_args()

    base = load_base(args.base)
    events, rooms, acts = base.load_seed(args.seed_file)
    os.makedirs(args.out_dir, exist_ok=True)

    # Receivers: one per room (same id), then an entry and exit gate per event.
    # Gate ids are assigned up front so they don't change when --events filters.
    receivers = [(r, f"R{r:03d}", r, f"{rooms[r]['name']} reader", "room") for r in sorted(rooms)]
    gates, next_id = {}, max(rooms) + 1
    for ev in events:
        cfg = base.VENUES.get(ev["name"])
        if not cfg:
            continue
        entrance = next(r["id"] for r in rooms.values()
                        if r["event"] == ev["id"] and r["name"] == cfg["entrance"])
        gates[ev["id"]] = (next_id, next_id + 1)
        receivers.append((next_id, f"R{next_id:03d}", entrance,
                          f"{cfg['entrance']} entry gate", "entry_gate"))
        receivers.append((next_id + 1, f"R{next_id + 1:03d}", entrance,
                          f"{cfg['entrance']} exit gate", "exit_gate"))
        next_id += 2

    all_det, all_badges, all_stays, per_event = [], [], [], {}
    for ev in events:
        if args.events and ev["id"] not in args.events:
            continue
        if ev["name"] not in base.VENUES:
            print(f"Skipping {ev['name']!r}: no entry in VENUES", file=sys.stderr)
            continue

        rng = random.Random(args.seed * 1000 + ev["id"])   # stable whatever --events says
        counter = [0]

        def new_badge(e=ev["id"]):
            counter[0] += 1
            return f"B{e}-{counter[0]:05d}"

        vip_share = (args.vip_share if args.vip_share is not None
                     else VIP_SHARE.get(ev["name"], DEFAULT_VIP_SHARE))
        sim = simulate_event(base, ev, rooms, acts, base.VENUES[ev["name"]], rng,
                             args.scale, vip_share, new_badge)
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
        per_event[ev["id"]] = {"name": ev["name"], "rooms": sorted(sim["ev_rooms"]), "rows": att}
        level = peak = 0
        for _, d in sorted(deltas):
            level += d
            peak = max(peak, level)
        n = len(all_det) - n_before
        print(f"\n{ev['name']}  (event {ev['id']})", file=sys.stderr)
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
