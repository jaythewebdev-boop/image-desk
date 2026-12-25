import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { analyze } from '../src/lib/metadata.ts'

for (const ext of ['jpg', 'png', 'webp']) {
  test('removes metadata and produces a verifiable ' + ext, async () => {
    const input = await readFile(new URL('./fixtures/sample.' + ext, import.meta.url))
    const result = analyze(input)
    assert.ok(result.cleaned)
    assert.ok(result.findings.length > 0)
    const check = analyze(result.cleaned)
    assert.ok(check.cleaned)
    assert.equal(check.findings.length, 0)
    assert.deepEqual(check.cleaned, result.cleaned)
  })
}
test('rejects unsupported and truncated input', () => {
  assert.equal(analyze(new Uint8Array([1, 2, 3])).cleaned, null)
  assert.equal(analyze(new Uint8Array([255, 216, 255, 225, 0, 50])).cleaned, null)
})
