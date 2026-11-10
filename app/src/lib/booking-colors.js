/** Staff-picked player color tags. Cards use the tint; the queue shows the dot. */
export const BOOKING_SWATCHES = [
  { value: 'yellow', dot: 'bg-yellow-400', card: 'bg-yellow-200 text-yellow-900' },
  { value: 'green', dot: 'bg-green-500', card: 'bg-green-200 text-green-900' },
  { value: 'blue', dot: 'bg-blue-500', card: 'bg-blue-200 text-blue-900' },
  { value: 'purple', dot: 'bg-purple-500', card: 'bg-purple-200 text-purple-900' },
  { value: 'pink', dot: 'bg-pink-400', card: 'bg-pink-200 text-pink-900' },
  { value: 'orange', dot: 'bg-orange-400', card: 'bg-orange-200 text-orange-900' },
  { value: 'teal', dot: 'bg-teal-500', card: 'bg-teal-200 text-teal-900' },
];

const byValue = Object.fromEntries(BOOKING_SWATCHES.map(swatch => [swatch.value, swatch.card]));

/** Schedule card tone: player color wins, otherwise the status tone. */
export function bookingTone(booking, statusTone, fallback) {
  return byValue[booking?.color] ?? statusTone[booking?.status] ?? fallback;
}
