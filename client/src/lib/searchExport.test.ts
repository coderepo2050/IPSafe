/**
 * Search API export response reading.
 *
 * Run: npx tsx --test client/src/lib/searchExport.test.ts
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { exportFilename, readExportSummary, suggestsRepublish } from './searchExport';

const headers = (h: Record<string, string>) => new Headers(h);

describe('search export', () => {
  it('uses the backend filename from Content-Disposition (as served live 2026-10-08)', () => {
    assert.equal(exportFilename('attachment; filename="search-standalone-docsec_e2e-1.zip"', 'x.zip'), 'search-standalone-docsec_e2e-1.zip');
    assert.equal(exportFilename("attachment; filename*=UTF-8''search%20api-2.zip", 'x.zip'), 'search api-2.zip');
    assert.equal(exportFilename(null, 'docsec_e2e.zip'), 'docsec_e2e.zip');
    assert.equal(exportFilename('attachment', 'docsec_e2e.zip'), 'docsec_e2e.zip');
  });

  it('reads the X-Export-* summary', () => {
    const s = readExportSummary(
      headers({
        'content-disposition': 'attachment; filename="search-standalone-front-3.zip"',
        'x-export-api': 'front',
        'x-export-api-version': '3',
        'x-export-fingerprint': 'a'.repeat(64),
        'x-export-members': 'front@3, back@1',
        'x-export-warning-count': '1',
        'x-export-settings-count': '20',
      }),
      'front',
    );
    assert.deepEqual(s, {
      filename: 'search-standalone-front-3.zip',
      api: 'front',
      version: '3',
      fingerprint: 'a'.repeat(64),
      members: ['front@3', 'back@1'],
      warningCount: 1,
      settingsCount: 20,
    });
  });

  it('tolerates missing headers', () => {
    const s = readExportSummary(headers({}), 'front');
    assert.equal(s.filename, 'front.zip');
    assert.deepEqual(s.members, []);
    assert.equal(s.warningCount, 0);
    assert.equal(s.fingerprint, undefined);
  });

  it('recognises the "republish from the designer" 422', () => {
    assert.equal(suggestsRepublish("search API 'x' has a stored configuration that no longer validates against this platform version: scope. Republish it from the designer, then export again."), true);
    assert.equal(suggestsRepublish("search API 'x' uses graph retrieval but its pipeline 'p' owns no graph folders. Export refused."), false);
  });
});
