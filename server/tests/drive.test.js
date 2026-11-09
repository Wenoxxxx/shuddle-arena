import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { multipartBody, reportDateName, reportFilename } from '../src/services/drive.js';

describe('google drive report helpers', () => {
  it('names day folders M-D-YY without zero padding', () => {
    assert.equal(reportDateName(new Date(2026, 10, 9)), '11-9-26');
    assert.equal(reportDateName(new Date(2026, 0, 31)), '1-31-26');
  });

  it('sanitizes filenames and always ends in .pdf', () => {
    assert.equal(reportFilename('Platform payments: Sep 2026'), 'Platform-payments-Sep-2026.pdf');
    assert.equal(reportFilename('../../etc/passwd.pdf'), 'etc-passwd.pdf');
    assert.equal(reportFilename('!!!'), 'report.pdf');
  });

  it('builds a multipart upload with metadata then the PDF bytes', () => {
    const pdf = Buffer.from('%PDF-1.4 test');
    const { contentType, body } = multipartBody({ name: 'a.pdf', parents: ['folder'] }, pdf);
    const boundary = contentType.split('boundary=')[1];
    const text = body.toString('latin1');
    assert.match(contentType, /^multipart\/related; boundary=shuddle-/);
    assert.ok(text.startsWith(`--${boundary}\r\nContent-Type: application/json`));
    assert.ok(text.includes('"parents":["folder"]'));
    assert.ok(text.includes('Content-Type: application/pdf\r\n\r\n%PDF-1.4 test'));
    assert.ok(text.endsWith(`\r\n--${boundary}--`));
  });
});
