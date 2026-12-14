export type Point = [number, number];
export type CmdType = 'M' | 'L' | 'C' | 'Z';

export interface PathCommand {
  type: CmdType;
  pts: Point[];
}

export interface Room {
  name: string;
  commands: PathCommand[];
}

export interface Floor {
  key: string; // "ground", "first", ...
  rooms: Room[];
}

export type LayoutJson = Record<string, { name: string; svgpath: string }[]>;


export interface Segment {
  cmdIndex: number;
  kind: 'L' | 'C';
  fromZ: boolean; // segment produced by a Z (close) command
  from: Point;
  pts: Point[]; // L: [end]   C: [ctrl1, ctrl2, end]
}



const ARG_PAIRS: Record<string, number> = { M: 1, L: 1, C: 3, Z: 0 };


export function parsePath(d: string): PathCommand[] {
  // Keep every non-whitespace character so unexpected input cannot disappear.
  const raw = d.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|\S/g) ?? [];
  const tokens = raw.filter((token, index) => {
    if (token !== ',') return true;
    if (!Number.isFinite(Number(raw[index - 1])) || !Number.isFinite(Number(raw[index + 1]))) {
      throw new Error('A comma must separate two coordinates');
    }
    return false;
  });
  const out: PathCommand[] = [];
  let cmd: string | null = null;
  let cur: Point = [0, 0];
  let start: Point = [0, 0];
  let i = 0;

  while (i < tokens.length) {
    const t = tokens[i];

    if (/^[a-zA-Z]$/.test(t)) {
      const up = t.toUpperCase();
      if (!(up in ARG_PAIRS) && up !== 'H' && up !== 'V') {
        throw new Error(`Unsupported command "${t}" – use M, L, H, V, C or Z`);
      }
      i++;
      if (up === 'Z') {
        out.push({ type: 'Z', pts: [] });
        cur = [...start] as Point;
        cmd = null;
      } else {
        if (i === tokens.length || /^[a-zA-Z]$/.test(tokens[i])) {
          throw new Error(`"${t}" needs coordinates`);
        }
        cmd = t;
      }
      continue;
    }

    if (!Number.isFinite(Number(t))) throw new Error(`Invalid coordinate "${t}"`);
    if (!cmd) throw new Error(`Expected a command before "${t}"`);
    const up = cmd.toUpperCase();
    const rel = cmd !== up;

    if (up === 'H' || up === 'V') {
      const n = Number(t);
      i++;
      const p: Point =
        up === 'H' ? [rel ? cur[0] + n : n, cur[1]] : [cur[0], rel ? cur[1] + n : n];
      out.push({ type: 'L', pts: [p] });
      cur = p;
      continue;
    }

    const count = ARG_PAIRS[up] * 2;
    const nums = tokens.slice(i, i + count).map(Number);
    if (nums.length < count || !nums.every(Number.isFinite)) {
      throw new Error(`"${cmd}" needs ${count} finite numbers`);
    }
    i += count;

    const pts: Point[] = [];
    for (let k = 0; k < count; k += 2) {
      pts.push(rel ? [cur[0] + nums[k], cur[1] + nums[k + 1]] : [nums[k], nums[k + 1]]);
    }
    out.push({ type: up as CmdType, pts });
    cur = pts[pts.length - 1];


    if (up === 'M') {
      start = [...cur] as Point;
      cmd = rel ? 'l' : 'L';
    }
  }

  if (out.length && out[0].type !== 'M') throw new Error('A path must start with M');
  if (out.some(c => c.pts.some(p => !p.every(Number.isFinite)))) {
    throw new Error('Relative coordinates exceed the supported number range');
  }
  return out;
}

export function fmt(n: number, precision = 1): string {
  const v = +n.toFixed(precision);
  return String(Object.is(v, -0) ? 0 : v);
}

export function serializePath(cmds: PathCommand[], precision = 1): string {
  return cmds
    .map((c) => [c.type, ...c.pts.flatMap((p) => [fmt(p[0], precision), fmt(p[1], precision)])].join(' '))
    .join(' ');
}



export function floorsToJson(floors: Floor[], precision = 1): LayoutJson {
  const out: LayoutJson = {};
  for (const f of floors) {
    out[f.key] = f.rooms.map((r) => ({ name: r.name, svgpath: serializePath(r.commands, precision) }));
  }
  return out;
}

export function jsonToFloors(json: unknown): { floors: Floor[]; errors: string[] } {
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    throw new Error('The layout must be an object of floors, e.g. { "ground": [ ... ] }');
  }
  const errors: string[] = [];
  const floors: Floor[] = [];
  const entries = Object.entries(json);
  if (!entries.length) errors.push('The layout needs at least one floor');
  for (const [key, rooms] of entries) {
    if (!key.trim()) errors.push('Each floor needs a name');
    if (!Array.isArray(rooms)) {
      errors.push(`Floor "${key}" isn't a list of rooms`);
      continue;
    }
    const floor: Floor = { key, rooms: [] };
    for (const [i, room] of rooms.entries()) {
      if (typeof room?.name !== 'string' || !room.name.trim()) {
        errors.push(`${key} / room ${i + 1}: expected a room with a name`);
        continue;
      }
      if (typeof room.svgpath !== 'string') {
        errors.push(`${key} / ${room.name}: svgpath must be a string`);
        continue;
      }
      try {
        floor.rooms.push({ name: room.name, commands: parsePath(room.svgpath) });
      } catch (e) {
        errors.push(`${key} / ${room.name}: ${(e as Error).message}`);
      }
    }
    floors.push(floor);
  }
  return { floors: errors.length ? [] : floors, errors };
}


