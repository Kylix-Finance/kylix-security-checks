import { thirdPage } from './third-page.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as next from './second-page.mjs'
import { digest, parseStrict } from './canonical.mjs'

// Draws the charts of one report from its own files: a web page that works offline, pictures and a page for GitHub.
// The words describe these six cases. If their shape or outcome changes, this stops and the words need a new look.
const must = (ok, what) => { if (!ok) throw new Error(`The page text no longer fits the report: ${what}`) }
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const num = n => n.toLocaleString('en-US')
const same = (a, b) => [...a].sort().join() === [...b].sort().join()
const day = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const minute = t => `${day(t)}, ${t.slice(11, 19)} UTC`
const ACTIONS = [['repay', 'Repay a loan'], ['supply', 'Deposit'], ['withdraw-without-debt', 'Withdraw, if you have no loan'], ['borrow', 'Take a new loan'], ['withdraw-with-debt', 'Withdraw collateral that backs a loan'], ['liquidate', 'Liquidate an unsafe loan']]
// The words were written for exactly these inputs. The signed catalog names their digests.
const INPUTS = {
  'HUB-PRICE-AGREEMENT': 'd997d68f8dc252059790d12f5451a13de664730675d36e7f336c0beb602bbb87',
  'HUB-REPAY-WITHOUT-PRICE': 'bf14a989dcb7bd38f194e69d6df2dfb63e54231f6f88f532905251b7e97358a3',
  'HUB-RESERVE-ORDER': '2dd3cf35c63778171ec4fe93faf5ceac6eda40ce9312b995860132642b18bc6a',
  'HUB-SAME-ASSET-DEPEG': 'cbbc90875a212bd2aa8f1a7ed2debbcd4cadca92e7b0cd54784562005216fa1a',
  'HUB-SETTLEMENT-DELAY': '0e3caf78ce58fbe2333942d8a31db7a5c8a60f43d94ee99c50b189401076cd5b',
  'HUB-UNKNOWN-RECOVERY': 'c7949925e50b703e8a7cfc223966bcc12137593ef21df2a1a73651f08592debf'
}
const LENT = 200000, NEVER_BORROWED = 70000, UNIT = 10n ** 18n

export function facts(dir) {
  const bytes = readFileSync(join(dir, 'data/manifest.json')), manifest = parseStrict(bytes)
  for (const f of manifest.files) must(digest(readFileSync(join(dir, 'data', f.path))) === f.sha256, `${f.path} differs from the manifest`)
  const read = path => parseStrict(readFileSync(join(dir, 'data', path)))
  const seen = id => read(`cases/${id}.json`).observed
  const catalog = read('catalog.json'), attempts = read('results.json').attempts
  const second = manifest.reportId === 'HUB-R0002' ? next.secondFacts(dir, bytes, manifest) : null
  const models = catalog.cases.filter(c => c.evidenceKind === 'model')
  must(attempts.length === catalog.cases.length && attempts.every(a => a.result === 'passed' ||
    (second && a.caseId === 'HUB-SEC-19-SERVICES' && a.result === 'pending')), 'a case did not pass')
  must(same(models.map(c => c.id + c.fixture.sha256), Object.entries(INPUTS).map(([id, sha]) => id + sha)), 'the inputs of a case changed')
  // Only the first report used the broader rule for model coverage.
  if (!second) must(models.length === catalog.cases.length, 'there is evidence other than models')
  const partly = new Set(models.flatMap(c => c.controls))
  must(catalog.controls.every(c => c.requiredEvidence.some(k => k !== 'model')), 'a control needs only a model')

  const delay = seen('HUB-SETTLEMENT-DELAY').runs.map(r => {
    const whole = v => { must(BigInt(v) % UNIT === 0n, 'amounts are not whole'); return Number(BigInt(v) / UNIT) }
    const [paid, owed, lost] = [r.paid, r.remainingDebt, r.outcome.residualShortfall].map(whole)
    must(NEVER_BORROWED + paid + owed + lost === LENT, 'the lenders’ money does not add up')
    return { minutes: r.serviceRestoredAt, cash: NEVER_BORROWED + paid, owed, lost }
  })
  must(delay.at(-1).minutes === 60 && delay.at(-1).lost > 0 && delay.slice(0, -1).every(d => d.lost === 0), 'the delay results')
  const runs = seen('HUB-SAME-ASSET-DEPEG').runs, full = Number(runs[0].lenderValue)
  const usdc = runs.map(r => ({ price: Number(r.price) / 100, left: Number(r.lenderValue) * 100 / full }))
  must(usdc.every(u => Math.abs(u.left - u.price * 100) < 1e-9), 'the USDC results')
  const steps = ['HUB-PRICE-AGREEMENT', 'HUB-REPAY-WITHOUT-PRICE'].flatMap(id => seen(id).steps)
  const good = steps.filter(s => s.usable), bad = steps.filter(s => !s.usable), still = bad[0].allowed
  must(good.every(s => same(s.allowed, ACTIONS.map(a => a[0]))) && bad.every(s => same(s.allowed, still)) && same(still, ACTIONS.slice(0, 3).map(a => a[0])), 'the allowed actions')
  const reserve = seen('HUB-RESERVE-ORDER').outcome
  must(reserve.grossShortfall === '7' && reserve.reservesUsed === '2' && reserve.residualShortfall === '5', 'the reserve example')
  must(seen('HUB-UNKNOWN-RECOVERY').outcome.residualShortfall === null, 'the unknown loss')
  return { second, manifest, digest: digest(bytes), controls: catalog.controls.map(c => ({ ...c, partly: partly.has(c.id) })), partly: partly.size, cases: models.length, delay, usdc, good: good.length, bad: bad.length, still, review: readFileSync(join(dir, 'review.txt'), 'utf8').trim() }
}

