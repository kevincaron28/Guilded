// Pure helper kept apart from share.ts so routes.ts does not load react-native.
/** The name in a character link, or null (it is only ever shown as text and searched, never run). */
export function characterFromLink(value: string | null): string | null {
  const clean = value?.trim() ?? "";
  // eslint-disable-next-line no-control-regex -- control characters are exactly what this refuses
  return clean && clean.length <= 40 && !/[\u0000-\u001f<>]/.test(clean) ? clean : null;
}
