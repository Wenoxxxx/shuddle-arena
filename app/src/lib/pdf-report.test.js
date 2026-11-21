import { describe, expect, it } from 'vitest';
import { createReportPdf, preparedByLabel, reportFileName } from './pdf-report';

describe('PDF reports', () => {
  it('sanitizes download names and always appends .pdf', () => {
    expect(reportFileName('Platform payments: Sep 2026')).toBe('Platform-payments-Sep-2026.pdf');
    expect(reportFileName('already.pdf')).toBe('already.pdf');
    expect(reportFileName('')).toBe('report.pdf');
  });

  it('names the accountable user with whatever identity is available', () => {
    expect(preparedByLabel({ email: 'staff@example.com', profile: { firstName: 'Ana', lastName: 'Reyes' } })).toBe('Prepared by: Ana Reyes <staff@example.com>');
    expect(preparedByLabel({ email: 'staff@example.com', profile: {} })).toBe('Prepared by: staff@example.com');
    expect(preparedByLabel(null)).toBe('');
  });

  it('renders a valid PDF and starts a new page when tables overflow', () => {
    const rows = Array.from({ length: 80 }, (_, index) => [`2026-09-${String(index % 30 + 1).padStart(2, '0')}`, '1', 'PHP 100']);
    const doc = createReportPdf({
      title: 'Platform payments report',
      subtitle: 'Bookings and recorded payment activity.',
      period: 'Period: 2026-09-01 to 2026-09-30',
      summary: [{ label: 'Bookings', value: '80' }],
      tables: [{ title: 'Daily results', columns: [{ label: 'Date' }, { label: 'Bookings', align: 'right' }, { label: 'Paid revenue', align: 'right' }], rows }],
      preparedBy: 'Prepared by: Ana Reyes <staff@example.com>',
      generatedAt: new Date('2026-09-30T12:00:00.000Z'),
    });
    const bytes = new Uint8Array(doc.output('arraybuffer'));
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    expect(doc.getNumberOfPages()).toBeGreaterThan(1);
  });
});
