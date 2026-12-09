export const FEEDBACK_HIGHLIGHTS = ['Messages', 'Music', 'Performances', 'Welcome and atmosphere'] as const;

/** Email links carry strings while the survey form posts a JSON number. */
export function feedbackRating(value: unknown): number | undefined {
  if (typeof value === 'string' && /^[1-5]$/.test(value)) return Number(value);
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5) return value;
  return undefined;
}
