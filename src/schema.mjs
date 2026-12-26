import { readFileSync } from 'node:fs'
import Ajv from 'ajv/dist/2020.js'

const ajv = new Ajv({ strict: true, strictRequired: false, allErrors: true, allowUnionTypes: true })
const compiled = new Map()
const load = name => JSON.parse(readFileSync(new URL(`../schema/${name}.json`, import.meta.url)))
ajv.addSchema(load('common'))

export function checkSchema(name, value) {
  if (!compiled.has(name)) compiled.set(name, ajv.compile(load(name)))
  const validate = compiled.get(name)
  if (!validate(value)) {
    const details = validate.errors.slice(0, 3).map(e => `${e.instancePath || '/'} ${e.message}`).join('; ')
    throw new Error(`Record does not match the ${name} schema: ${details}`)
  }
  realDates(value)
  return value
}

// The pattern allows 31 February, and Date would quietly move it into March.
function realDates(value) {
  if (!value || typeof value !== 'object') return
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== 'string') realDates(entry)
    // Only time fields. Free text may say anything.
    else if (/(At|Until|By)$/.test(key) && new Date(entry).toISOString() !== entry.replace('Z', '.000Z')) throw new Error(`${entry} is not a real date`)
  }
}
