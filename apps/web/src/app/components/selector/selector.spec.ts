import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Selector } from './selector';

describe('Selector', () => {
  let component: Selector;
  let fixture: ComponentFixture<Selector>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Selector],
    }).compileComponents();

    fixture = TestBed.createComponent(Selector);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('M25: supports keyboard navigation with accessible tab buttons', () => {
    const selected: string[] = [];
    fixture.componentRef.setInput('items', ['Ground', 'First', 'Second']);
    fixture.componentRef.setInput('onSelect', (item: string) => selected.push(item));
    fixture.detectChanges();

    const buttons: NodeListOf<HTMLButtonElement> = fixture.nativeElement.querySelectorAll('button[role="tab"]');
    expect(buttons.length).toBe(3);
    expect(buttons[0].getAttribute('aria-selected')).toBe('true');

    buttons[0].focus();
    buttons[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(component.selected()).toBe('First');
    expect(selected).toEqual(['First']);
    expect(buttons[1].getAttribute('aria-selected')).toBe('true');

    buttons[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    fixture.detectChanges();
    expect(component.selected()).toBe('Second');

    buttons[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    fixture.detectChanges();
    expect(component.selected()).toBe('Ground');
  });
});
