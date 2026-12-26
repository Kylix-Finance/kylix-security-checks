import test from 'node:test'
import assert from 'node:assert/strict'
import { canonical, parseStrict, safePath } from '../src/canonical.mjs'
import { checkFolder } from '../src/manifest.mjs'

test('canonical bytes sort keys and end with one line feed', () => {
  assert.equal(canonical({ b: 1, a: [{ d: null, c: 'é' }] }), '{"a":[{"c":"é","d":null}],"b":1}\n')
  for (const bad of [{ a: undefined }, { a: 1.5 }, { a: 2 ** 60 }, { a: NaN }]) assert.throws(() => canonical(bad))
})
test('duplicate keys are rejected at any depth, including escaped spellings', () => {
  for (const bad of ['{"a":1,"a":2}', '{"x":[{"a":1,"\\u0061":2}]}', '{"a":1} x', '\ufeff{}', '{"__proto__":1}', '{"a":1.5}']) {
    assert.throws(() => parseStrict(bad), undefined, bad)
  }
  assert.deepEqual(parseStrict('{"a":"{\\"a\\":1,\\"a\\":2}","b":[1,{"a":2}]}'), { a: '{"a":1,"a":2}', b: [1, { a: 2 }] })
  assert.throws(() => parseStrict(Buffer.from([0x22, 0xff, 0x22])))
})
test('unsafe file paths are rejected', () => {
  for (const bad of ['../a', '/a', 'a/../b', 'a//b', './a', 'a\\b', 'C:a', '', 'a/', '.', 'a\u0000b', 'a/.git/x']) {
    assert.throws(() => safePath(bad), undefined, JSON.stringify(bad))
  }
  assert.equal(safePath('files/results.json'), 'files/results.json')
})

test('report files fit in one folder with the manifest on any system', () => {
  checkFolder(['catalog.json', 'cases/one.json', 'cases/two.json', 'console.json'])
  for (const bad of [['manifest.json'], ['MANIFEST.JSON'], ['manifest.json.'], ['manifest.json/a'], ['a.json', 'A.json'], ['a', 'a/b'], ['a./b'], ['A', 'a/b'], ['Evidence/one.json', 'evidence/two.json'], ['cases/NUL.json'], ['../a']]) {
    assert.throws(() => checkFolder(bad), undefined, JSON.stringify(bad))
  }
})
