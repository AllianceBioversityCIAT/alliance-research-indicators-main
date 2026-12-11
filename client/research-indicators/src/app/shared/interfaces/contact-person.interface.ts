export interface ContactPersonRow {
  id?: number;
  name?: string;
  position?: string;
  affiliation?: string;
  email?: string;
  role?: string;
  user_id?: string;
  informative_role_id?: number;
  orcid?: string;
}

export interface ContactPersonFormData {
  contact_person_id: number | null;
  role_id: number | null;
  /** 2026: Agresso's ORCID when the person has one (field disabled), otherwise typed by hand (optional). */
  orcid?: string;
}

export interface UserData {
  created_at: string;
  updated_at: string;
  is_active: boolean;
  carnet: string;
  first_name: string;
  last_name: string;
  email: string;
  status: string;
  center: string;
  position?: string;
  affiliation?: string;
  /** ORCID iD from Agresso (alliance_user_staff.orcidId); it belongs to the person, not to the result. */
  orcidId?: string | null;
}

export interface InformativeRole {
  created_at: string;
  updated_at: string;
  is_active: boolean;
  id: number;
  name: string;
}

export interface ContactPersonResponse {
  created_at: string;
  updated_at: string;
  is_active: boolean;
  result_user_id: number;
  result_id: number;
  user_id: string;
  user_role_id: number;
  informative_role_id: number;
  informativeRole: InformativeRole;
  orcid?: string | null;
  user: UserData;
}

export interface ContactPersonData {
  data: ContactPersonResponse;
  status: number;
  description: string;
  timestamp: string;
  path: string;
  successfulRequest: boolean;
}
