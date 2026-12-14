import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Editor } from './editor';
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
  it('opens the sample layout when there are no saved layouts', async () => {
    await TestBed.configureTestingModule({
      imports: [Editor],
      providers: [provideHttpClientTesting()],
    }).overrideComponent(Editor, {
      remove: { imports: [LayoutPreviewComponent] },
      add: { imports: [PreviewStub] },
    }).compileComponents();

    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(Editor);
    fixture.detectChanges();
    http.expectOne({ method: 'GET', url: '/api/layouts' }).flush([]);
    await fixture.whenStable();

    expect(fixture.componentInstance.floor).toBeDefined();
    expect(fixture.componentInstance.room).toBeDefined();
    http.verify();
  });
});
