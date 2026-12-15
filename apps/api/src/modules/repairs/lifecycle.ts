import type { RepairStatus, Role } from '@fixgrid/database';
import { fail } from '../../lib/http.js';

// The guard includes the initiating action so clients cannot use the general
// progress endpoint to skip diagnosis, quote approval, or reservation.
const transitions = {
  SUBMITTED: { UNDER_REVIEW: 'progress', CANCELLED: 'cancel' },
  UNDER_REVIEW: {
    DIAGNOSED: 'diagnose',
    UNREPAIRABLE: 'diagnose',
    CANCELLED: 'cancel',
  },
  DIAGNOSED: {
    QUOTE_PENDING: 'quote',
    UNREPAIRABLE: 'diagnose',
    CANCELLED: 'cancel',
  },
  QUOTE_PENDING: {
    QUOTE_ACCEPTED: 'accept',
    QUOTE_REJECTED: 'reject',
    CANCELLED: 'cancel',
  },
  QUOTE_REJECTED: { QUOTE_PENDING: 'quote', CANCELLED: 'cancel' },
  AWAITING_PARTS: { QUOTE_ACCEPTED: 'restock', CANCELLED: 'cancel' },
  QUOTE_ACCEPTED: {
    AWAITING_PARTS: 'shortage',
    IN_REPAIR: 'progress',
    CANCELLED: 'cancel',
  },
  IN_REPAIR: { QUALITY_CHECK: 'install' },
  QUALITY_CHECK: { READY_FOR_HANDOVER: 'progress' },
  READY_FOR_HANDOVER: { COMPLETED: 'handover' },
  COMPLETED: {},
  CANCELLED: {},
  UNREPAIRABLE: {},
} as const satisfies Record<RepairStatus, Partial<Record<RepairStatus, string>>>;

const roles = {
  progress: ['TECHNICIAN'],
  diagnose: ['TECHNICIAN'],
  quote: ['TECHNICIAN'],
  accept: ['CUSTOMER'],
  shortage: ['CUSTOMER'],
  reject: ['CUSTOMER'],
  restock: ['TECHNICIAN'],
  install: ['TECHNICIAN'],
  handover: ['TECHNICIAN'],
  cancel: ['CUSTOMER', 'TECHNICIAN'],
} satisfies Record<string, Role[]>;

export type Action = keyof typeof roles;

export function checkTransition(from: RepairStatus, to: RepairStatus, role: Role, action: Action) {
  const allowed: Role[] = roles[action];
  if (!allowed.includes(role)) fail(403, 'You cannot perform this repair action.');
  const next: Partial<Record<RepairStatus, Action>> = transitions[from];
  if (next[to] !== action) fail(409, 'That action is unavailable at the current repair stage.');
}

export const statusTitles: Record<RepairStatus, string> = {
  SUBMITTED: 'Repair request submitted',
  UNDER_REVIEW: 'Request under review',
  DIAGNOSED: 'Diagnosis recorded',
  QUOTE_PENDING: 'New quote available',
  QUOTE_ACCEPTED: 'Quote approved and parts secured',
  QUOTE_REJECTED: 'Quote rejected',
  AWAITING_PARTS: 'Quote approved • Parts unavailable',
  IN_REPAIR: 'Repair started',
  QUALITY_CHECK: 'Quality check started',
  READY_FOR_HANDOVER: 'Ready for handover',
  COMPLETED: 'Repair completed',
  CANCELLED: 'Repair cancelled',
  UNREPAIRABLE: 'Device marked unrepairable',
};
