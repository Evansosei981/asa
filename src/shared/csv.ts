/**
 * Pure TypeScript CSV cell escaping with spreadsheet formula-injection neutralization.
 * Prefixes formula-starting values (=, +, -, @, tab, CR) with a single quote so
 * spreadsheet applications do not execute them as formulas, and applies RFC 4180 quoting.
 */
export function csvEscapeCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const trimmedLeadingControl = raw.replace(/^[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const safe = /^[=+\-@\t\r\n]/.test(trimmedLeadingControl)
    ? `'${trimmedLeadingControl}`
    : trimmedLeadingControl;

  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
