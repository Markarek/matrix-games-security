export function csvCell(value: string | number): string {
  if (typeof value === 'number') return String(value).replace('.', ',');
  // Quoting handles delimiters; the apostrophe also prevents spreadsheet formulas.
  const text = /^[\s]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function makeCsv(rows: (string | number)[][]): string {
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(';')).join('\r\n');
}
