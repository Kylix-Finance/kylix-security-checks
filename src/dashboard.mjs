import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { facts } from './report-page.mjs'
import { thirdFacts } from './third-page.mjs'

const releases = 'https://github.com/Kylix-Finance/kylix-security-checks/releases'
const notes = {
  'HUB-R0001': {
    title: 'Six economic simulations',
    detail: 'The first report explored price interruptions, liquidation delays and how reserves absorb losses.'
  },
  'HUB-R0002': {
    title: 'Contract tests, Hub transactions and app observations',
    detail: 'We checked a USDC deposit and a withdrawal without debt on Hub. This report includes no live loan, repayment or interest measurement. Recovery across all services remains unmeasured.'
  },
  'HUB-R0003': {
    title: 'Partial report on the lending code changed on 30 December 2026',
    detail: '**This is a partial report.** Only 35 of its 52 cases have evidence, and it names every gap. It covers the lending code active since 30 December 2026. It shows no real loan, repayment, interest or withdrawal of DOT or USDt on Hub. Those were checked only in local tests. The deposits and the withdrawal it checked on Hub took place before that change.\n\n**Kylix has changed since this report was signed.** The browser file of the public app and the minimum governance delay are different now, so some live checks of this report no longer match. The signed report itself is unchanged. [What changed and what you can still verify](docs/verify.md#changes-after-hub-r0003)'
  }
}

const date = iso => new Date(iso).toLocaleDateString('en-GB', { dateStyle: 'medium', timeZone: 'UTC' })

function entry(id) {
  if (!/^HUB-R\d{4}$/.test(id) || !notes[id]) throw Error('Review the report summary for ' + id)
  const report = id === 'HUB-R0003' ? thirdFacts('reports/' + id) : facts('reports/' + id)
  const { manifest, controls, partly, second = report } = report
  if (manifest.reportId !== id) throw Error('Report ID mismatch')
  // R1 counted any model touching a check. R2 counts eligible evidence only.
  const counts = id === 'HUB-R0001'
    ? [0, partly, controls.length - partly]
    : ['passed', 'partial', 'pending'].map(key => second.summary.find(s => s.key === key).n)
  if (counts.reduce((a, b) => a + b) !== controls.length) throw Error('Review coverage categories')
  return { id, counts, day: date(manifest.observedAt), until: manifest.validUntil, ...notes[id] }
}

function chart(rows) {
  const labels = ['Passed in scope', 'Partial', 'Pending']
  const colors = ['#56ddb4', '#ffce78', '#c7d2df']
  const height = 54 + rows.length * 53
  const legend = labels.map((label, i) =>
    `<g transform="translate(${[20, 285, 500][i]} 30)"><rect y="-15" width="16" height="16" rx="4" fill="${colors[i]}"/><text x="25" fill="white">${label}</text></g>`)
  const bars = rows.map(({ id, counts }, i) => {
    let x = 157
    const total = counts.reduce((a, b) => a + b)
    const parts = counts.map((n, k) => {
      if (!n) return ''
      const width = 520 * n / total
      const part = `<rect x="${x}" width="${width - 2}" height="38" rx="5" fill="${colors[k]}"/><text x="${x + width / 2 - 1}" y="26" text-anchor="middle">${n}</text>`
      x += width
      return part
    })
    return `<g transform="translate(0 ${50 + i * 53})"><text x="18" y="26" fill="white">${id}</text>${parts.join('')}</g>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 696 ${height}" font-family="sans-serif" font-size="19" font-weight="bold" fill="#112c24">
<title>Evidence coverage by report</title>
<rect width="696" height="${height}" rx="12" fill="#10211e"/>
${legend.join('\n')}
${bars.join('\n')}
</svg>\n`
}

export function dashboard(readme) {
  const rows = readdirSync('reports').sort().reverse().map(entry)
  const { id, day, detail, until, counts } = rows[0]
  const history = rows.map(r =>
    `| [${r.id}](reports/${r.id}/README.md) | ${r.day} | ${r.title} | [Files](${releases}/tag/${r.id}) |`)
  const alt = rows.map(r => `${r.id} had ${r.counts[0]} passed in scope, ${r.counts[1]} partial and ${r.counts[2]} pending.`).join(' ')
  const section = `<!-- reports:start -->
**[Read ${id} →](reports/${id}/README.md)** · [Report history](#report-history) · [Download offline HTML](${releases}/download/${id}/${id}.html)

## Latest published assessment · ${day}

${detail}

| Passed in the examples tested | Partially checked | Awaiting evidence |
| :---: | :---: | :---: |
| **${counts[0]}** | **${counts[1]}** | **${counts[2]}** |

Kylix designed and ran these checks. No human audited the code. You could lose some or all of your deposit. [Explore the risk simulations](docs/simulations.md).

This assessment expires on ${date(until)} at ${until.slice(11, 19)} UTC, or sooner if a relevant change occurs.

## Report history

| Report | Assessed | What changed | Release |
| --- | --- | --- | --- |
${history.join('\n')}

![${alt}](docs/images/coverage.svg)

The first report counted every check a simulation touched. From the second report, simulations count only where the check calls for one. The bars show evidence coverage. They do not measure the likelihood of loss. [How we count checks](docs/technical.md#third-campaign)
<!-- reports:end -->`
  const block = /<!-- reports:start -->[\s\S]*?<!-- reports:end -->/
  if (!block.test(readme)) throw Error('Missing README report section')
  return { 'README.md': readme.replace(block, section), 'docs/images/coverage.svg': chart(rows) }
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [path, body] of Object.entries(dashboard(readFileSync('README.md', 'utf8')))) writeFileSync(path, body)
}
