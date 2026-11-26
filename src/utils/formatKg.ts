/**
 * Standard CocoonTrack quantity display.
 * Always shows exactly 3 decimal places.
 *
 * This changes display formatting only.
 * Firestore quantities remain numbers.
 */

export function formatKgValue(value: number): string {
  return value.toFixed(3);
}

export function formatKg(value: number): string {
  return `${formatKgValue(value)} kg`;
}
