import { jsPDF } from 'jspdf';
import { playerName } from '../../../shared/player-name.mjs';

const PAGE_WIDTH = 210;
const MARGIN = 16;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const BODY_TOP = 52;
const BODY_BOTTOM = 270;
const BRAND = [12, 96, 23];
const TEXT = [17, 24, 39];
const MUTED = [107, 114, 128];
const ROW_FILL = [247, 249, 247];
const TABLE_HEADER_HEIGHT = 8;
const TABLE_ROW_HEIGHT = 7.5;
const SUMMARY_GAP = 4;
const SUMMARY_HEIGHT = 16;

export function reportFileName(name) {
  const base = String(name ?? 'report').trim().replace(/\.pdf$/i, '')
    .replace(/[^a-z0-9._-]+/gi, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '');
  return `${base || 'report'}.pdf`;
}

/** Header line naming the signed-in user accountable for a generated report. */
export function preparedByLabel(user) {
  if (!user) return '';
  const name = playerName(user.profile);
  return `Prepared by: ${name && user.email ? `${name} <${user.email}>` : name || user.email || 'Unknown user'}`;
}

function fitText(doc, value, width) {
  const text = String(value ?? '')
    .replace(/₱/g, 'PHP ')
    .replace(/[–—]/g, '-')
    .replace(/[·•]/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\u00a0/g, ' ');
  if (doc.getTextWidth(text) <= width) return text;
  let clipped = text;
  while (clipped.length > 1 && doc.getTextWidth(`${clipped}...`) > width) clipped = clipped.slice(0, -1);
  return `${clipped}...`;
}

function drawHeader(doc, { title, subtitle, period, preparedBy }) {
  doc.setFont('helvetica', 'bold').setFontSize(8.5).setTextColor(...BRAND);
  doc.text('SHUDDLE ARENA', MARGIN, 18);
  if (preparedBy) {
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...MUTED);
    doc.text(fitText(doc, preparedBy, CONTENT_WIDTH * 0.7), PAGE_WIDTH - MARGIN, 18, { align: 'right' });
    doc.setFont('helvetica', 'bold');
  }
  doc.setFontSize(16).setTextColor(...TEXT);
  doc.text(fitText(doc, title, CONTENT_WIDTH), MARGIN, 28);
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...MUTED);
  if (subtitle) doc.text(fitText(doc, subtitle, CONTENT_WIDTH), MARGIN, 35);
  if (period) doc.text(fitText(doc, period, CONTENT_WIDTH), MARGIN, 40.5);
  doc.setDrawColor(...BRAND).setLineWidth(0.6);
  doc.line(MARGIN, 45, PAGE_WIDTH - MARGIN, 45);
}

function drawFooter(doc, generatedAt, page, pageCount) {
  doc.setDrawColor(226, 232, 240).setLineWidth(0.3);
  doc.line(MARGIN, 278, PAGE_WIDTH - MARGIN, 278);
  doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...MUTED);
  doc.text(`Generated ${generatedAt}`, MARGIN, 284);
  doc.text(`Page ${page} of ${pageCount}`, PAGE_WIDTH - MARGIN, 284, { align: 'right' });
}

function drawSummary(doc, summary, startY) {
  let y = startY;
  const boxWidth = (CONTENT_WIDTH - SUMMARY_GAP * 2) / 3;
  summary.forEach((item, index) => {
    const column = index % 3;
    if (column === 0 && index > 0) y += SUMMARY_HEIGHT + SUMMARY_GAP;
    const x = MARGIN + column * (boxWidth + SUMMARY_GAP);
    doc.setFillColor(240, 246, 241).roundedRect(x, y, boxWidth, SUMMARY_HEIGHT, 2, 2, 'F');
    doc.setFont('helvetica', 'normal').setFontSize(7).setTextColor(...MUTED);
    doc.text(fitText(doc, item.label, boxWidth - 6), x + 3, y + 6);
    doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(...TEXT);
    doc.text(fitText(doc, item.value, boxWidth - 6), x + 3, y + 13);
  });
  return y + SUMMARY_HEIGHT + 8;
}

