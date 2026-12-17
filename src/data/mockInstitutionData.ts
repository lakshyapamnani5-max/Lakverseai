import type { InstitutionDataset } from '../types/domain';

/**
 * Clean empty initial institution map — no dummy or sample data is preloaded.
 * Institutions, accounts, and prepaid credits are provisioned through the
 * Platform Super Admin console or connected backend services.
 */
export const SHEET_IMAGES = {
  physics: '/src/assets/images/answer_sheet_physics_1796995805741.jpg',
  calculus: '/src/assets/images/answer_sheet_calculus_1796995804199.jpg',
  chemistry: '/src/assets/images/answer_sheet_chemistry_1796995806305.jpg',
} as const;

export const MOCK_INSTITUTIONS_DATA: Record<string, InstitutionDataset> = {};
