/** Server-side date helpers. The container clock is UTC — anchor "today" here. */

export function todayIso(tz?: string): string {
  const zone = tz || process.env.APP_TZ || 'UTC';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fallback to UTC if an invalid timezone string is supplied.
  }
  return new Date().toISOString().slice(0, 10);
}