export function formatLayoutJson(json: LayoutJson): string {
  const floors = Object.entries(json).map(([key, rooms]) => {
    if (!rooms.length) return `  ${JSON.stringify(key)}: []`;
    const lines = rooms.map(
      (r) => `    {"name": ${JSON.stringify(r.name)}, "svgpath": ${JSON.stringify(r.svgpath)}}`
    );
    return `  ${JSON.stringify(key)}: [\n${lines.join(',\n')}\n  ]`;
  });
  return `{\n${floors.join(',\n')}\n}`;
}



export const lerp = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];

export const dist = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);

export const roundPt = (p: Point, precision = 1): Point => [+p[0].toFixed(precision), +p[1].toFixed(precision)];

export function cubicAt(p: Point[], t: number): Point {
  const mt = 1 - t;
  const a = mt * mt * mt;
  const b = 3 * mt * mt * t;
  const c = 3 * mt * t * t;
  const d = t * t * t;
  return [
    a * p[0][0] + b * p[1][0] + c * p[2][0] + d * p[3][0],
    a * p[0][1] + b * p[1][1] + c * p[2][1] + d * p[3][1],
  ];
}


export function splitCubic(p: Point[], t: number): [Point[], Point[]] {
  const p01 = lerp(p[0], p[1], t);
  const p12 = lerp(p[1], p[2], t);
  const p23 = lerp(p[2], p[3], t);
  const p012 = lerp(p01, p12, t);
  const p123 = lerp(p12, p23, t);
  const m = lerp(p012, p123, t);
  return [
    [p[0], p01, p012, m],
    [m, p123, p23, p[3]],
  ];
}


export function penAfter(cmds: PathCommand[]): Point | null {
  let cur: Point | null = null;
  let start: Point | null = null;
  for (const c of cmds) {
    if (c.type === 'M') start = cur = c.pts[0];
    else if (c.type === 'Z') cur = start;
    else cur = c.pts[c.pts.length - 1];
  }
  return cur;
}


export function segments(cmds: PathCommand[]): Segment[] {
  const segs: Segment[] = [];
  let cur: Point | null = null;
  let start: Point | null = null;
  cmds.forEach((c, i) => {
    switch (c.type) {
      case 'M':
        cur = start = c.pts[0];
        break;
      case 'L':
        if (cur) segs.push({ cmdIndex: i, kind: 'L', fromZ: false, from: cur, pts: [c.pts[0]] });
        cur = c.pts[0];
        break;
      case 'C':
        if (cur) segs.push({ cmdIndex: i, kind: 'C', fromZ: false, from: cur, pts: c.pts });
        cur = c.pts[2];
        break;
      case 'Z':
        if (cur && start) segs.push({ cmdIndex: i, kind: 'L', fromZ: true, from: cur, pts: [start] });
        cur = start;
        break;
    }
  });
  return segs;
}

export function segmentPath(s: Segment): string {
  const p = s.pts.map((q) => `${q[0]} ${q[1]}`).join(' ');
  return `M ${s.from[0]} ${s.from[1]} ${s.kind} ${p}`;
}

export function pointOnSegment(s: Segment, t: number): Point {
  return s.kind === 'L' ? lerp(s.from, s.pts[0], t) : cubicAt([s.from, ...s.pts], t);
}


export function sampleSegment(s: Segment, steps = 24): Point[] {
  if (s.kind === 'L') return [s.from, s.pts[0]];
  const out: Point[] = [];
  for (let i = 0; i <= steps; i++) out.push(pointOnSegment(s, i / steps));
  return out;
}

interface LengthSample {
  t: number;
  len: number;
  p: Point;
}

function lengthTable(s: Segment, steps = 200): LengthSample[] {
  const table: LengthSample[] = [];
  let len = 0;
  let prev = s.from;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = pointOnSegment(s, t);
    len += dist(prev, p);
    table.push({ t, len, p });
    prev = p;
  }
  return table;
}

