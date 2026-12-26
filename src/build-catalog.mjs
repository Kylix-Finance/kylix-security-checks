import { readFileSync, writeFileSync } from 'node:fs'
import { canonical, digest, parseStrict } from './canonical.mjs'
import { buildCatalog } from './catalog.mjs'

const root = new URL('../', import.meta.url)
const bytes = canonical(buildCatalog(parseStrict(readFileSync(new URL('catalog/source.json', root))), root))
writeFileSync(new URL('catalog/hub.json', root), bytes)
console.log(digest(bytes))
