import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { AddContactPersonModalComponent } from './add-contact-person-modal.component';
import { AllModalsService } from '@shared/services/cache/all-modals.service';
import { CacheService } from '@shared/services/cache/cache.service';
import { GetUserStaffService } from '@shared/services/control-list/get-user-staff.service';

// The ORCID comes from the person's staff record (Agresso, alliance_user_staff.orcidId): the modal shows it, nobody types it.
describe('AddContactPersonModalComponent — ORCID from the staff record (OICR Details 2026)', () => {
  let fixture: ComponentFixture<AddContactPersonModalComponent>;
  let component: AddContactPersonModalComponent;
  let cache: CacheService;
  const isOpen = signal(false);
  const staff = [
    { carnet: 'C1', user_id: 'C1', first_name: 'ana', last_name: 'diaz', email: 'a@cgiar.org', orcidId: '0000-0002-1825-0097' },
    { carnet: 'C2', user_id: 'C2', first_name: 'luis', last_name: 'paz', email: 'l@cgiar.org', orcidId: null }
  ];

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const selectedOrcid = () => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="contact-selected-orcid"]')?.textContent?.trim();

  beforeEach(async () => {
    isOpen.set(false);
    await TestBed.configureTestingModule({
      imports: [AddContactPersonModalComponent, HttpClientTestingModule],
      providers: [
        {
          provide: AllModalsService,
          useValue: {
            setContactPersonModalData: jest.fn(),
            addContactPersonConfirm: jest.fn(),
            toggleModal: jest.fn(),
            isModalOpen: jest.fn(() => ({ isOpen: isOpen() }))
          }
        },
        { provide: GetUserStaffService, useValue: { list: signal(staff), loading: signal(false), isOpenSearch: signal(false) } }
      ]
    }).compileComponents();

    cache = TestBed.inject(CacheService);
    fixture = TestBed.createComponent(AddContactPersonModalComponent);
    component = fixture.componentInstance;
  });

  it('has no ORCID text input in any year: the form data carries only the person and the role', () => {
    for (const year of [2025, 2026]) {
      cache.currentMetadata.set({ report_year: year });
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).querySelector('app-input')).toBeNull();
      expect(Object.keys(component.getBodyData()).sort()).toEqual(['contact_person_id', 'role_id']);
    }
  });

  // p-select writes its ngModel asynchronously: settle before reading the selected template.
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('transition 2025 → 2026: the selected person shows the ORCID of their staff record only once the year is 2026', async () => {
    cache.currentMetadata.set({ report_year: 2025 });
    component.body.set({ contact_person_id: 'C1' as unknown as number, role_id: null });
    await settle();
    expect(component.showOrcid()).toBe(false);
    expect(selectedOrcid()).toBeUndefined();
    expect(text()).not.toContain('ORCID');

    cache.currentMetadata.set({ report_year: 2026 });
    await settle();
    expect(component.showOrcid()).toBe(true);
    expect(selectedOrcid()).toBe('ORCID: 0000-0002-1825-0097');
  });

  it('2026: a person without an ORCID in Agresso reads Not registered', async () => {
    cache.currentMetadata.set({ report_year: 2026 });
    component.body.set({ contact_person_id: 'C2' as unknown as number, role_id: null });
    await settle();
    expect(selectedOrcid()).toBe('ORCID: Not registered');
  });

  it('clears the selection when the modal closes', () => {
    isOpen.set(true);
    fixture.detectChanges();
    component.body.set({ contact_person_id: 'C1' as unknown as number, role_id: 2 });
    isOpen.set(false);
    fixture.detectChanges();
    expect(component.getBodyData()).toEqual({ contact_person_id: null, role_id: null });
  });
});
