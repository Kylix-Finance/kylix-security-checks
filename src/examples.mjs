import { readFileSync } from 'node:fs'
import { replay } from './replay.mjs'

// The same calculation as src/replay.mjs, printed for people instead of programs.
const root = new URL('../', import.meta.url)
const titles = new Map(JSON.parse(readFileSync(new URL('catalog/hub.json', root))).cases.map(c => [c.id, c.title]))
const { attempts } = replay(root)
attempts.forEach((a, i) => console.log(`${i + 1}. ${titles.get(a.caseId)}\n   Kylix says: ${a.expected}\n   Your computer: ${a.result === 'passed' ? 'the numbers match the recorded ones' : `THE NUMBERS ARE DIFFERENT. ${a.reason}`}\n`))
const same = attempts.filter(a => a.result === 'passed').length
console.log(`${same} of ${attempts.length} examples match the recorded numbers.\nThis checks our calculations. It does not check the live app, and it does not mean that your money is safe.`)
process.exitCode = attempts.length && same === attempts.length ? 0 : 1