const worst = d => `${Math.round(d.delay.at(-1).lost * 100 / LENT)}%`
const titles = d => ({ checks: 'No check is fully proven yet', delay: `Example: liquidations stop for an hour and lenders lose about ${worst(d)}`, price: 'Example: no trusted price, but repaying stays possible', usdc: `Example: USDC falls to $${d.usdc.at(-1).price.toFixed(2)} and lenders lose ${100 - d.usdc.at(-1).left}% of the value`, reserve: 'Example: the reserve pays before lenders' })
const TEXT = {
  notAudit: 'This is not an audit. Kylix chose, wrote and ran these checks. The examples use invented amounts and do not run the contracts.',
  delay: 'Lenders deposited 200,000. The collateral loses 40% of its price in one hour. Each bar shows where the lenders’ money is at the end, by how long liquidations were down.',
  delayNote: 'Money still owed could also be lost if it is not repaid later. The example assumes no buffer, no reserves, payments rounded up to whole units and a second liquidator with enough money at minute 61. Real losses could be larger.',
  priceNote: '“Allowed” covers only the price rule. Other limits can still refuse an action.',
  usdc: 'Loan and collateral are both USDC. Lenders are owed the same number of USDC, but each one is worth less. The bars show the value left at each USDC price.',
  reserve: '100 is owed and only 93 can be recovered. Kylix has 2 in reserve, so lenders lose 5. This example has no buffer, which would pay before the reserve. It tests only that a reserve is counted once.',
  unknown: 'If Kylix does not know how much can be recovered, the report shows the loss as unknown, never as zero.'
}
const checksText = d => `Kylix planned ${d.controls.length} safety checks. This report partly covers ${d.partly} of them, and ${d.controls.length - d.partly} are still open.`
// A model can touch a control whose own evidence list has no model.
const partlyText = d => {
  const other = d.controls.filter(c => c.partly && !c.requiredEvidence.includes('model')).map(c => c.id.slice(4))
  return `“Partly covered” means only that a calculated example touches the check.${other.length ? ` For ${other.join(' and ')}, an example is not even one of the kinds of evidence that the check needs.` : ''}`
}
const priceText = d => `Kylix compares two price sources. In ${d.good} of the ${d.good + d.bad} situations calculated, the price could be used. In the other ${d.bad} it was missing, too old, dated wrongly or the sources disagreed.`
const about = d => `The report describes ${day(d.manifest.observedAt)}. It counts as out of date after ${minute(d.manifest.validUntil)}, or earlier if Kylix changes.`
const release = d => `https://github.com/Kylix-Finance/kylix-security-checks/releases/tag/${d.manifest.reportId}`

