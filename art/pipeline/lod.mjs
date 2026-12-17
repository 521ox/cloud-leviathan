import { compactPrimitive } from '@gltf-transform/functions'
import { MeshoptSimplifier } from 'meshoptimizer'

// Blender splits vertices at UV and normal seams. Join coincident positions only
// for connectivity, retaining the original split attributes for rendering.
function leafComponents(prim) {
  const parents = MeshoptSimplifier.generatePositionRemap(prim.getAttribute('POSITION').getArray(), 3)
  function root(i) {
    while (parents[i] !== i) {
      parents[i] = parents[parents[i]]
      i = parents[i]
    }
    return i
  }
  const indices = prim.getIndices().getArray()
  for (let i = 0; i < indices.length; i += 3) {
    const a = root(indices[i])
    parents[root(indices[i + 1])] = a
    parents[root(indices[i + 2])] = a
  }
  return { indices, root }
}

function simplifySolid(prim, lod, starfall, ship) {
  const indices = new Uint32Array(prim.getIndices().getArray())
  const positions = prim.getAttribute('POSITION').getArray()
  const uv = prim.getAttribute('TEXCOORD_0').getArray()
  const medium = lod === 1
  const ratio = starfall ? (medium ? .58 : .27) : ship ? (medium ? .23 : .055) : (medium ? .36 : .075)
  // Anchor each ship part's outermost points, including thin flag tips and gun muzzles.
  let locks = null
  if (ship) {
    locks = new Uint8Array(positions.length / 3)
    for (let axis = 0; axis < 3; axis++) {
      let min = axis, max = axis
      for (let i = axis + 3; i < positions.length; i += 3) {
        if (positions[i] < positions[min]) min = i
        if (positions[i] > positions[max]) max = i
      }
      locks[Math.floor(min / 3)] = locks[Math.floor(max / 3)] = 1
    }
    // A locked point can still lose all incident faces during a collapse.
    const tips = locks.slice()
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2]
      if (tips[a] || tips[b] || tips[c]) locks[a] = locks[b] = locks[c] = 1
    }
  }
  const target = 3 * Math.max(1, Math.round(indices.length / 3 * ratio))
  // Allow split edges and small disconnected ornaments to collapse in the fleet.
  // Select original vertices so UVs, colors and skin influences travel together.
  const weight = starfall ? .5 : medium ? .12 : .025
  const error = starfall ? (medium ? .008 : .025) : (medium ? .02 : .12)
  const [result] = MeshoptSimplifier.simplifyWithAttributes(
    indices, positions, 3, uv, 2, [weight, weight], locks, target, error,
    starfall ? ['LockBorder', 'PreserveFolds'] : ship ? ['Permissive'] : ['Permissive', 'Prune'],
  )
  return result.length ? result : indices
}

export function reduceGeometry(doc, lod, starfall, ship) {
  let ordinal = 0
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      let result
      if (starfall && prim.getMaterial().getName() === 'leaf') {
        const { indices, root } = leafComponents(prim)
        const keep = new Map()
        // A fixed low-discrepancy sequence makes distant sets nested and spreads
        // survivors across the canopy even when leaves are ordered along a twig.
        result = indices.filter(index => {
          const id = root(index)
          if (!keep.has(id)) keep.set(id, (ordinal++ * .61803398875) % 1 < (lod === 1 ? .66 : .34))
          return keep.get(id)
        })
      } else {
        result = simplifySolid(prim, lod, starfall, ship)
      }
      if (result.length) {
        prim.setIndices(prim.getIndices().clone().setArray(result))
        compactPrimitive(prim)
      } else {
        prim.dispose()
      }
    }
    if (!mesh.listPrimitives().length) mesh.dispose()
  }
}
