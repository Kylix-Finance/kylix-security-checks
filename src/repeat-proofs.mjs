import { readFileSync } from 'node:fs'
import { canonical, parseStrict } from './canonical.mjs'
import { runProofs } from './proof-run.mjs'

const catalog = parseStrict(readFileSync(new URL('../catalog/hub.json', import.meta.url)))
process.stdout.write(canonical(Object.fromEntries(await runProofs(catalog))))
