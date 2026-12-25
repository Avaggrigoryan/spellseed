/** YYYY-MM-DD where the person is, or the date that SOURCE_DATE_EPOCH asks for, so that a build can be repeated exactly. */
export function today(env: Record<string, string | undefined>): string {
  const fixed = env['SOURCE_DATE_EPOCH'];
  if (fixed !== undefined && /^\d+$/.test(fixed)) return new Date(Number(fixed) * 1000).toISOString().slice(0, 10);
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
}
