export interface Company {
  id: string;
  name: string;
  nit: string | null;
  address: string | null;
  phone: string | null;
  /** Short-lived signed URL (private bucket); never the storage key. */
  logoUrl: string | null;
  updatedAt: string;
}

/** `logoUrl` here is a storage key from the upload, or null to remove. */
export interface UpdateCompanyInput {
  name?: string;
  nit?: string | null;
  address?: string | null;
  phone?: string | null;
  logoUrl?: string | null;
}

export interface Farm {
  id: string;
  companyId: string;
  name: string;
  location: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}
