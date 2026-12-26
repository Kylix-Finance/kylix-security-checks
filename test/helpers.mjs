import { canonical, digest } from '../src/canonical.mjs'

// Synthetic report: every catalog case has one passing attempt.
export function reportFor(catalog) {
  return {
    schemaVersion: 1,
    campaignId: catalog.campaignId,
    catalogDigest: digest(canonical(catalog)),
    attempts: catalog.cases.map((c, i) => ({
      attemptId: `A-${String(i + 1).padStart(4, '0')}`,
      retryOf: null,
      caseId: c.id,
      controls: c.controls,
      evidenceKind: c.evidenceKind,
      expected: c.expected,
      observed: 'As expected',
      environment: 'synthetic test',
      toolVersions: { node: '22.22.3' },
      command: 'synthetic',
      inputDigest: c.fixture.sha256,
      result: 'passed',
      reason: null,
      disclosure: 'public',
      observedAt: '2026-12-23T00:00:00Z',
      files: [{ path: `cases/${c.id}.json`, size: 2, sha256: digest('{}') }]
    }))
  }
}

// Stands in for a verified Hub record, and for a manifest that lists its files.
export const receiptFor = entry => (entry.artifact ? { status: 'match', record: { purpose: entry.kind === 'scope' ? 'SCOPE' : 'REPORT', campaignId: entry.campaignId, digest: entry.artifact } } : null)
export const manifestStub = (campaignId, reportId, others = ['results']) => canonical({ campaignId, reportId, files: others.map(o => ({ sha256: digest(o) })) })
