// Public prose may name controls and revisions, never places, people or credentials.
const PRIVATE = [
  [/\/\/[\w-]+\.|[a-z][a-z0-9+.-]*:\/\/|\bwww\.|\bgithub\.com|\bissues?\/\d/i, 'a link'],
  [/(^|\s)[\w.-]*#\d+/, 'a ticket reference'],
  [/0x[0-9a-f]{40,}|\b[1-9A-HJ-NP-Za-km-z]{46,48}\b/i, 'an account, key or transaction'],
  [/[\w.+-]+@[\w-]+\.\w+/, 'an email address'],
  [/(^|[\s(,])@[\w-]+/, 'an account handle'],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/, 'an IP address'],
  [/(^|[\s"'(])(\/home|\/etc|\/opt|\/var|\/root|~)\//, 'a host path'],
  [/\b(gh[pousr]_|github_pat_|AKIA|sk-|xox[bap]-)|BEGIN [A-Z ]*PRIVATE KEY|\bBearer\s+\S|\b(password|secret|api[_-]?key|token)\s*[:=]/i, 'a credential']
]

export function checkPublicText(value, path = '') {
  if (typeof value === 'string') {
    for (const [pattern, name] of PRIVATE) if (pattern.test(value)) throw new Error(`${path || 'text'} contains ${name}`)
  } else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (!Array.isArray(value)) checkPublicText(key, `${path} key`)
      checkPublicText(item, `${path}/${key}`)
    }
  }
}