export function html(d) {
  const t = titles(d), part = (kind, size, label, text = '') => size ? `<i class="${kind}" style="flex:${size}" title="${esc(label)}">${text}</i>` : ''
  const key = items => `<div class="key">${items.map(([k, label]) => `<span><i class="${k}"></i>${label}</span>`).join('')}</div>`
  const groups = Map.groupBy(d.controls, c => c.question), id = c => c.id.slice(4)
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Kylix security report ${esc(d.manifest.reportId)}</title>
<style>${CSS}${d.second ? next.secondStyle : ''}</style></head><body>
${d.second ? `<header class="band top"><div><p class="issue">Kylix · ${esc(d.manifest.reportId)}</p><h1>${next.secondTitle}</h1><p><b>${next.secondReview}</b></p><p>${about(d)}</p></div>${next.secondGrid(d)}</header>` : `<header class="band top"><div class="two mid"><div><h1>${t.checks}</h1><p>${checksText(d)} ${partlyText(d)}</p><p><b>${TEXT.notAudit}</b></p><p>${about(d)}</p></div>
<div><div class="sq" role="img" aria-label="Partly covered: ${d.controls.filter(c => c.partly).map(id).join(', ')}. The others are open.">${d.controls.map(c => `<i class="${c.partly ? 'half' : ''}" title="${esc(c.question)}">${id(c)}</i>`).join('')}</div>
${key([['box half', `Partly covered: ${d.partly}`], ['box', `Open: ${d.controls.length - d.partly}`]])}</div></div></header>`}
<main>${d.second ? next.secondRows(d) : ''}<div class="band">${d.second ? `<h2>Six calculated examples</h2><p>${next.secondDescription}</p>` : ''}<h2>${t.delay}</h2><p>${TEXT.delay}</p>${key([['cash', 'In cash'], ['owed', 'Still owed by borrowers'], ['lost', 'Lost']])}
${d.delay.map(r => `<div class="row"><b>${r.minutes} min</b><div class="bar">${part('cash', r.cash, `${num(r.cash)} in cash`, num(r.cash))}${part('owed', r.owed, `${num(r.owed)} still owed`)}${part('lost', r.lost, `${num(r.lost)} lost`)}</div><span>${r.lost ? `<b>${num(r.lost)} lost</b>` : `${num(r.owed)} still owed`}</span></div>`).join('\n')}
<p class="note">${TEXT.delayNote}</p></div>
<div class="band line"><h2>${t.price}</h2><p>${priceText(d)}</p>
<table><thead><tr><th>Action</th><th>Price can be used</th><th>Price cannot be used</th></tr></thead><tbody>${ACTIONS.map(([k, name]) => `<tr><td>${name}</td><td class="yes">✓ Allowed</td><td class="${d.still.includes(k) ? 'yes">✓ Allowed' : 'no">✕ Stopped'}</td></tr>`).join('')}</tbody></table><p class="note">${TEXT.priceNote}</p></div>
<div class="band line"><div class="two"><section><h2>${t.usdc}</h2><p>${TEXT.usdc}</p>
${d.usdc.map(u => `<div class="row"><b>$${u.price.toFixed(2)}</b><div class="bar track"><i class="cash" style="width:${u.left}%"></i></div><span>${u.left}% left</span></div>`).join('\n')}</section>
<section><h2>${t.reserve}</h2><p>${TEXT.reserve}</p><div class="bar">${part('cash', 93, '93 recovered', '93')}${part('res', 2, '2 from the reserve')}${part('lost', 5, '5 lost by lenders')}</div>
${key([['cash', 'Recovered: 93'], ['res', 'Reserve: 2'], ['lost', 'Lost by lenders: 5']])}<p>${TEXT.unknown}</p></section></div></div>
${d.second ? '' : `<div class="band line"><h2>What each check must show</h2><p>These are the goals. They are not results.</p><div class="goals">${[...groups].map(([q, cs]) => `<section><h3>${esc(q)}</h3><ul>${cs.map(c => `<li><b>${id(c)}</b><span>${esc(c.expectation)} ${c.partly ? '<b>Partly covered</b>' : '<em>Open</em>'}</span></li>`).join('')}</ul></section>`).join('')}</div></div>` + '\n'}<div class="band top"><h2>What the report says about its own limits</h2><ul class="limits">${d.manifest.limitations.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
<h2>Who reviewed it</h2><p>${esc(d.review)} This note is from Kylix and is not part of the signed report.</p>
<h2>Check the official report</h2><p>This page is only for reading. The signed report is in the JSON files of <a href="${release(d)}">${esc(d.manifest.reportId)}</a>. All ${d.cases} calculated examples gave the expected result.</p><p>Report digest: <code>${d.digest}</code></p></div></main>
</body></html>
`
}

const CSS = `:root{color-scheme:light dark;--bg:#fff;--ink:#10223a;--soft:#4d5d70;--edge:#d9e0e7;--sky:#8fd0f2;--cash:#2a78d6;--owed:#eda100;--lost:#c93a1e;--yes:#1c5fb0;--no:#b02f16}
@media(prefers-color-scheme:dark){:root{--bg:#0f1b2b;--ink:#eaf1f8;--soft:#a9b8c9;--edge:#2b3c50;--sky:#123a56;--cash:#3987e5;--owed:#c98500;--lost:#d03b6a;--yes:#8dbdf5;--no:#ff9a83}}
*{box-sizing:border-box;min-width:0}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,sans-serif;overflow-x:clip}
.band{padding:clamp(28px,4vw,56px) max(5vw,16px)}.band>*{max-width:1080px;margin-inline:auto}.top{background:var(--sky)}.line{border-top:1px solid var(--edge)}
h1,h2,h3{line-height:1.15;margin:0}h1{font-size:clamp(32px,5vw,48px)}h2{font-size:clamp(23px,3vw,30px)}h3{font-size:18px}p{margin:10px 0}*+h2{margin-top:28px}.note,em{color:var(--soft);font-style:normal}
.two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(28px,5vw,60px)}.mid{align-items:center}
.sq{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px}.sq i{aspect-ratio:1;display:grid;place-items:center;font-style:normal;font-weight:600;border:2px solid;border-radius:6px}.half{background:linear-gradient(0deg,var(--cash) 30%,transparent 30%)}
.key{display:flex;flex-wrap:wrap;gap:6px 20px;margin:12px 0}.key span{display:flex;align-items:center;gap:7px}.key i{width:15px;height:15px;border-radius:3px}.box{border:2px solid}
.cash{background:var(--cash)}.owed{background:var(--owed)}.lost{background:var(--lost)}.res{background:var(--ink)}
.row{display:grid;grid-template-columns:62px minmax(0,1fr) 140px;gap:12px;align-items:center;margin:10px 0}.bar{display:flex;gap:2px;height:30px}.bar i{border-radius:3px;font:600 14px/30px system-ui,sans-serif;color:#fff;text-indent:10px;overflow:hidden}.track{background:var(--edge);border-radius:3px}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:10px 8px 10px 0;border-bottom:1px solid var(--edge)}.yes,.no{font-weight:600}.yes{color:var(--yes)}.no{color:var(--no)}
.goals{columns:2;column-gap:clamp(28px,5vw,60px);margin-top:16px}.goals section{break-inside:avoid;margin-bottom:22px}.goals ul{list-style:none;padding:0;margin:8px 0}.goals li{display:flex;gap:12px;padding:8px 0;border-top:1px solid var(--edge)}.goals li>b{flex:0 0 24px}
a{color:inherit}code{overflow-wrap:anywhere}.limits{padding-left:20px}
@media(max-width:640px){.two{grid-template-columns:minmax(0,1fr)}.goals{columns:1}.row{grid-template-columns:56px minmax(0,1fr);gap:4px 10px}.row>span{grid-column:2}}`

// Pictures for GitHub. They have their own white ground, so they read the same in its light and dark theme.
const svg = (height, label, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 ${height}" role="img" aria-label="${esc(label)}" font-family="system-ui,sans-serif" font-size="20" fill="#10223a"><rect width="800" height="${height}" rx="8" fill="#fff"/>${body}</svg>\n`
const COLOR = { cash: '#2a78d6', owed: '#eda100', lost: '#c93a1e', res: '#10223a' }
const box = (x, y, w, h, fill) => `<rect x="${+x.toFixed(2)}" y="${y}" width="${+w.toFixed(2)}" height="${h}" rx="3" fill="${fill}"/>`
const say = (x, y, s, more = '') => `<text x="${x}" y="${y}"${more}>${esc(s)}</text>`
function bar(x, y, width, parts) {
  const total = parts.reduce((n, p) => n + p[1], 0)
  let at = x
  return parts.filter(p => p[1]).map(([k, size, text]) => { const w = width * size / total, out = box(at, y, Math.max(w - 2, 1), 34, COLOR[k]) + (text ? say(+(at + 12).toFixed(2), y + 24, text, ' fill="#fff" font-weight="600"') : ''); at += w; return out }).join('')
}
const legend = (y, items) => items.map(([k, label, x]) => box(x, y - 16, 18, 18, COLOR[k]) + say(x + 26, y, label)).join('')

export function pictures(d) {
  return {
    'checks.svg': d.second ? next.secondGraphic(d) : svg(480, checksText(d), d.controls.map((c, i) => { const x = 24 + i % 6 * 127, y = 24 + Math.floor(i / 6) * 98; return `${c.partly ? box(x, y + 58, 117, 30, COLOR.cash) : ''}<rect x="${x}" y="${y}" width="117" height="88" rx="6" fill="none" stroke="#10223a" stroke-width="2"/>${say(x + 58, y + 42, c.id.slice(4), ' text-anchor="middle" font-weight="600"')}` }).join('') + box(24, 440, 18, 18, COLOR.cash) + say(50, 456, `Partly covered: ${d.partly}`) + '<rect x="260" y="440" width="18" height="18" rx="3" fill="none" stroke="#10223a" stroke-width="2"/>' + say(286, 456, `Open: ${d.controls.length - d.partly}`)),
    'delay.svg': svg(300, titles(d).delay, legend(42, [['cash', 'In cash', 24], ['owed', 'Still owed by borrowers', 160], ['lost', 'Lost', 440]]) + d.delay.map((r, i) => say(24, 94 + i * 44, `${r.minutes} min`, ' font-weight="600"') + bar(110, 70 + i * 44, 490, [['cash', r.cash, num(r.cash)], ['owed', r.owed], ['lost', r.lost]]) + say(612, 94 + i * 44, r.lost ? `${num(r.lost)} lost` : `${num(r.owed)} still owed`, r.lost ? ' font-weight="600"' : '')).join('')),
    'usdc.svg': svg(20 + d.usdc.length * 44, titles(d).usdc, d.usdc.map((u, i) => say(24, 38 + i * 44, `$${u.price.toFixed(2)}`, ' font-weight="600"') + box(110, 14 + i * 44, 520, 34, '#d9e0e7') + box(110, 14 + i * 44, 520 * u.left / 100, 34, COLOR.cash) + say(646, 38 + i * 44, `${u.left}% left`)).join('')),
    'reserve.svg': svg(110, TEXT.reserve, bar(24, 18, 752, [['cash', 93, '93'], ['res', 2], ['lost', 5]]) + legend(88, [['cash', 'Recovered: 93', 24], ['res', 'Reserve: 2', 240], ['lost', 'Lost by lenders: 5', 410]]))
  }
}

export function markdown(d) {
  const t = titles(d), id = d.manifest.reportId
  return `# Kylix security report ${id}

${d.second ? `**${next.secondCounts(d)}** ${next.secondReview}

${about(d)}

![${next.secondCounts(d)}](checks.svg)

${next.secondIntro} ${next.secondCases}

${next.secondTable(d)}` : `**${t.checks}.** ${checksText(d)}

![${checksText(d)}](checks.svg)

${partlyText(d)}

**${TEXT.notAudit}** ${about(d)}

`}## ${t.delay}

${TEXT.delay}

![In cash, still owed and lost for each delay. The table below has the numbers](delay.svg)

| Liquidations down for | In cash | Still owed | Lost |
| --- | --- | --- | --- |
${d.delay.map(r => `| ${r.minutes} minutes | ${num(r.cash)} | ${num(r.owed)} | ${num(r.lost)} |`).join('\n')}

${TEXT.delayNote}

## ${t.price}

${priceText(d)}

| Action | Price can be used | Price cannot be used |
| --- | --- | --- |
${ACTIONS.map(([k, name]) => `| ${name} | ✓ Allowed | ${d.still.includes(k) ? '✓ Allowed' : '**✕ Stopped**'} |`).join('\n')}

${TEXT.priceNote}

## ${t.usdc}

${TEXT.usdc}

![${d.usdc.map(u => `At $${u.price.toFixed(2)}, ${u.left}% of the value is left`).join('. ')}](usdc.svg)

## ${t.reserve}

${TEXT.reserve}

![93 recovered, 2 from the reserve, 5 lost by lenders](reserve.svg)

${TEXT.unknown}

## What the report says about its own limits

${d.manifest.limitations.map(l => `- ${l}`).join('\n')}

## Who reviewed it

${d.review} This note is from Kylix and is not part of the signed report.

## Check the official report

This page is only for reading. The signed report is in the JSON files of [${id}](${release(d)}), and [data](data) holds a copy of the files the charts use. The digest of the official \`manifest.json\` is \`${d.digest}\`.

A test in this repository draws this page again from those files and fails if anything differs.
`
}

export const render = dir => { if (JSON.parse(readFileSync(join(dir, 'data', 'manifest.json'))).reportId === 'HUB-R0003') return thirdPage(dir); const d = facts(dir); return { [`${d.manifest.reportId}.html`]: html(d), 'README.md': markdown(d), ...pictures(d) } }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) { console.error('Usage: node src/report-page.mjs reports/REPORT_ID'); process.exit(2) }
  const dir = resolve(process.argv[2])
  for (const [name, text] of Object.entries(render(dir))) writeFileSync(join(dir, name), text)
}
