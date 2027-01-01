/**
 * readListFile.ts — Turns whatever someone hands the importer into plain lines
 * of text: an .xlsx workbook, a .csv/.tsv, or any text. No format is expected;
 * making sense of the lines is the collection-import function's job.
 */

/** What the file input offers. */
export const LIST_FILE_TYPES = '.xlsx,.csv,.tsv,.txt,.md';

/** Cells side by side on one line, so a header row still lines up by eye. */
const CELL_GAP = ' | ';
/** A longer line than this is broken up at its commas: one pasted paragraph
 *  can hold a whole army, and a line is the unit the reader works in. */
const LONG_LINE = 400;

/** A message fit to show the user. */
export class ListFileError extends Error {}

const cellText = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  // Spreadsheet dates arrive as midnight UTC.
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).replace(/\s+/g, ' ').trim();
};

/** One row as a line; '' when every cell is empty. */
const rowLine = (cells: unknown[]): string => {
  const text = cells.map(cellText);
  while (text.length && !text[text.length - 1]) text.pop();
  return text.join(CELL_GAP);
};

/** Delimited text → rows, honouring quoted cells (which may hold newlines). */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delimiter) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** Excel saves "CSV" with semicolons in much of Europe, so look, don't assume. */
function sniffDelimiter(text: string): string {
  const head = text.split('\n', 10).join('\n');
  const count = (d: string) => head.split(d).length - 1;
  return ['\t', ';', ','].reduce((best, d) => (count(d) > count(best) ? d : best), ',');
}

/** Split a line that's really a paragraph, without breaking mid-entry. */
function splitLong(line: string): string[] {
  if (line.length <= LONG_LINE) return [line];
  const out: string[] = [];
  let current = '';
  for (const part of line.split(/(?<=[,;.])\s+/)) {
    if (current && current.length + part.length > LONG_LINE) { out.push(current); current = part; }
    else current = current ? `${current} ${part}` : part;
  }
  if (current) out.push(current);
  return out;
}

/** Pasted or plain text → lines. Rows copied out of a spreadsheet arrive
 *  tab-separated, so tabs are treated as cells. */
export function textLines(text: string): string[] {
  return text.split(/\r\n|\r|\n/)
    .map(l => (l.includes('\t') ? rowLine(l.split('\t')) : l.replace(/\s+/g, ' ').trim()))
    .filter(Boolean)
    .flatMap(splitLong);
}

/** Excel writes UTF-16 ("Unicode Text") and Windows-1252 (plain CSV) as
 *  readily as UTF-8; read whichever this is. */
function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('windows-1252').decode(bytes); }
}

/** A file's contents as lines. Throws ListFileError with what to do instead. */
export async function fileLines(file: File): Promise<string[]> {
  const ext = file.name.toLowerCase().split('.').pop() ?? '';
  if (file.size > 10 * 1024 * 1024) throw new ListFileError(`“${file.name}” is too big. Files can be up to 10 MB.`);
  if (['xls', 'xlsm', 'xlsb', 'numbers', 'ods'].includes(ext)) {
    throw new ListFileError(`We can’t open “${file.name}”. Save it as .xlsx or .csv and try again, or copy the cells and paste them in.`);
  }
  if (!LIST_FILE_TYPES.includes(`.${ext}`)) {
    throw new ListFileError(`We can’t read “${file.name}”. Use a spreadsheet (.xlsx or .csv) or a text file, or paste your list in.`);
  }

  if (ext === 'xlsx') {
    try {
      // Only the people who import a workbook download the reader for one.
      const { default: readWorkbook } = await import('read-excel-file/browser');
      const sheets = (await readWorkbook(file))
        .map(s => ({ name: s.sheet, lines: s.data.map(rowLine).filter(Boolean) }))
        .filter(s => s.lines.length);
      // The sheet's name is often the only place the game or army is written.
      return sheets.flatMap(s => (sheets.length > 1 || !/^sheet ?\d*$/i.test(s.name) ? [`Sheet: ${s.name}`, ...s.lines] : s.lines));
    } catch (e) {
      console.error('[import] workbook', e);
      throw new ListFileError(`We couldn’t open “${file.name}”. Save it again as .xlsx or .csv, or copy the cells and paste them in.`);
    }
  }

  const text = decode(new Uint8Array(await file.arrayBuffer()));
  if (ext === 'csv' || ext === 'tsv') {
    return parseDelimited(text, ext === 'tsv' ? '\t' : sniffDelimiter(text)).map(rowLine).filter(Boolean);
  }
  return textLines(text);
}
