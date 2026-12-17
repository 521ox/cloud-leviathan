import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { build } from 'vite'
import { assetUrl } from '../src/assetUrl.ts'

test('built 3D URLs change only with the corresponding file', async t => {
  const publicDir = await mkdtemp(join(tmpdir(), 'leviathan-assets-'))
  t.after(() => rm(publicDir, { recursive: true }))
  const model = 'new/nested/hull.glb', texture = 'new/hull.ktx2'
  await mkdir(join(publicDir, 'new/nested'), { recursive: true })
  await writeFile(join(publicDir, texture), 'paint')
  await writeFile(join(publicDir, 'license.txt'), 'license')
  assert.equal(assetUrl(model), `./${model}`)

  async function bundle(bytes) {
    await writeFile(join(publicDir, model), bytes)
    const { output } = await build({ publicDir, logLevel: 'error', build: {
      write: false, rolldownOptions: { input: 'src/assetUrl.ts', preserveEntrySignatures: 'strict' },
    } })
    const entry = output.find(item => item.type === 'chunk' && item.isEntry)
    const { assetUrl } = await import(`data:text/javascript,${encodeURIComponent(entry.code)}`)
    const files = output.filter(item => item.type === 'asset')
    assert.equal(files.length, 3)
    for (const [path, content] of [[model, bytes], [texture, 'paint']]) {
      assert.match(assetUrl(path), /^\.\/assets\//)
      const file = files.find(item => `./${item.fileName}` === assetUrl(path))
      assert.equal(Buffer.from(file.source).toString(), content)
    }
    assert.ok(files.some(item => item.fileName === 'license.txt'))
    assert.throws(() => assetUrl('missing.glb'), /missing\.glb/)
    return assetUrl
  }
  const first = await bundle('old'), next = await bundle('new')
  assert.notEqual(first(model), next(model))
  assert.equal(first(texture), next(texture))
})
