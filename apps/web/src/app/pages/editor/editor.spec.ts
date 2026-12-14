import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Editor } from './editor';
import type { LayoutRecord } from './layout-api.service';
import { LayoutPreviewComponent } from './layout-preview.component';
import { LayoutJson, Point, parsePath, segments } from './path-utils';

// jsdom has no WebGL context. Keep the editor's real template and input bindings.
@Component({ selector: 'app-layout-preview', template: '' })
class PreviewStub {
  layout = input<LayoutJson>();
  floorKey = input<string | null>();
  highlightRoom = input<string | null>();
}

describe('Editor', () => {
  const first: LayoutRecord = {
    id: 11, title: 'Open Day', date: '2026-11-01',
    layout: { ground: [{ name: 'Hall', svgpath: 'M 0 0 L 10 0 Z' }] },
  };
  const second: LayoutRecord = {
    id: 22, title: 'Careers Fair', date: '2026-12-01',
    layout: { upper: [{ name: 'Studio', svgpath: 'M 5 5 L 20 5 Z' }] },
  };

  let http: HttpTestingController;
  let fixture: ComponentFixture<Editor>;
  let editor: Editor;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Editor],
      providers: [provideHttpClientTesting()],
    }).overrideComponent(Editor, {
      remove: { imports: [LayoutPreviewComponent] },
      add: { imports: [PreviewStub] },
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Editor);
    editor = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    http.verify();
  });

  function list(records = [first, second]) {
    http.expectOne({ method: 'GET', url: '/api/layouts' }).flush(records);
  }

  function request(id: number) {
    editor.loadLayout(id);
    return http.expectOne({ method: 'GET', url: `/api/layouts/${id}` });
  }

  it('opens the sample layout when there are no saved layouts', async () => {
    list([]);
    await fixture.whenStable();

    expect(editor.floor).toBeDefined();
    expect(editor.room).toBeDefined();
  });

  it('restores the saved selection and keeps edits and the save target after a failed load', async () => {
    list();
    request(first.id).flush(first);
    editor.addRoom();
    const drawing = editor.outputJson;
    await fixture.whenStable();

    const select: HTMLSelectElement = fixture.nativeElement.querySelector('[aria-label="Saved layouts"]');
    select.selectedIndex = 2;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    http.expectOne('/api/layouts/22').flush({}, { status: 404, statusText: 'Not found' });
    await fixture.whenStable();

    expect(editor.layoutId).toBe(first.id);
    expect(select.selectedOptions[0].textContent).toContain(first.title);
    expect(editor.title).toBe(first.title);
    expect(editor.date).toBe(first.date);
    expect(editor.outputJson).toBe(drawing);
    expect(editor.canUndo).toBe(true);
    expect(editor.statusIsError).toBe(true);
    editor.save();
    const update = http.expectOne({ method: 'PUT', url: '/api/layouts/11' });
    expect(update.request.body.layout).toEqual(JSON.parse(drawing));
    update.flush(first);
    list();
  });

  it('ignores an older success after a newer drawing has been loaded and edited', () => {
    list();
    const older = request(first.id);
    request(second.id).flush(second);
    editor.addRoom();
    const drawing = editor.outputJson;
    older.flush(first);

    expect(editor.layoutId).toBe(second.id);
    expect(editor.title).toBe(second.title);
    expect(editor.date).toBe(second.date);
    expect(editor.outputJson).toBe(drawing);
    expect(editor.canUndo).toBe(true);
  });

  it('restores New layout if the first load fails before the next render', async () => {
    list();
    await fixture.whenStable();
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('[aria-label="Saved layouts"]');
    select.selectedIndex = 1;
    select.dispatchEvent(new Event('change'));
    http.expectOne('/api/layouts/11').flush({}, { status: 404, statusText: 'Not found' });
    await fixture.whenStable();
    expect(select.selectedIndex).toBe(0);
    expect(editor.layoutId).toBeNull();
    expect(editor.title).toBe('New Event');
  });

  it('ignores a stale error even when the same ID has been requested again', () => {
    list();
    const older = request(first.id);
    request(first.id).flush(first);
    older.flush({}, { status: 500, statusText: 'Failed' });
    expect(editor.statusIsError).toBe(false);
    expect(editor.status).toContain(first.title);
  });

  it('blocks save and delete from the UI and the handlers until the latest load resolves', async () => {
    list();
    request(first.id).flush(first);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const older = request(second.id);
    const latest = request(first.id);
    older.flush(second);
    fixture.detectChanges();
    await fixture.whenStable();
    const buttons: NodeListOf<HTMLButtonElement> = fixture.nativeElement.querySelectorAll('.record button');
    expect(Array.from(buttons, b => b.disabled)).toEqual([true, true]);
    editor.save();
    editor.deleteLayout();
    expect(confirm).not.toHaveBeenCalled();
    http.expectNone(req => req.method !== 'GET');

    latest.flush(first);
    await fixture.whenStable();
    expect(Array.from(buttons, b => b.disabled)).toEqual([false, false]);
  });

  it('keeps New layout detached from late responses and creates a new record', () => {
    list();
    request(first.id).flush(first);
    const pending = request(second.id);
    editor.loadLayout(null);
    pending.flush(second);
    expect(editor.layoutId).toBeNull();
    expect(editor.room?.name).toBe('Hall');

    editor.title = 'Copy';
    editor.save();
    const create = http.expectOne({ method: 'POST', url: '/api/layouts' });
    const copy = { ...first, id: 33, title: 'Copy' };
    create.flush(copy);
    list([copy, first, second]);
    expect(editor.layoutId).toBe(copy.id);
  });

  it('does not adopt a mismatched ID or a drawing that failed to parse', () => {
    list();
    request(first.id).flush(first);
    editor.addRoom();
    const drawing = editor.outputJson;
    for (const invalid of [
      { ...second, id: 99 },
      { ...second, layout: null },
      { ...second, layout: { upper: [{ name: 'Studio', svgpath: 'M 1' }] } },
    ]) {
      request(second.id).flush(invalid);
      expect(editor.layoutId).toBe(first.id);
      expect(editor.title).toBe(first.title);
      expect(editor.outputJson).toBe(drawing);
      expect(editor.canUndo).toBe(true);
      expect(editor.statusIsError).toBe(true);
    }
  });

  it('confirms deletion with the persisted title and ID, not an unsaved rename', () => {
    list();
    request(first.id).flush(first);
    editor.title = second.title;
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    editor.deleteLayout();
    expect(confirm.mock.calls[0][0]).toContain(first.title);
    expect(confirm.mock.calls[0][0]).toContain(String(first.id));
    expect(confirm.mock.calls[0][0]).not.toContain(second.title);
    http.expectNone(req => req.method === 'DELETE');

    editor.deleteLayout();
    const deletion = http.expectOne({ method: 'DELETE', url: '/api/layouts/11' });
    editor.loadLayout(second.id);
    editor.save();
    editor.deleteLayout();
    http.expectNone(() => true);
    deletion.flush(null, { status: 204, statusText: 'No Content' });
    list([second]);
    expect(editor.layoutId).toBeNull();
  });

  it('keeps the save target fixed and confirms the returned name, not later edits', () => {
    list();
    request(first.id).flush(first);
    editor.title = 'Renamed';
    editor.save();
    const update = http.expectOne({ method: 'PUT', url: '/api/layouts/11' });
    editor.title = 'Unsaved draft';
    editor.loadLayout(second.id);
    editor.save();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    editor.deleteLayout();
    expect(confirm).not.toHaveBeenCalled();
    http.expectNone(() => true);
    const saved = { ...first, title: 'Renamed' };
    update.flush(saved);
    list([saved, second]);
    expect(editor.toast?.text).toContain(saved.title);
    expect(editor.toast?.text).toContain(String(saved.id));
    expect(editor.title).toBe('Unsaved draft');
    editor.deleteLayout();
    expect(confirm.mock.calls[0][0]).toContain(saved.title);
  });

  it('retains the persisted target after an unconfirmed save or failed delete', () => {
    list();
    request(first.id).flush(first);
    editor.title = 'Draft';
    editor.save();
    http.expectOne({ method: 'PUT', url: '/api/layouts/11' }).flush(second);
    expect(editor.toast?.kind).toBe('error');
    expect(editor.layoutId).toBe(first.id);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    editor.deleteLayout();
    expect(confirm.mock.calls[0][0]).toContain(first.title);
    http.expectOne({ method: 'DELETE', url: '/api/layouts/11' })
      .flush({}, { status: 409, statusText: 'Conflict' });
    expect(editor.layoutId).toBe(first.id);
    expect(editor.canWrite).toBe(true);
  });

  it('keeps imports and undo/redo on the loaded event and clears history on a new load', () => {
    list();
    request(first.id).flush(first);
    const original = editor.outputJson;
    editor.importText = JSON.stringify(second.layout);
    editor.applyImport();
    expect(JSON.parse(editor.outputJson)).toEqual(second.layout);
    editor.undo();
    expect(editor.outputJson).toBe(original);
    editor.redo();
    expect(JSON.parse(editor.outputJson)).toEqual(second.layout);
    expect(editor.layoutId).toBe(first.id);
    request(second.id).flush(second);
    expect(editor.canUndo).toBe(false);
    expect(editor.canRedo).toBe(false);
  });

  describe('doorways', () => {
    // Main Stage Arena and Entrance Hall from the local seed layout.
    const arena = 'M -500 -500 L 100 -500 L 100 0 L -500 0 Z';
    const hall = 'M -300 -200 L -50 -200 C 0 -140 -100 -60 -50 0 L -300 0 Z';

    function cut(path: string, wall: number, click: Point) {
      list([]);
      editor.onRawInput(path);
      editor.onRawBlur();
      editor.setTool('door');
      editor['toSvg'] = () => click;
      editor.onSegmentDown(new PointerEvent('pointerdown', { button: 0 }), wall);
      expect(editor.statusIsError).toBe(false);
      return editor.previewLayout[editor.floor!.key][editor.roomIdx].svgpath;
    }

    it('keeps the original closing wall after cutting a straight wall, including undo/redo', () => {
      const result = cut(arena, 0, [-200, -500]);
      expect(result).toBe('M -500 -500 L -225 -500 M -175 -500 L 100 -500 L 100 0 L -500 0 L -500 -500');
      editor.undo();
      expect(editor.rawValue).toBe(arena);
      expect(editor.canUndo).toBe(false);
      editor.redo();
      expect(editor.rawValue).toBe(result);
    });

    it('preserves both cubic pieces and the room boundary when cutting a curved wall', () => {
      const walls = segments(parsePath(cut(hall, 1, [-50, -100])));
      expect(walls.map(w => w.kind)).toEqual(['L', 'C', 'C', 'L', 'L']);
      expect(walls[1].from).toEqual([-50, -200]);
      expect(walls[2].pts[2]).toEqual([-50, 0]);
      expect(walls[4]).toMatchObject({ from: [-300, 0], pts: [[-300, -200]] });
    });

    it('can cut the closing wall itself without bridging the gap', () => {
      expect(cut(arena, 3, [-500, -250])).toBe(
        'M -500 -500 L 100 -500 L 100 0 L -500 0 L -500 -225 M -500 -275 L -500 -500'
      );
    });

    it('only expands the affected subpath closure', () => {
      const path = 'M 0 0 L 100 0 L 100 100 Z M 200 0 L 300 0 L 300 100 Z';
      expect(cut(path, 3, [250, 0])).toBe(
        'M 0 0 L 100 0 L 100 100 Z M 200 0 L 225 0 M 275 0 L 300 0 L 300 100 L 200 0'
      );
    });
  });

  it('rejects the entire import on an unsupported command and preserves the draft and history', () => {
    list();
    request(first.id).flush(first);
    editor.title = 'Draft title';
    editor.addRoom();
    editor.addRoom();
    editor.undo();
    const drawing = editor.outputJson;
    const input = JSON.stringify({
      ...second.layout,
      lower: [{ name: 'Lounge', svgpath: 'M 0 0 Q 30 10 40 50' }],
    });
    editor.importOpen = true;
    editor.importText = input;
    editor.applyImport();
    fixture.detectChanges();

    expect(editor.outputJson).toBe(drawing);
    expect(editor.layoutId).toBe(first.id);
    expect(editor.title).toBe('Draft title');
    expect(editor.date).toBe(first.date);
    expect(editor.roomIdx).toBe(1);
    expect(editor.importOpen).toBe(true);
    expect(editor.importText).toBe(input);
    expect(editor.statusIsError).toBe(true);
    expect(fixture.nativeElement.querySelector('.dialog [role="alert"]')?.textContent)
      .toMatch(/lower.*Lounge.*Q/);
    editor.redo();
    expect(editor.floor?.rooms).toHaveLength(3);
    editor.undo();
    editor.undo();
    expect(JSON.parse(editor.outputJson)).toEqual(first.layout);
  });

  it.each([
    { ground: 'not an array' },
    { ground: [null] },
    { ground: [{ name: 'Hall' }] },
    { ground: [{ name: 'Hall', svgpath: [] }] },
    { ground: [{ name: 'Hall', svgpath: 'M 0 0 C 1 2' }] },
  ])('rejects malformed layout %j before checkpointing', layout => {
    list([]);
    const original = editor.outputJson;
    editor.importText = JSON.stringify(layout);
    editor.applyImport();
    expect(editor.statusIsError).toBe(true);
    expect(editor.outputJson).toBe(original);
    expect(editor.canUndo).toBe(false);
  });

  it('imports quoted SQL JSONB, compact relative paths and intentionally empty rooms', () => {
    list([]);
    editor.importText = `'{"ground":[{"name":"Sam''s","svgpath":"m1,2h3v4l-3,0z"},{"name":"Draft","svgpath":""}]}'::jsonb,`;
    editor.applyImport();
    expect(editor.statusIsError).toBe(false);
    expect(editor.previewLayout['ground']).toEqual([
      { name: "Sam's", svgpath: 'M 1 2 L 4 2 L 4 6 L 1 6 Z' },
      { name: 'Draft', svgpath: '' },
    ]);
  });

  it('derives a valid YYYY-MM-DD date input and dropdown label from structured start_time', async () => {
    const seeded: LayoutRecord = {
      id: 1,
      title: 'Product Demo Day',
      date: 'Saturday 14 November 2026',
      start_time: '2026-11-14T08:30:00.000Z',
      end_time: '2026-11-14T17:00:00.000Z',
      layout: first.layout,
    } as LayoutRecord;
    list([seeded]);
    await fixture.whenStable();
    fixture.detectChanges();

    const optionText = fixture.nativeElement.querySelectorAll('[aria-label="Saved layouts"] option')[1]?.textContent ?? '';
    expect(optionText).toContain('2026-11-14');
    expect(optionText).not.toContain('Saturday 1');

    request(seeded.id).flush(seeded);
    await fixture.whenStable();
    expect(editor.date).toBe('2026-11-14');
  });
});
