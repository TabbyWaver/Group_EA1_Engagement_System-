import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Lost } from './lost';

describe('Lost', () => {
  let component: Lost;
  let fixture: ComponentFixture<Lost>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Lost],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(Lost);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