function nearestSample(table: LengthSample[], click: Point): LengthSample {
  let best = table[0];
  let bestD = Infinity;
  for (const s of table) {
    const d = dist(s.p, click);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

function tAtLength(table: LengthSample[], target: number): number {
  for (let i = 1; i < table.length; i++) {
    if (table[i].len >= target) {
      const a = table[i - 1];
      const b = table[i];
      const span = b.len - a.len || 1;
      return a.t + ((target - a.len) / span) * (b.t - a.t);
    }
  }
  return 1;
}

const EPS = 1e-4;


function pieces(s: Segment, t1: number, t2: number): { before: PathCommand | null; afterStart: Point; after: PathCommand | null } {
  if (s.kind === 'L') {
    const a = s.from;
    const b = s.pts[0];
    return {
      before: t1 > EPS ? { type: 'L', pts: [lerp(a, b, t1)] } : null,
      afterStart: lerp(a, b, t2),
      after: t2 < 1 - EPS ? { type: 'L', pts: [[...b] as Point] } : null,
    };
  }
  const cp = [s.from, ...s.pts];
  const [left, right] = splitCubic(cp, t1);
  const [, rest] = splitCubic(right, (t2 - t1) / (1 - t1));
  return {
    before: t1 > EPS ? { type: 'C', pts: [left[1], left[2], left[3]] } : null,
    afterStart: rest[0],
    after: t2 < 1 - EPS ? { type: 'C', pts: [rest[1], rest[2], rest[3]] } : null,
  };
}

const roundCmd = (c: PathCommand, precision: number): PathCommand => ({
  type: c.type,
  pts: c.pts.map((p) => roundPt(p, precision)),
});


export function doorCommands(s: Segment, click: Point, width: number, precision = 1): PathCommand[] {
  if (!Number.isFinite(width) || width <= 0) throw new Error('Door width must be a positive number');
  const table = lengthTable(s);
  const total = table[table.length - 1].len;
  if (total < width + 1) {
    throw new Error(`That wall is ${Math.round(total)} long – too short for a ${width} wide door`);
  }
  let centre = nearestSample(table, click).len;
  centre = Math.min(Math.max(centre, width / 2), total - width / 2);
  const t1 = tAtLength(table, centre - width / 2);
  const t2 = tAtLength(table, centre + width / 2);
  const { before, afterStart, after } = pieces(s, t1, t2);

  const out: PathCommand[] = [];
  if (before) out.push(before);
  out.push({ type: 'M', pts: [afterStart] });
  if (after) out.push(after);
  return out.map((c) => roundCmd(c, precision));
}

export function cutDoor(cmds: PathCommand[], wall: Segment, click: Point, width: number, precision = 1): PathCommand[] {
  const replacement = doorCommands(wall, click, width, precision);
  const result = cmds.slice(0, wall.cmdIndex);
  result.push(...replacement);

  // The doorway's M changes the target of Z. Spell out the original closing
  // wall until the next subpath, leaving other subpaths and existing gaps alone.
  let move = wall.cmdIndex - 1;
  while (move >= 0 && cmds[move].type !== 'M') move--;
  if (move < 0) throw new Error('The wall has no starting move command');
  const start = cmds[move].pts[0];
  for (let i = wall.cmdIndex + 1; i < cmds.length; i++) {
    const cmd = cmds[i];
    if (cmd.type === 'M') return result.concat(cmds.slice(i));
    if (cmd.type === 'Z') {
      // Some curves already end exactly at the start.
      const end = result[result.length - 1].pts.at(-1)!;
      if (end[0] !== start[0] || end[1] !== start[1]) {
        result.push({ type: 'L', pts: [[...start]] });
      }
    } else {
      result.push(cmd);
    }
  }
  return result;
}


export function splitCommands(s: Segment, click: Point, precision = 1): PathCommand[] {
  const t = nearestSample(lengthTable(s), click).t;
  if (t < EPS || t > 1 - EPS) throw new Error('Double-click further from the ends of the wall');
  let out: PathCommand[];
  if (s.kind === 'L') {
    out = [
      { type: 'L', pts: [lerp(s.from, s.pts[0], t)] },
      s.fromZ ? { type: 'Z', pts: [] } : { type: 'L', pts: [[...s.pts[0]] as Point] },
    ];
  } else {
    const [left, right] = splitCubic([s.from, ...s.pts], t);
    out = [
      { type: 'C', pts: [left[1], left[2], left[3]] },
      { type: 'C', pts: [right[1], right[2], right[3]] },
    ];
  }
  return out.map((c) => roundCmd(c, precision));
}


export function controlLines(cmds: PathCommand[]): { x1: number; y1: number; x2: number; y2: number }[] {
  const lines: { x1: number; y1: number; x2: number; y2: number }[] = [];
  let pen: Point | null = null;
  let start: Point | null = null;
  for (const c of cmds) {
    if (c.type === 'C') {
      if (pen) lines.push({ x1: pen[0], y1: pen[1], x2: c.pts[0][0], y2: c.pts[0][1] });
      lines.push({ x1: c.pts[2][0], y1: c.pts[2][1], x2: c.pts[1][0], y2: c.pts[1][1] });
    }
    if (c.type === 'M') start = pen = c.pts[0];
    else if (c.type === 'Z') pen = start;
    else pen = c.pts[c.pts.length - 1];
  }
  return lines;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function boundsOf(points: Point[]): Bounds | null {
  if (!points.length) return null;
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const [x, y] of points) {
    b.minX = Math.min(b.minX, x);
    b.minY = Math.min(b.minY, y);
    b.maxX = Math.max(b.maxX, x);
    b.maxY = Math.max(b.maxY, y);
  }
  return b;
}

export const roomPoints = (r: Room): Point[] => r.commands.flatMap((c) => c.pts);
