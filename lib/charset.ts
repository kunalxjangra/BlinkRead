// Fix #9: Single source of truth for shortCode charset.
// Excludes ambiguous characters: I, L, O, 0, 1
export const SHORT_CODE_CHARSET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

// Regex pattern for validating XXXX-XXXX format using only the allowed charset
export const SHORT_CODE_REGEX = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/;
