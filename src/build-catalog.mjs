import { suiteBytes } from './suite.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
import { canonical, digest, parseStrict } from './canonical.mjs'
import { buildCatalog } from './catalog.mjs'

const root = new URL('../', import.meta.url)
writeFileSync(new URL('evidence/suite.json', root), suiteBytes())
const bytes = canonical(buildCatalog(parseStrict(readFileSync(new URL('catalog/source.json', root))), root))
writeFileSync(new URL('catalog/hub.json', root), bytes)
console.log(digest(bytes))
