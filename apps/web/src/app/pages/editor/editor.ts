import { AfterViewInit, ChangeDetectorRef, Component, ElementRef, HostListener, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import type { Subscription } from 'rxjs';
import {
  Floor,
  LayoutJson,
  PathCommand,
  Point,
  Room,
  Segment,
  boundsOf,
  controlLines,
  cutDoor,
  floorsToJson,
  formatLayoutJson,
  jsonToFloors,
  lerp,
  parsePath,
  penAfter,
  roomPoints,
  roundPt,
  segmentPath,
  segments,
  serializePath,
  splitCommands,
} from './path-utils';
import { LayoutApiService, LayoutRecord, LayoutSummary } from './layout-api.service';
import { LayoutPreviewComponent } from './layout-preview.component';
import { SAMPLE_LAYOUT } from './sample-layout';

type Tool = 'select' | 'line' | 'curve' | 'gap' | 'door';

interface PointRef {
  room: number;
  cmd: number;
  pt: number;
}

@Component({
  selector: 'app-editor',
  standalone: true,
  imports: [CommonModule, FormsModule, LayoutPreviewComponent],
  templateUrl: './editor.html',
  styleUrls: ['./editor.css'], 
})
export class Editor implements OnInit, AfterViewInit {
  @ViewChild('canvas', { static: true }) canvasRef!: ElementRef<SVGSVGElement>;

  readonly tools: { id: Tool; label: string; key: string; hint: string }[] = [
    { id: 'select', label: 'Select', key: 'V', hint: 'Drag points to move them. Drag empty space to pan. Double-click a wall to add a point.' },
    { id: 'line', label: 'Wall', key: 'L', hint: 'Click to add a straight wall from the last point.' },
    { id: 'curve', label: 'Curve', key: 'C', hint: 'Click to add a curved wall, then drag its two handles to shape it.' },
    { id: 'gap', label: 'Jump', key: 'G', hint: 'Click to lift the pen and start a new wall somewhere else (leaves an opening).' },
    { id: 'door', label: 'Door', key: 'D', hint: 'Click a wall of the selected room to cut a doorway into it.' },
  ];

  // Editor state
  floors: Floor[] = [];
  floorIdx = 0;
  roomIdx = 0;
  selectedCmd: number | null = null;
  tool: Tool = 'select';

  // Options
  snap = true;
  gridSize = 10;
  precision = 1;
  doorWidth = 50;
  linkShared = true;

  // View (SVG user units)
  view = { x: -350, y: -250, w: 700, h: 500 };
  unit = 1; // SVG units per screen pixel – keeps handles a constant on-screen size

  // Derived – recomputed in changed()
  roomPaths: string[] = [];
  roomLabels: { name: string; x: number; y: number }[] = [];
  segs: Segment[] = [];
  segPaths: string[] = [];
  ctrlLines: { x1: number; y1: number; x2: number; y2: number }[] = [];
  previewLayout: LayoutJson = {};
  outputJson = '';

  // Raw path text box
  rawDraft: string | null = null;
  rawError = '';

  // API / persistence
  layouts: LayoutSummary[] = [];
  private listRequest?: Subscription;
  // Only a successful load or save can attach the drawing to a persisted record.
  private persisted: Pick<LayoutSummary, 'id' | 'title'> | null = null;
  pendingLoad: { id: number } | null = null;
  title = '';
  date = new Date().toISOString().slice(0, 10);
  saving = false;
  deleting = false;
  apiOnline = false;

  get layoutId(): number | null {
    return this.persisted?.id ?? null;
  }

  get writing(): boolean {
    return this.saving || this.deleting;
  }

  get canWrite(): boolean {
    return this.apiOnline && !this.pendingLoad && !this.writing;
  }

  // UI
  status = '';
  statusIsError = false;
  importOpen = false;
  importText = '';
  importError = '';

  toast: { text: string; kind: 'saving' | 'saved' | 'error' } | null = null;
  private toastTimer?: ReturnType<typeof setTimeout>;

  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private drag: { refs: PointRef[]; moved: boolean } | null = null;
  private pan: { sx: number; sy: number; vx: number; vy: number } | null = null;
  private statusTimer?: ReturnType<typeof setTimeout>;
  private cdr = inject(ChangeDetectorRef);

  constructor(private api: LayoutApiService, private router: Router) {}

  back(): void {
    this.router.navigate(['/home']);
  }



  ngOnInit(): void {
    this.loadJson(SAMPLE_LAYOUT, 'sample');
    this.title = 'New Event';
    this.refreshList();
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.fitView());
  }

  @HostListener('window:resize')
  onResize(): void {
    this.updateUnit();
  }



  get floor(): Floor | undefined {
    return this.floors[this.floorIdx];
  }

  get room(): Room | undefined {
    return this.floor?.rooms[this.roomIdx];
  }

  get viewBox(): string {
    const v = this.view;
    return `${v.x} ${v.y} ${v.w} ${v.h}`;
  }

  get rawValue(): string {
    return this.rawDraft ?? this.roomPaths[this.roomIdx] ?? '';
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get toolHint(): string {
    return this.tools.find((t) => t.id === this.tool)?.hint ?? '';
  }

  trackByIndex = (i: number) => i;

  isControl(c: PathCommand, pi: number): boolean {
    return c.type === 'C' && pi < 2;
  }

  
  changed(): void {
    const f = this.floor;
    this.roomPaths = f ? f.rooms.map((r) => serializePath(r.commands, this.precision)) : [];
    this.roomLabels = f
      ? f.rooms.map((r) => {
          const b = boundsOf(roomPoints(r));
          return { name: r.name, x: b ? (b.minX + b.maxX) / 2 : 0, y: b ? (b.minY + b.maxY) / 2 : 0 };
        })
      : [];
    const room = this.room;
    this.segs = room ? segments(room.commands) : [];
    this.segPaths = this.segs.map(segmentPath);
    this.ctrlLines = room ? controlLines(room.commands) : [];
    this.previewLayout = floorsToJson(this.floors, this.precision);
    this.outputJson = formatLayoutJson(this.previewLayout);
    this.cdr.markForCheck();
  }



  checkpoint(): void {
    this.undoStack.push(JSON.stringify(this.floors));
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack = [];
  }

  undo(): void {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push(JSON.stringify(this.floors));
    this.floors = JSON.parse(prev);
    this.clampSelection();
    this.changed();
  }

  redo(): void {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(JSON.stringify(this.floors));
    this.floors = JSON.parse(next);
    this.clampSelection();
    this.changed();
  }

  private clampSelection(): void {
    this.floorIdx = Math.max(0, Math.min(this.floorIdx, this.floors.length - 1));
    const rooms = this.floor?.rooms.length ?? 0;
    this.roomIdx = Math.max(0, Math.min(this.roomIdx, rooms - 1));
    const cmds = this.room?.commands.length ?? 0;
    if (this.selectedCmd !== null && this.selectedCmd >= cmds) this.selectedCmd = null;
  }

  private showToast(text: string, kind: 'saving' | 'saved' | 'error', hideAfterMs?: number): void {
  clearTimeout(this.toastTimer);
  this.toast = { text, kind };
  this.cdr.markForCheck();
  if (hideAfterMs) {
    this.toastTimer = setTimeout(() => {
      this.toast = null;
      this.cdr.markForCheck();
    }, hideAfterMs);
  }
}



  selectFloor(i: number): void {
    if (i === this.floorIdx) return;
    this.floorIdx = i;
    this.roomIdx = 0;
    this.selectedCmd = null;
    this.rawDraft = null;
    this.changed();
  }

  addFloor(): void {
    const key = prompt('Name for the new floor (e.g. "third")')?.trim();
    if (!key) return;
    if (this.floors.some((f) => f.key === key)) return this.setStatus(`There's already a floor called "${key}"`, true);
    this.checkpoint();
    this.floors.unshift({ key, rooms: [] }); 
    this.floorIdx = 0;
    this.roomIdx = 0;
    this.selectedCmd = null;
    this.changed();
  }

  renameFloor(i: number, input: HTMLInputElement): void {
    const key = input.value.trim();
    const f = this.floors[i];
    if (!key || key === f.key) {
      input.value = f.key;
      return;
    }
    if (this.floors.some((o) => o.key === key)) {
      input.value = f.key;
      return this.setStatus(`There's already a floor called "${key}"`, true);
    }
    this.checkpoint();
    f.key = key;
    this.changed();
  }

  deleteFloor(i: number): void {
    if (!confirm(`Delete the "${this.floors[i].key}" floor and all its rooms?`)) return;
    this.checkpoint();
    this.floors.splice(i, 1);
    this.clampSelection();
    this.changed();
  }

  moveFloor(i: number, dir: -1 | 1): void {
    const j = i + dir;
    if (j < 0 || j >= this.floors.length) return;
    this.checkpoint();
    [this.floors[i], this.floors[j]] = [this.floors[j], this.floors[i]];
    if (this.floorIdx === i) this.floorIdx = j;
    else if (this.floorIdx === j) this.floorIdx = i;
    this.changed();
  }

  selectRoom(i: number): void {
    if (i === this.roomIdx) return;
    this.roomIdx = i;
    this.selectedCmd = null;
    this.rawDraft = null;
    this.changed();
  }

  addRoom(): void {
    if (!this.floor) return this.setStatus('Add a floor first', true);
    this.checkpoint();
    this.floor.rooms.push({ name: `Room ${this.floor.rooms.length + 1}`, commands: [] });
    this.roomIdx = this.floor.rooms.length - 1;
    this.selectedCmd = null;
    this.tool = 'line';
    this.changed();
    this.setStatus('Click on the grid to start drawing the new room');
  }

  deleteRoom(i: number): void {
    const f = this.floor;
    if (!f || !confirm(`Delete "${f.rooms[i].name}"?`)) return;
    this.checkpoint();
    f.rooms.splice(i, 1);
    this.clampSelection();
    this.selectedCmd = null;
    this.changed();
  }

  deleteLayout(): void {
    const target = this.persisted;
    if (!this.canWrite || !target) return;
    const label = `"${target.title}" (event #${target.id})`;
    if (!confirm(`Permanently delete ${label}? This can't be undone.`)) return;
    this.deleting = true;
    this.api.delete(target.id).subscribe({
      next: () => {
        this.deleting = false;
        this.persisted = null;
        this.showToast(`Deleted ${label}`, 'saved', 3000);
        this.refreshList();
      },
      error: (e) => {
        this.deleting = false;
        this.showToast(`Couldn't delete: ${this.errMsg(e)}`, 'error', 6000);
      },
    });
  }

  setCoord(ci: number, pi: number, axis: 0 | 1, value: number | null): void {
    const c = this.room?.commands[ci];
    if (!c || typeof value !== 'number' || !Number.isFinite(value)) return;
    c.pts[pi] = axis === 0 ? [value, c.pts[pi][1]] : [c.pts[pi][0], value];
    this.changed();
  }


  cycleType(ci: number): void {
    const cmds = this.room?.commands;
    if (!cmds || ci === 0) return;
    const c = cmds[ci];
    if (c.type === 'Z') return;
    const end = c.pts[c.pts.length - 1];
    const from = penAfter(cmds.slice(0, ci)) ?? end;
    this.checkpoint();
    if (c.type === 'L') {
      cmds[ci] = { type: 'C', pts: [roundPt(lerp(from, end, 1 / 3)), roundPt(lerp(from, end, 2 / 3)), end] };
    } else if (c.type === 'C') {
      cmds[ci] = { type: 'M', pts: [end] };
    } else {
      cmds[ci] = { type: 'L', pts: [end] };
    }
    this.changed();
  }

  deleteCmd(ci: number): void {
    const cmds = this.room?.commands;
    if (!cmds) return;
    this.checkpoint();
    cmds.splice(ci, 1);
    if (cmds.length && cmds[0].type !== 'M') {
      const end = cmds[0].type === 'Z' ? null : cmds[0].pts[cmds[0].pts.length - 1];
      if (end) cmds[0] = { type: 'M', pts: [end] };
      else cmds.shift();
    }
    this.selectedCmd = null;
    this.changed();
  }



  onRawInput(value: string): void {
    this.rawDraft = value;
    const room = this.room;
    if (!room) return;
    try {
      room.commands = parsePath(value);
      this.rawError = '';
      this.selectedCmd = null;
      this.changed();
    } catch (e) {
      this.rawError = (e as Error).message;
    }
  }

  onRawBlur(): void {
    this.rawDraft = null;
    this.rawError = '';
  }



  setTool(t: Tool): void {
    this.tool = t;
  }

  private toSvg(e: MouseEvent): Point {
    const svg = this.canvasRef.nativeElement;
    const ctm = svg.getScreenCTM();
    if (!ctm) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return [p.x, p.y];
  }

  private snapPt(p: Point): Point {
    if (!this.snap) return roundPt(p, this.precision);
    const g = this.gridSize > 0 ? this.gridSize : 1;
    return [Math.round(p[0] / g) * g, Math.round(p[1] / g) * g];
  }

  updateUnit(): void {
    const el = this.canvasRef?.nativeElement;
    if (!el?.clientWidth || !el.clientHeight) return;
    this.unit = 1 / Math.min(el.clientWidth / this.view.w, el.clientHeight / this.view.h);
  }

  fitView(): void {
    const pts = this.floor?.rooms.flatMap(roomPoints) ?? [];
    const b = boundsOf(pts) ?? { minX: -300, minY: -200, maxX: 300, maxY: 200 };
    const pad = Math.max(40, (b.maxX - b.minX) * 0.08);
    this.view = {
      x: b.minX - pad,
      y: b.minY - pad,
      w: b.maxX - b.minX + pad * 2,
      h: b.maxY - b.minY + pad * 2,
    };
    this.updateUnit();
  }

  onWheel(e: WheelEvent): void {
    e.preventDefault();
    const [px, py] = this.toSvg(e);
    const f = e.deltaY > 0 ? 1.12 : 1 / 1.12;
    const v = this.view;
    this.view = { x: px - (px - v.x) * f, y: py - (py - v.y) * f, w: v.w * f, h: v.h * f };
    this.updateUnit();
  }

  onCanvasDown(e: PointerEvent): void {
    if (e.button === 1 || (e.button === 0 && (this.tool === 'select' || this.tool === 'door' || e.altKey))) {
      this.pan = { sx: e.clientX, sy: e.clientY, vx: this.view.x, vy: this.view.y };
      this.canvasRef.nativeElement.setPointerCapture(e.pointerId);
      if (this.tool === 'select') this.selectedCmd = null;
      return;
    }
    if (e.button !== 0) return;
    this.addPoint(this.snapPt(this.toSvg(e)));
  }

  private addPoint(p: Point): void {
    const room = this.room;
    if (!room) return this.setStatus('Add a room first', true);
    const cmds = room.commands;
    const last = penAfter(cmds);
    this.checkpoint();
    if (!last || this.tool === 'gap') {
      cmds.push({ type: 'M', pts: [p] });
    } else if (this.tool === 'line') {
      cmds.push({ type: 'L', pts: [p] });
    } else {
      const dx = p[0] - last[0];
      const dy = p[1] - last[1];
      const n: Point = [-dy * 0.25, dx * 0.25];
      const c1 = lerp(last, p, 1 / 3);
      const c2 = lerp(last, p, 2 / 3);
      cmds.push({
        type: 'C',
        pts: [roundPt([c1[0] + n[0], c1[1] + n[1]], this.precision), roundPt([c2[0] + n[0], c2[1] + n[1]], this.precision), p],
      });
    }
    this.selectedCmd = cmds.length - 1;
    this.changed();
  }

  onRoomDown(e: PointerEvent, ri: number): void {
    if (this.tool === 'select' && ri !== this.roomIdx) {
      e.stopPropagation();
      this.selectRoom(ri);
    }
  }

  onSegmentDown(e: PointerEvent, si: number): void {
    if (this.tool !== 'door' || e.button !== 0) return;
    e.stopPropagation();
    const room = this.room;
    const seg = this.segs[si];
    if (!room || !seg) return;
    try {
      const commands = cutDoor(room.commands, seg, this.toSvg(e), this.doorWidth, this.precision);
      this.checkpoint();
      room.commands = commands;
      this.selectedCmd = null;
      this.changed();
      this.setStatus(`Added a ${this.doorWidth} wide door to ${room.name}. Remember to cut the matching door in the room on the other side.`);
    } catch (err) {
      this.setStatus((err as Error).message, true);
    }
  }

  onSegmentDblClick(e: MouseEvent, si: number): void {
    if (this.tool !== 'select') return;
    e.stopPropagation();
    const room = this.room;
    const seg = this.segs[si];
    if (!room || !seg) return;
    try {
      const repl = splitCommands(seg, this.toSvg(e), this.precision);
      this.checkpoint();
      room.commands.splice(seg.cmdIndex, 1, ...repl);
      this.selectedCmd = seg.cmdIndex;
      this.changed();
    } catch (err) {
      this.setStatus((err as Error).message, true);
    }
  }

  onHandleDown(e: PointerEvent, ci: number, pi: number): void {
    if (e.button !== 0) return;
    e.stopPropagation();
    const f = this.floor;
    const room = this.room;
    if (!f || !room) return;
    this.selectedCmd = ci;

    const refs: PointRef[] = [{ room: this.roomIdx, cmd: ci, pt: pi }];
    if (this.linkShared) {
      const [tx, ty] = room.commands[ci].pts[pi];
      f.rooms.forEach((r, ri) =>
        r.commands.forEach((c, cj) =>
          c.pts.forEach((p, pj) => {
            const same = ri === this.roomIdx && cj === ci && pj === pi;
            if (!same && Math.abs(p[0] - tx) < 1e-6 && Math.abs(p[1] - ty) < 1e-6) {
              refs.push({ room: ri, cmd: cj, pt: pj });
            }
          })
        )
      );
    }
    this.checkpoint();
    this.drag = { refs, moved: false };
    this.canvasRef.nativeElement.setPointerCapture(e.pointerId);
  }

  onPointerMove(e: PointerEvent): void {
    if (this.drag && this.floor) {
      const p = this.snapPt(this.toSvg(e));
      for (const r of this.drag.refs) {
        const pts = this.floor.rooms[r.room].commands[r.cmd].pts;
        if (pts[r.pt][0] !== p[0] || pts[r.pt][1] !== p[1]) {
          pts[r.pt] = [...p] as Point;
          this.drag.moved = true;
        }
      }
      if (this.drag.moved) this.changed();
    } else if (this.pan) {
      this.view = {
        ...this.view,
        x: this.pan.vx - (e.clientX - this.pan.sx) * this.unit,
        y: this.pan.vy - (e.clientY - this.pan.sy) * this.unit,
      };
    }
  }

  onPointerUp(e: PointerEvent): void {
    if (this.drag && !this.drag.moved) this.undoStack.pop(); 
    this.drag = null;
    this.pan = null;
    const svg = this.canvasRef.nativeElement;
    if (svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId);
  }

  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const key = e.key.toLowerCase();
    const mod = e.ctrlKey || e.metaKey;
    if (mod && key === 'z') {
      e.preventDefault();
      e.shiftKey ? this.redo() : this.undo();
      return;
    }
    if (mod && key === 'y') {
      e.preventDefault();
      this.redo();
      return;
    }
    if (mod) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedCmd !== null) {
      e.preventDefault();
      this.deleteCmd(this.selectedCmd);
      return;
    }
    const tool = this.tools.find((t) => t.key.toLowerCase() === key);
    if (tool) this.tool = tool.id;
    else if (e.key === 'Escape') {
      this.tool = 'select';
      this.selectedCmd = null;
    } else if (key === 'f') this.fitView();
  }


  private loadJson(json: unknown, source: 'sample' | 'import' | 'saved'): boolean {
    let floors: Floor[];
    try {
      const parsed = jsonToFloors(json);
      const errors = parsed.errors;
      if (errors.length) {
        const more = errors.length > 3 ? ` (+${errors.length - 3} more)` : '';
        throw new Error(errors.slice(0, 3).join('; ') + more);
      }
      floors = parsed.floors;
    } catch (e) {
      this.setStatus(`Couldn't load layout: ${(e as Error).message}`, true);
      return false;
    }

    // Do not alter the drawing or either history stack until every room is valid.
    if (source === 'import') this.checkpoint();
    this.floors = floors;
    this.floorIdx = Math.max(0, floors.length - 1);
    this.roomIdx = 0;
    this.selectedCmd = null;
    this.rawDraft = null;
    this.changed();
    if (this.canvasRef) this.fitView();
    return true;
  }

  applyImport(): void {
    this.importError = '';
    let text = this.importText.trim().replace(/::jsonb\s*,?$/i, '').trim();
    if (text.startsWith("'") && text.endsWith("'")) text = text.slice(1, -1).replace(/''/g, "'");
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (e) {
      this.importError = `That isn't valid JSON: ${(e as Error).message}`;
      return this.setStatus(this.importError, true);
    }
    if (this.loadJson(json, 'import')) {
      this.importOpen = false;
      this.importText = '';
      this.setStatus('Layout imported');
    } else {
      this.importError = this.status;
    }
  }

  async copy(kind: 'json' | 'sql'): Promise<void> {
    const text = kind === 'json' ? this.outputJson : `'${this.outputJson.replace(/'/g, "''")}'::jsonb`;
    try {
      await navigator.clipboard.writeText(text);
      this.setStatus(kind === 'json' ? 'Copied JSON' : 'Copied SQL value');
    } catch {
      this.setStatus("Couldn't access the clipboard – select the text and copy it manually", true);
    }
  }


  refreshList(): void {
    this.listRequest?.unsubscribe();
    this.listRequest = this.api.list().subscribe({
      next: (rows) => {
        this.layouts = rows;
        this.apiOnline = true;
        this.cdr.markForCheck();
      },
      error: () => {
        this.apiOnline = false;
        this.setStatus("Couldn't reach /api/layouts – editing offline. Copy the JSON to save your work.", true);
      },
    });
  }

  loadLayout(id: number | null): void {
    if (this.writing) return;
    if (id === null) {
      this.pendingLoad = null;
      this.persisted = null;
      this.setStatus('New layout');
      return;
    }

    // Compare request identity, not just IDs: the user can select A → B → A.
    const request = { id };
    this.pendingLoad = request;
    // Record the pending ngModel value even if a fast failure precedes the next render.
    // Otherwise Angular sees an unchanged binding and leaves the failed option selected.
    this.cdr.detectChanges();
    this.api.get(id).subscribe({
      next: (rec: LayoutRecord) => {
        if (this.pendingLoad !== request) return;
        this.pendingLoad = null;
        if (rec?.id !== id || typeof rec.title !== 'string') {
          this.setStatus("Couldn't load layout: unexpected event record", true);
          return;
        }
        if (!this.loadJson(rec.layout, 'saved')) return;
        this.persisted = { id, title: rec.title };
        this.title = rec.title;
        this.date = this.toDateInputValue(rec);
        this.undoStack = [];
        this.redoStack = [];
        this.setStatus(`Loaded "${rec.title}"`);
      },
      error: (e) => {
        if (this.pendingLoad !== request) return;
        this.pendingLoad = null;
        this.setStatus(`Couldn't load layout: ${this.errMsg(e)}`, true);
      },
    });
  }

  save(): void {
    if (!this.canWrite) return;
    if (!this.title.trim()) return this.setStatus('Give the layout a title before saving', true);
    const target = this.persisted;
    const input = { title: this.title.trim(), date: this.date, layout: floorsToJson(this.floors, this.precision) };
    this.saving = true;
    this.showToast(target ? `Saving "${target.title}" (event #${target.id})…` : 'Saving new event…', 'saving');
    const req = target ? this.api.update(target.id, input) : this.api.create(input);
    req.subscribe({
      next: (rec) => {
        this.saving = false;
        if (!Number.isInteger(rec?.id) || rec.id <= 0 || (target && rec.id !== target.id) || typeof rec.title !== 'string') {
          this.showToast("Couldn't confirm save: unexpected event record", 'error', 6000);
          return;
        }
        this.persisted = { id: rec.id, title: rec.title };
        this.showToast(`Saved "${rec.title}" (event #${rec.id})`, 'saved', 3000);
        this.refreshList();
      },
      error: (e) => {
        this.saving = false;
        this.showToast(`Couldn't save: ${this.errMsg(e)}`, 'error', 6000);
      },
    });
  }

  private toDateInputValue(rec: Pick<LayoutSummary, 'date' | 'start_time'>): string {
    if (rec.start_time) {
      const ms = Date.parse(rec.start_time);
      if (!Number.isNaN(ms)) return new Date(ms).toISOString().slice(0, 10);
    }
    const raw = String(rec.date ?? '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const ms = Date.parse(raw);
    return Number.isNaN(ms) ? '' : new Date(ms).toISOString().slice(0, 10);
  }

  formatLayoutDate(rec: Pick<LayoutSummary, 'date' | 'start_time'>): string {
    return this.toDateInputValue(rec) || String(rec.date ?? '');
  }

  private errMsg(e: any): string {
    return e?.error?.error ?? e?.message ?? 'unknown error';
  }

  setStatus(msg: string, isError = false): void {
    this.status = msg;
    this.statusIsError = isError;
    this.cdr.markForCheck();
    clearTimeout(this.statusTimer);
    this.statusTimer = setTimeout(() => {
      this.status = '';
      this.cdr.markForCheck();
    }, isError ? 8000 : 4000);
  }
}
