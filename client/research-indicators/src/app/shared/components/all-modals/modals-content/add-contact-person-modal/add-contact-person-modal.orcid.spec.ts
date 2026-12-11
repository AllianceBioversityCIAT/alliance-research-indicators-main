import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { AddContactPersonModalComponent } from './add-contact-person-modal.component';
import { AllModalsService } from '@shared/services/cache/all-modals.service';
import { CacheService } from '@shared/services/cache/cache.service';
import { GetUserStaffService } from '@shared/services/control-list/get-user-staff.service';

// 2026: a person with an ORCID in Agresso (alliance_user_staff.orcidId) shows it in a disabled field;
// a person without one gets the field enabled to type it, optional.
describe('AddContactPersonModalComponent — ORCID (OICR Details 2026)', () => {
  let fixture: ComponentFixture<AddContactPersonModalComponent>;
  let component: AddContactPersonModalComponent;
  let cache: CacheService;
  const isOpen = signal(false);
  const staff = [
    { carnet: 'C1', user_id: 'C1', first_name: 'ana', last_name: 'diaz', email: 'a@cgiar.org', orcidId: '0000-0002-1825-0097' },
    { carnet: 'C2', user_id: 'C2', first_name: 'luis', last_name: 'paz', email: 'l@cgiar.org', orcidId: null },
    { carnet: 'C3', user_id: 'C3', first_name: 'eva', last_name: 'ruiz', email: 'e@cgiar.org', orcidId: '  ' }
  ];

  const orcidInput = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('[data-testid="contact-orcid"] input');
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const pick = async (id: string | null) => {
    component.body.update(b => ({ ...b, contact_person_id: id as unknown as number }));
    await settle();
  };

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

  it('2025: no ORCID field, even for a person who has one in Agresso', async () => {
    cache.currentMetadata.set({ report_year: 2025 });
    await pick('C1');
    expect(component.showOrcid()).toBe(false);
    expect(orcidInput()).toBeNull();
    expect(text()).not.toContain('Taken from Agresso.');
  });

  it('transition 2025 → 2026: the field appears, disabled with the Agresso ORCID of the selected person', async () => {
    cache.currentMetadata.set({ report_year: 2025 });
    await pick('C1');
    expect(orcidInput()).toBeNull();

    cache.currentMetadata.set({ report_year: 2026 });
    await settle();
    expect(orcidInput()?.disabled).toBe(true);
    expect(orcidInput()?.value).toBe('0000-0002-1825-0097');
    expect(component.getBodyData().orcid).toBe('0000-0002-1825-0097');
    expect(text()).toContain('Taken from Agresso.');
  });

  it.each(['C2', 'C3'])('2026: %s has no ORCID in Agresso, so the field is enabled, empty and optional', async id => {
    cache.currentMetadata.set({ report_year: 2026 });
    await pick(id);
    expect(orcidInput()?.disabled).toBe(false);
    expect(orcidInput()?.value).toBe('');
    expect(component.getBodyData().orcid).toBe('');
    expect(text()).toContain('Optional. This person has no ORCID in Agresso; you can add it here. It is saved for this result only, not in Agresso.');
  });

  it('2026: a typed ORCID is carried to confirm, and changing person never keeps it', async () => {
    cache.currentMetadata.set({ report_year: 2026 });
    await pick('C2');
    component.body.update(b => ({ ...b, orcid: '0000-0001-5109-3700' }));
    await settle();
    expect(component.getBodyData().orcid).toBe('0000-0001-5109-3700');

    await pick('C3');
    expect(component.getBodyData().orcid).toBe('');

    await pick('C1');
    expect(component.getBodyData().orcid).toBe('0000-0002-1825-0097');
    expect(orcidInput()?.disabled).toBe(true);

    await pick('C2');
    expect(component.getBodyData().orcid).toBe('');
    expect(orcidInput()?.disabled).toBe(false);
  });

  it('clears the selection and the ORCID when the modal closes', async () => {
    cache.currentMetadata.set({ report_year: 2026 });
    isOpen.set(true);
    await settle();
    component.body.set({ contact_person_id: 'C2' as unknown as number, role_id: 2, orcid: '0000-0001-5109-3700' });
    isOpen.set(false);
    await settle();
    expect(component.getBodyData()).toEqual({ contact_person_id: null, role_id: null, orcid: '' });
  });
});
