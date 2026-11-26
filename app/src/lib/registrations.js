export const ENTRY_STATUS_TONES = {
  submitted: 'info',
  pending_partner: 'warning',
  pending_invitee: 'warning',
  under_review: 'info',
  approved: 'success',
  payment_submitted: 'warning',
  active: 'success',
  pending: 'warning',
  confirmed: 'success',
  waitlisted: 'info',
  withdrawn: 'neutral',
  cancelled: 'neutral',
  rejected: 'danger',
  expired: 'neutral',
  disqualified: 'danger',
};

export const PAYMENT_TONES = {
  unpaid: 'danger',
  pending: 'warning',
  paid: 'success',
  refunded: 'neutral',
};

export const AWAITING_STATUSES = ['submitted', 'pending_partner', 'pending_invitee', 'under_review', 'pending'];
export const CONFIRMED_STATUSES = ['approved', 'active', 'confirmed'];
export const DECIDED_STATUSES = ['approved', 'rejected'];

export const REJECTION_REASONS = [
  { value: 'id_unclear', label: 'ID unclear or does not match the name' },
  { value: 'guardian_id_missing', label: 'Guardian ID missing (under 18)' },
  { value: 'birth_certificate_invalid', label: 'Birth certificate missing or invalid (age categories)' },
  { value: 'category_limit', label: 'Exceeds the per-player category limit' },
  { value: 'level_too_high', label: 'Level too high' },
  { value: 'previous_winner', label: 'Previous winner with the same partner at the same level' },
  { value: 'category_full', label: 'Category full or registration closed' },
  { value: 'partner_not_confirmed', label: 'Partner not confirmed' },
  { value: 'incomplete_or_duplicate', label: 'Incomplete information, or duplicate entry' },
  { value: 'guest_id_unclear', label: 'Guest ID unclear or does not match the name' },
  { value: 'guest_birth_certificate_invalid', label: 'Guest birth certificate missing or invalid' },
  { value: 'other', label: 'Other' },
];

export const DOCUMENT_REJECTION_REASONS = [
  'id_unclear', 'guardian_id_missing', 'birth_certificate_invalid',
];

export const GUEST_DOCUMENT_REJECTION_REASONS = [
  'guest_id_unclear', 'guest_birth_certificate_invalid',
];

export const CANCEL_REASONS = [
  { value: 'schedule_conflict', label: 'Schedule conflict' },
  { value: 'injury_illness', label: 'Injury or illness' },
  { value: 'partner_withdrew', label: 'Partner withdrew' },
  { value: 'cannot_attend', label: 'Cannot attend' },
  { value: 'other', label: 'Other' },
];



export function statusLabel(value) {
  return String(value ?? '').replaceAll('_', ' ');
}

export function categoryLabel(category) {
  if (!category) return '—';
  const gender = { mens: "Men's", womens: "Women's", mixed: 'Mixed' }[category.gender] ?? category.gender;
  const type = category.type === 'doubles' ? 'Doubles' : 'Singles';
  return [gender, type, category.ageGroup, category.levelLabel].filter(Boolean).join(' · ');
}

export function entryName(entry) {
  const names = (entry?.players ?? []).map(player => player.name).filter(Boolean);
  if (names.length > 0) return names.join(' & ');
  return entry?.teamName || 'Deleted player';
}
