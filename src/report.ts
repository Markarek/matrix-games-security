import { APP_VERSION } from './version.ts';
import { APP_NAME, APP_SUBTITLE } from './branding.ts';

export type ReportSection = { title: string; text?: string; headers?: string[]; rows?: (string | number)[][] };
const xml = (value: string | number) => String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]!));
const paragraph = (text: string, style = 'Normal', keepNext = false) => `<w:p><w:pPr><w:pStyle w:val="${style}"/>${keepNext ? '<w:keepNext/>' : ''}</w:pPr><w:r><w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`;

// Store-only ZIP keeps the offline DOCX writer small and independent of a server or Office.
function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function zip(files: Record<string, string>) {
  const encoder = new TextEncoder();
  const entries = Object.entries(files).map(([name, text]) => ({ name: encoder.encode(name), bytes: encoder.encode(text) }));
  const localSize = entries.reduce((sum, e) => sum + 30 + e.name.length + e.bytes.length, 0);
  const centralSize = entries.reduce((sum, e) => sum + 46 + e.name.length, 0);
  const out = new Uint8Array(localSize + centralSize + 22);
  const view = new DataView(out.buffer);
  const u16 = (at: number, n: number) => view.setUint16(at, n, true);
  const u32 = (at: number, n: number) => view.setUint32(at, n, true);
  let offset = 0, central = localSize;
  for (const e of entries) {
    const crc = crc32(e.bytes);
    u32(offset, 0x04034b50); u16(offset + 4, 20); u16(offset + 6, 0x0800); u16(offset + 12, 33);
    u32(offset + 14, crc); u32(offset + 18, e.bytes.length); u32(offset + 22, e.bytes.length); u16(offset + 26, e.name.length);
    out.set(e.name, offset + 30); out.set(e.bytes, offset + 30 + e.name.length);
    u32(central, 0x02014b50); u16(central + 4, 20); u16(central + 6, 20); u16(central + 8, 0x0800); u16(central + 14, 33);
    u32(central + 16, crc); u32(central + 20, e.bytes.length); u32(central + 24, e.bytes.length); u16(central + 28, e.name.length); u32(central + 42, offset);
    out.set(e.name, central + 46);
    central += 46 + e.name.length; offset += 30 + e.name.length + e.bytes.length;
  }
  u32(central, 0x06054b50); u16(central + 8, entries.length); u16(central + 10, entries.length); u32(central + 12, centralSize); u32(central + 16, localSize);
  return out;
}

export function buildReport(title: string, sections: ReportSection[], createdAt = new Date()): Uint8Array {
  const date = createdAt.toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' });
  const table = (s: ReportSection) => {
    if (!s.rows) return '';
    const count = Math.max(s.headers?.length ?? 0, ...s.rows.map((r) => r.length), 1);
    const width = Math.floor(9360 / count);
    const row = (cells: (string | number)[], header = false, keepNext = false) => `<w:tr><w:trPr><w:cantSplit/>${header ? '<w:tblHeader/>' : ''}</w:trPr>${Array.from({ length: count }, (_, i) => `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>${header ? '<w:shd w:fill="EDF2F8"/>' : ''}</w:tcPr>${paragraph(cells[i] === undefined ? '' : typeof cells[i] === 'number' ? cells[i].toLocaleString('ru-RU', { maximumFractionDigits: 8 }) : String(cells[i]), header ? 'TableHeader' : 'TableText', header || keepNext)}</w:tc>`).join('')}</w:tr>`;
    return `<w:tbl><w:tblPr><w:tblW w:w="9360" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((side) => `<w:${side} w:val="single" w:sz="4" w:color="CDD6E2"/>`).join('')}</w:tblBorders><w:tblCellMar><w:top w:w="90" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="90" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${Array.from({ length: count }, () => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>${s.headers ? row(s.headers, true) : ''}${s.rows.map((r, i) => row(r, false, s.rows!.length <= 10 && i < s.rows!.length - 1)).join('')}</w:tbl>${paragraph('')}`;
  };
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraph(title, 'Title')}${paragraph(APP_NAME)}${paragraph(APP_SUBTITLE)}${paragraph(`Версия ${APP_VERSION} · ${date} МСК`, 'Subtitle')}${paragraph('Отчёт по учебной модели защиты веб-приложения. Денежные показатели приведены в тыс. руб.; ущерб относится к одному эпизоду. Демонстрационные данные синтетические. Расчёт выполняется полностью на устройстве.')}${sections.map((s) => paragraph(s.title, 'Heading1') + (s.text ? s.text.split('\n').map((p) => paragraph(p)).join('') : '') + table(s)).join('')}${paragraph('Для воспроизведения сохраните сценарий кнопкой «Сохранить JSON». Полная матрица бюджетного сценария доступна отдельно в CSV; она не включается в краткий отчёт тысячами строк. Этот документ содержит результаты расчёта на момент формирования.', 'Subtitle')}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1440" w:bottom="1080" w:left="1440"/></w:sectPr></w:body></w:document>`;
  const style = (id: string, size: number, extra = '', p = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${id}"/><w:basedOn w:val="Normal"/><w:pPr>${p}</w:pPr><w:rPr><w:sz w:val="${size}"/>${extra}</w:rPr></w:style>`;
  return zip({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/_rels/document.xml.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'word/document.xml': document,
    'word/styles.xml': `<?xml version="1.0" encoding="UTF-8"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:color w:val="17283F"/><w:lang w:val="ru-RU"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/><w:widowControl/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${style('Title', 40, '<w:b/><w:color w:val="000000"/>', '<w:keepNext/><w:spacing w:after="180"/>')}${style('Subtitle', 20, '<w:color w:val="596B80"/>')}${style('Heading1', 28, '<w:b/>', '<w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/>')}${style('TableText', 20, '', '<w:spacing w:after="40" w:line="240" w:lineRule="auto"/>')}${style('TableHeader', 20, '<w:b/>', '<w:spacing w:after="40" w:line="240" w:lineRule="auto"/>')}</w:styles>`,
  });
}
