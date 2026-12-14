import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Editor } from './editor';
import type { LayoutRecord } from './layout-api.service';
import { LayoutPreviewComponent } from './layout-preview.component';
import type { LayoutJson } from './path-utils';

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
});
