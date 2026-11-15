export const MAX_PROOF_BYTES = 5 * 1024 * 1024;

export const PAYMENT_METHOD_OPTIONS = [
  { value: 'gcash', label: 'GCash' },
  { value: 'bank', label: 'Bank transfer' },
];

export const JERSEY_SIZE_OPTIONS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']
  .map(size => ({ value: size, label: size }));

/** Player-facing labels for the entry status while it is in payment. */
export const ENTRY_PAYMENT_LABELS = {
  approved: 'Awaiting payment',
  payment_submitted: 'Payment submitted',
  active: 'Paid · ready to compete',
  expired: 'Expired',
};

const TONES = {
  approved: 'warning',
  payment_submitted: 'info',
  active: 'success',
  expired: 'neutral',
  to_verify: 'info',
  paid: 'success',
  unpaid: 'warning',
  rejected: 'danger',
};

export function paymentTone(status) {
  return TONES[status] ?? 'neutral';
}

/** Manager-facing buckets used by the Payments page filter and row status. */
export const PAYMENT_BUCKETS = [
  { value: '', label: 'All' },
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'to_verify', label: 'To verify' },
  { value: 'paid', label: 'Paid' },
  { value: 'expired', label: 'Expired' },
];

export const PAYMENT_REJECTION_OPTIONS = [
  { value: 'amount_not_exact', label: 'Amount is not exact' },
  { value: 'unclear_proof', label: 'Proof is unclear' },
  { value: 'wrong_account_or_reference', label: 'Wrong account or reference number' },
  { value: 'other', label: 'Other' },
];
