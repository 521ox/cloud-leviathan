// One-time migration for a baked fortress (including parallel deck revisions).
// Repack the surviving quantized buffers without simplifying or re-encoding KTX2.
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'
import { prune } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import { writeFile } from 'node:fs/promises'

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready])
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder,
})
for (const lod of [0, 1, 2]) {
  const file = `public/models/fortress-lod${lod}.glb`
  const doc = await io.read(file), root = doc.getRoot()
  const captain = root.listNodes().find(n => n.getName() === 'captain')
  if (!captain) continue
  const removed = new Set()
  captain.traverse(n => removed.add(n))
  for (const animation of root.listAnimations()) {
    if (!animation.listChannels().every(c => removed.has(c.getTargetNode()))) throw Error('Unexpected deck animation')
    animation.dispose()
  }
  for (const node of removed) node.dispose()
  await doc.transform(prune({ keepLeaves: true, keepAttributes: true, keepSolidTextures: true, keepIndices: true }))
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
  await writeFile(file, await io.writeBinary(doc))
}
