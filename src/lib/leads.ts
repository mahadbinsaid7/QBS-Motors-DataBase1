import { z } from 'zod';
import { normalizePakistanPhone } from './rbac';

export const LEAD_SOURCES = [
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'facebook_ad', label: 'Facebook Ad' },
  { value: 'instagram_ad', label: 'Instagram Ad' },
  { value: 'pakwheels', label: 'PakWheels' },
  { value: 'olx', label: 'OLX Motors' },
  { value: 'website_form', label: 'Website Form' },
  { value: 'walk_in', label: 'Walk-in' },
  { value: 'referral', label: 'Referral' },
] as const;

export const LEAD_STATUSES = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'interested', label: 'Interested' },
  { value: 'test_drive', label: 'Test Drive' },
  { value: 'negotiating', label: 'Negotiating' },
  { value: 'sold', label: 'Sold' },
  { value: 'lost', label: 'Lost' },
] as const;

export type LeadSource = (typeof LEAD_SOURCES)[number]['value'];
export type LeadStatus = (typeof LEAD_STATUSES)[number]['value'];

export interface LeadRecord {
  id: string;
  ownerUid: string;
  tenantId: string;
  name: string;
  phone: string;
  source: LeadSource;
  carInterest: string;
  budget: number;
  status: LeadStatus;
  lostReason: string;
  notes: string;
  createdAtMs: number;
  updatedAtMs: number;
}

const leadSourceValues = [
  'facebook_ad',
  'instagram_ad',
  'whatsapp',
  'website_form',
  'walk_in',
  'referral',
  'pakwheels',
  'olx',
] as const;

const leadStatusValues = [
  'new',
  'contacted',
  'interested',
  'test_drive',
  'negotiating',
  'sold',
  'lost',
] as const;

// Strictly aligned with firebase-blueprint.json & firestore.rules bounds
export const leadInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Buyer name must be at least 2 characters')
      .max(100, 'Buyer name cannot exceed 100 characters'),
    phone: z
      .string()
      .trim()
      .min(7, 'Valid phone number is required')
      .max(25, 'Phone number is too long'),
    source: z.enum(leadSourceValues),
    carInterest: z
      .string()
      .trim()
      .min(2, 'Car interest is required (e.g. Toyota Corolla 2020)')
      .max(120, 'Car interest cannot exceed 120 characters'),
    budget: z
      .number({ message: 'Budget must be a valid number in PKR' })
      .min(0, 'Budget cannot be negative')
      .max(1_000_000_000, 'Budget exceeds maximum allowed PKR limit'),
    status: z.enum(leadStatusValues),
    lostReason: z.string().trim().max(240, 'Lost reason cannot exceed 240 characters').default(''),
    notes: z.string().trim().max(2000, 'Notes cannot exceed 2000 characters').default(''),
  })
  .superRefine((val, ctx) => {
    if (val.status === 'lost' && val.lostReason.trim().length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lostReason'],
        message: 'A lost reason is required when marking a lead as Lost.',
      });
    }
  });

export type LeadInput = z.infer<typeof leadInputSchema>;

export function sanitizeLeadPayload(raw: {
  name: string;
  phone: string;
  source: string;
  carInterest: string;
  budget: string | number;
  status: string;
  lostReason?: string;
  notes?: string;
}): LeadInput {
  const numericBudget =
    typeof raw.budget === 'number'
      ? raw.budget
      : Number(String(raw.budget).replace(/[^0-9.]/g, ''));

  const parsed = leadInputSchema.parse({
    name: raw.name,
    phone: normalizePakistanPhone(raw.phone),
    source: raw.source,
    carInterest: raw.carInterest,
    budget: Number.isFinite(numericBudget) ? numericBudget : -1,
    status: raw.status,
    lostReason: raw.status === 'lost' ? (raw.lostReason ?? '').trim() : '',
    notes: (raw.notes ?? '').trim(),
  });

  return parsed;
}

export function getLeadSourceLabel(source: LeadSource): string {
  return LEAD_SOURCES.find((s) => s.value === source)?.label ?? source;
}

export function getLeadStatusLabel(status: LeadStatus): string {
  return LEAD_STATUSES.find((s) => s.value === status)?.label ?? status;
}

export function groupLeadsByStage(leads: LeadRecord[]): Record<LeadStatus, LeadRecord[]> {
  const grouped: Record<LeadStatus, LeadRecord[]> = {
    new: [],
    contacted: [],
    interested: [],
    test_drive: [],
    negotiating: [],
    sold: [],
    lost: [],
  };
  for (const lead of leads) {
    if (grouped[lead.status]) {
      grouped[lead.status].push(lead);
    } else {
      grouped.new.push(lead);
    }
  }
  return grouped;
}

export function calculateStageBudgetTotal(leads: LeadRecord[]): number {
  return leads.reduce((sum, lead) => sum + (Number.isFinite(lead.budget) ? lead.budget : 0), 0);
}

export function validateStageTransition(params: {
  currentStatus: LeadStatus;
  nextStatus: LeadStatus;
  lostReason?: string;
  isAdmin?: boolean;
}): { allowed: boolean; requiresLostReason?: boolean; reason?: string } {
  if (params.currentStatus === params.nextStatus) {
    return { allowed: false, reason: 'Lead is already in this stage.' };
  }
  if (params.currentStatus === 'sold' && !params.isAdmin) {
    return { allowed: false, reason: 'Sold leads are finalized and cannot be moved back.' };
  }
  if (params.nextStatus === 'lost' && (!params.lostReason || params.lostReason.trim().length < 2)) {
    return {
      allowed: false,
      requiresLostReason: true,
      reason: 'A lost reason is required when marking a lead as Lost.',
    };
  }
  return { allowed: true };
}

export interface LeadFilterOptions {
  search: string;
  sourceFilter: 'all' | LeadSource;
  statusFilter: 'all' | LeadStatus;
}

export function matchesLeadSearch(lead: LeadRecord, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;

  if (
    lead.name.toLowerCase().includes(q) ||
    lead.phone.toLowerCase().includes(q) ||
    lead.carInterest.toLowerCase().includes(q) ||
    lead.notes.toLowerCase().includes(q)
  ) {
    return true;
  }

  const queryDigits = q.replace(/\D/g, '');
  if (queryDigits.length >= 3 && !/[a-z]/i.test(q)) {
    const normalizedQueryDigits =
      queryDigits.startsWith('92') && queryDigits.length >= 11
        ? `0${queryDigits.slice(2)}`
        : queryDigits;
    const leadPhoneDigits = lead.phone.replace(/\D/g, '');
    if (
      leadPhoneDigits.includes(queryDigits) ||
      leadPhoneDigits.includes(normalizedQueryDigits)
    ) {
      return true;
    }
  }

  return false;
}

export function filterLeads(leads: LeadRecord[], options: LeadFilterOptions): LeadRecord[] {
  return leads.filter((lead) => {
    if (options.sourceFilter !== 'all' && lead.source !== options.sourceFilter) {
      return false;
    }
    if (options.statusFilter !== 'all' && lead.status !== options.statusFilter) {
      return false;
    }
    return matchesLeadSearch(lead, options.search);
  });
}

export function countLeadsByStatus(leads: LeadRecord[]): Record<LeadStatus, number> {
  const counts: Record<LeadStatus, number> = {
    new: 0,
    contacted: 0,
    interested: 0,
    test_drive: 0,
    negotiating: 0,
    sold: 0,
    lost: 0,
  };
  for (const lead of leads) {
    if (lead.status in counts) {
      counts[lead.status] += 1;
    }
  }
  return counts;
}

