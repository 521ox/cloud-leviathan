import { mkdir, writeFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { compressDomain } from './pipeline/export.mjs'
import { deckLibrary } from './pipeline/deck.mjs'

const masksOnly = process.argv[3] === '--masks-only'
if (process.argv.length !== (masksOnly ? 4 : 3)) throw new Error('Usage: node art/bake.mjs <rawDir> [--masks-only]')

const output = new URL('../public/models/', import.meta.url)
const rawDir = resolve(process.argv[2])
const domain = basename(rawDir)
if (domain === 'fortress') await deckLibrary(rawDir, new URL('../deck/', output), { masksOnly })
for await (const { lod, bytes } of compressDomain(rawDir, domain)) {
  const filename = `${domain}-lod${lod}.glb`
  await mkdir(output, { recursive: true })
  await writeFile(new URL(filename, output), bytes)
  console.log(`${filename}: ${bytes.length} bytes`)
}