function columnWidths(columns) {
  const total = columns.reduce((sum, column) => sum + (column.weight ?? 1), 0);
  return columns.map(column => CONTENT_WIDTH * (column.weight ?? 1) / total);
}

function drawTableHeader(doc, columns, widths, y) {
  doc.setFillColor(...BRAND).rect(MARGIN, y, CONTENT_WIDTH, TABLE_HEADER_HEIGHT, 'F');
  doc.setFont('helvetica', 'bold').setFontSize(7.5).setTextColor(255, 255, 255);
  let x = MARGIN;
  columns.forEach((column, index) => {
    const align = column.align === 'right' ? 'right' : 'left';
    doc.text(fitText(doc, column.label, widths[index] - 4), align === 'right' ? x + widths[index] - 2 : x + 2, y + 5.3, { align });
    x += widths[index];
  });
  return y + TABLE_HEADER_HEIGHT;
}

function drawTable(doc, table, startY, newPage) {
  let y = startY;
  const widths = columnWidths(table.columns);
  const rows = table.rows ?? [];
  if (y + 9 + TABLE_HEADER_HEIGHT + TABLE_ROW_HEIGHT > BODY_BOTTOM) y = newPage();
  doc.setFont('helvetica', 'bold').setFontSize(10.5).setTextColor(...TEXT);
  doc.text(fitText(doc, table.title, CONTENT_WIDTH), MARGIN, y + 5);
  y += 9;

  if (!rows.length) {
    doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(...MUTED);
    doc.text('No data available for this period.', MARGIN, y + 4);
    return y + 10;
  }

  y = drawTableHeader(doc, table.columns, widths, y);

  rows.forEach((row, rowIndex) => {
    if (y + TABLE_ROW_HEIGHT > BODY_BOTTOM) {
      y = newPage();
      y = drawTableHeader(doc, table.columns, widths, y);
    }
    if (rowIndex % 2 === 1) doc.setFillColor(...ROW_FILL).rect(MARGIN, y, CONTENT_WIDTH, TABLE_ROW_HEIGHT, 'F');
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...TEXT);
    let x = MARGIN;
    table.columns.forEach((column, index) => {
      const align = column.align === 'right' ? 'right' : 'left';
      doc.text(fitText(doc, row[index], widths[index] - 4), align === 'right' ? x + widths[index] - 2 : x + 2, y + 5, { align });
      x += widths[index];
    });
    doc.setDrawColor(235, 239, 235).setLineWidth(0.2).line(MARGIN, y + TABLE_ROW_HEIGHT, PAGE_WIDTH - MARGIN, y + TABLE_ROW_HEIGHT);
    y += TABLE_ROW_HEIGHT;
  });
  return y + 7;
}

/**
 * Build a report PDF with a repeated header, flowing body, and page footer.
 * Values are plain strings so callers control formatting and currency labels.
 */
export function createReportPdf({ title, subtitle = '', period = '', preparedBy = '', summary = [], tables = [], generatedAt = new Date() }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const newPage = () => {
    doc.addPage();
    return BODY_TOP;
  };
  let y = BODY_TOP;
  if (summary.length) y = drawSummary(doc, summary, y);
  tables.forEach(table => {
    y = drawTable(doc, table, y, newPage);
  });

  const stamp = generatedAt instanceof Date && !Number.isNaN(generatedAt.getTime())
    ? `${generatedAt.toISOString().slice(0, 10)} ${generatedAt.toISOString().slice(11, 16)} UTC`
    : String(generatedAt);
  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    drawHeader(doc, { title, subtitle, period, preparedBy });
    drawFooter(doc, stamp, page, pageCount);
  }
  return doc;
}

export function downloadReportPdf(options) {
  createReportPdf(options).save(reportFileName(options.filename ?? options.title));
}
