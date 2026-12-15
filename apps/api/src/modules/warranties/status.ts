export function warrantyStatus(warranty: { endDate: Date } | null, now = new Date()) {
  if (!warranty) return 'UNAVAILABLE';
  return warranty.endDate <= now ? 'EXPIRED' : 'ACTIVE';
}
