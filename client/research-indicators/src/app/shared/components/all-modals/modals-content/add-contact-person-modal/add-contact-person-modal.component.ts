import { Component, Pipe, PipeTransform, computed, effect, inject, signal, untracked, WritableSignal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CacheService } from '@shared/services/cache/cache.service';
import { SelectComponent } from '@shared/components/custom-fields/select/select.component';
import { InputComponent } from '@shared/components/custom-fields/input/input.component';
import { GetUserStaffService } from '@shared/services/control-list/get-user-staff.service';
import { AllModalsService } from '@shared/services/cache/all-modals.service';
import { ContactPersonFormData } from '@shared/interfaces/contact-person.interface';

@Pipe({
  name: 'properCase',
  standalone: true
})
export class ProperCasePipe implements PipeTransform {
  transform(value?: string | null): string {
    if (!value) return '';
    const lower = String(value).toLowerCase().trim();
    return lower
      .split(/\s+/)
      .map(part => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
      .join(' ');
  }
}

@Component({
  selector: 'app-add-contact-person-modal',
  standalone: true,
  imports: [FormsModule, SelectComponent, InputComponent, ProperCasePipe],
  templateUrl: './add-contact-person-modal.component.html'
})
export class AddContactPersonModalComponent {
  allModalsService = inject(AllModalsService);
  cache = inject(CacheService);

  private readonly staff = inject(GetUserStaffService);

  /** OICR Details 2026: the ORCID field only exists for report years >= 2026. */
  showOrcid = computed(() => Number(this.cache.currentMetadata().report_year) >= 2026);

  body: WritableSignal<ContactPersonFormData> = signal({
    contact_person_id: null,
    role_id: null,
    orcid: ''
  });

  /** The selected person's ORCID in Agresso (alliance_user_staff.orcidId); empty when they have none. */
  private readonly selectedId = computed(() => this.body().contact_person_id as unknown as string | null);

  agressoOrcid = computed(() => {
    const id = this.selectedId();
    if (!id) return '';
    return this.staff.list().find(s => s.user_id === id)?.orcidId?.trim() ?? '';
  });

  private wasOpen = false;

  constructor() {
    // Picking a person loads their Agresso ORCID (the field is then disabled) or empties the field to type one.
    effect(() => {
      this.selectedId();
      const orcid = this.agressoOrcid();
      untracked(() => this.body.update(b => ({ ...b, orcid })));
    });

    effect(() => {
      this.allModalsService.setContactPersonModalData(this.body());
    });

    effect(() => {
      const isOpen = this.allModalsService.isModalOpen('addContactPerson').isOpen;
      if (this.wasOpen && !isOpen) {
        this.clearData();
      }
      this.wasOpen = isOpen;
    });
  }

  private clearData(): void {
    this.body.set({
      contact_person_id: null,
      role_id: null,
      orcid: ''
    });
  }

  getBodyData(): ContactPersonFormData {
    return this.body();
  }

  onConfirm() {
    this.allModalsService.addContactPersonConfirm?.(this.getBodyData());
  }

  onCancel() {
    this.allModalsService.toggleModal('addContactPerson');
  }
}
