import { copyFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'
import { cloneDocument, prune, quantize, reorder, weld } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import { reduceGeometry } from './lod.mjs'
import { bindBakes } from './surfaces.mjs'

export async function copyBasis() {
  const source = new URL(import.meta.resolve('three/addons/libs/basis/README.md'))
  const target = new URL('../../public/basis/', import.meta.url)
  await mkdir(target, { recursive: true })
  for (const file of ['basis_transcoder.js', 'basis_transcoder.wasm', 'README.md']) {
    await copyFile(new URL(file, source), new URL(file, target))
  }
  await copyFile(new URL(import.meta.resolve('@gpu-tex-enc/basis/LICENSE')), new URL('LICENSE', target))
}

function removeRestChannels(root, captain) {
  for (const clip of root.listAnimations()) {
    const removed = new Set()
    for (const channel of clip.listChannels()) {
      const node = channel.getTargetNode()
      const path = channel.getTargetPath()
      const rest = { translation: node.getTranslation(), rotation: node.getRotation(), scale: node.getScale() }[path]
      const sampler = channel.getSampler()
      if (!rest || sampler.getInterpolation() === 'CUBICSPLINE') continue
      const keys = sampler.getOutput().getArray()
      // Blender's static keys differ from node TRS by up to 3.82e-6. Tolerate
      // that export noise only after proving every key is exactly identical.
      const staticRest = keys.every((v, i) => v === keys[i % rest.length]) &&
        rest.every((v, i) => Math.abs(v - keys[i]) < 1e-5)
      // Blender decomposes the navigator's unkeyed local matrices with
      // frame-dependent noise. Keep hip motion and raised cap translations.
      const bindOnly = captain && path !== 'rotation' && node.getName() !== 'hips' &&
        keys.every((v, i) => Math.abs(v - rest[i % rest.length]) < 3e-5)
      if (staticRest || bindOnly) {
        removed.add(sampler)
        channel.dispose()
      }
    }
    for (const channel of clip.listChannels()) removed.delete(channel.getSampler())
    for (const sampler of removed) sampler.dispose()
  }
}

export async function* compressDomain(rawDir, domain) {
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready])
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
  const source = await io.read(join(rawDir, `${domain}.glb`))
  const starfall = domain === 'starfall'
  const root = source.getRoot()
  if (domain === 'leviathan' || domain === 'captain') removeRestChannels(root, domain === 'captain')
  const staticLeaves = domain === 'fortress' || domain === 'islands'
  const ship = domain === 'fortress' || domain === 'leviathan'
  const names = root.listMaterials().map(material => material.getName()).sort()
  if (starfall && names.join(',') !== 'bark,column,leaf,rock') {
    throw new Error(`Expected Blender materials bark, column, leaf, rock; received: ${names.join(', ')}`)
  }
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4 || !prim.getMaterial() || !prim.getAttribute('NORMAL') || !prim.getAttribute('TEXCOORD_0')) {
        throw new Error(`${mesh.getName()} requires triangles with material, normals and UVMap`)
      }
      if (prim.getMaterial().getName().startsWith('study_')) {
        // Quantize() skips UVs beyond [0,1]. Snap repeated coordinates to
        // quarter-texel precision on the largest sheet before Meshopt packing.
        const tile = prim.getAttribute('TEXCOORD_0').getArray()
        for (let i = 0; i < tile.length; i++) tile[i] = Math.round(tile[i] * 8192) / 8192
      }
    }
  }
  await source.transform(weld({ overwrite: false }))
  for (const lod of [0, 1, 2]) {
    const doc = cloneDocument(source)
    if (lod) reduceGeometry(doc, lod, starfall, ship)
    await bindBakes(doc, rawDir, lod, starfall, ship)
    // Keep original joint indices and weights on all three delivery meshes.
    const compact = lod > 0 && (staticLeaves || domain === 'leviathan')
    await doc.transform(
      quantize({ pattern: starfall || staticLeaves || domain === 'captain' ? /^(POSITION|NORMAL|TANGENT|TEXCOORD_|COLOR_)/ : /^(NORMAL|TANGENT|TEXCOORD_|COLOR_)/, normalizeWeights: false,
        quantizePosition: compact ? 13 : 15, quantizeTexcoord: compact ? 12 : 14,
        quantizeNormal: compact ? 8 : 10, quantizeColor: 8, cleanup: false }),
      reorder({ encoder: MeshoptEncoder, target: 'size', cleanup: false }),
      prune({ keepLeaves: true, keepAttributes: true, keepSolidTextures: true, keepIndices: true }),
    )
    doc.createExtension(EXTMeshoptCompression).setRequired(true)
      .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
    yield { lod, bytes: await io.writeBinary(doc) }
  }
}
