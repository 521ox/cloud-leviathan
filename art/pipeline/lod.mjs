import { compactPrimitive, weldPrimitive } from '@gltf-transform/functions'
import { MeshoptSimplifier } from 'meshoptimizer'
import { Triangle, Vector3 } from 'three'

// Seed with coincident positions for whole leaves, or split Blender vertices
// to follow chart connectivity without joining across UV/normal seams.
function components(prim, parents) {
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

// Permissive collapses can select corners from unrelated UV islands. Keep
// the reduced geometry, but give each such face one coherent source triangle.
// Search only the original wedges incident on the surviving positions, within
// this material. Cyclic matches retain winding and prefer the same facing.
function transferCharts(prim, result) {
  const positions = prim.getAttribute('POSITION').getArray()
  const points = MeshoptSimplifier.generatePositionRemap(positions, 3)
  const { indices, root } = components(prim, Uint32Array.from(points, (_, i) => i))
  const incident = []
  for (let i = 0; i < indices.length; i++) (incident[points[indices[i]]] ??= []).push(i)
  const source = result.slice()
  const face = new Triangle(), candidate = new Triangle(), normal = new Vector3(), direction = new Vector3()
  function load(t, a, b, c) {
    t.a.fromArray(positions, 3 * a)
    t.b.fromArray(positions, 3 * b)
    t.c.fromArray(positions, 3 * c)
  }
  for (let i = 0; i < result.length; i += 3) {
    const a = result[i], b = result[i + 1], c = result[i + 2]
    if (root(a) === root(b) && root(a) === root(c)) continue
    load(face, a, b, c)
    face.getNormal(normal)
    const area = face.getArea()
    let best = Infinity
    for (let k = 0; k < 3; k++) {
      for (const corner of incident[points[result[i + k]]]) {
        const start = corner - corner % 3, offset = corner % 3 + 3 - k
        const x = indices[start + offset % 3], y = indices[start + (offset + 1) % 3], z = indices[start + (offset + 2) % 3]
        load(candidate, x, y, z)
        const cost = face.a.distanceToSquared(candidate.a) + face.b.distanceToSquared(candidate.b)
          + face.c.distanceToSquared(candidate.c) + area * (1 - normal.dot(candidate.getNormal(direction)))
        if (cost < best) {
          best = cost
          source[i] = x; source[i + 1] = y; source[i + 2] = z
        }
      }
    }
  }
  // A position may now have different UVs on either side of a seam. Re-index
  // full tuples so skin weights and vertex tints stay with their positions.
  for (const semantic of prim.listSemantics()) {
    const attr = prim.getAttribute(semantic), data = attr.getArray(), size = attr.getElementSize()
    const map = semantic.startsWith('TEXCOORD_') ? source : result
    const values = new data.constructor(map.length * size)
    for (let i = 0; i < map.length; i++) {
      for (let j = 0; j < size; j++) values[i * size + j] = data[map[i] * size + j]
    }
    prim.setAttribute(semantic, attr.clone().setArray(values))
  }
  prim.setIndices(null)
  weldPrimitive(prim)
}

function simplifySolid(prim, lod, starfall, ship) {
  const indices = new Uint32Array(prim.getIndices().getArray())
  const positions = prim.getAttribute('POSITION').getArray()
  const uv = (prim.getAttribute('TEXCOORD_1') ?? prim.getAttribute('TEXCOORD_0')).getArray()
  const medium = lod === 1
  const surface = prim.getMaterial().getName()
  // Mobile uses LOD1 up close. Keep the bent skin, projected plate seams,
  // cast shoes and narrow trim lanes; reduce repetitive hardware separately.
  if (surface === 'study_pane' || (medium && ['study_enamel', 'study_trim', 'study_navy', 'study_cast', 'study_lamp'].includes(surface))) return indices
  const ratio = surface.startsWith('study_') ? (medium ? .43 : .13)
    : starfall ? (medium ? .58 : .27) : ship ? (medium ? .23 : .055)
    : surface === 'captain' ? (medium ? .54 : .045) : (medium ? .36 : .075)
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
  // Protect the edges that carry large stretches of baked detail. Locking
  // every split on the tiny bevels would prevent most of the reduction.
  if (!starfall) {
    locks ??= new Uint8Array(positions.length / 3)
    if (surface === 'captain') {
      // Preserve the hinge between the belt and the opening front edges.
      // A long collapse here bridges the thigh at peak knee lift.
      for (let i = 0; i < locks.length; i++) {
        const x = Math.abs(positions[i * 3]), y = positions[i * 3 + 1], z = positions[i * 3 + 2]
        if (y > .765 && y < 1.06 && z < -.116 && x < .25) locks[i] = 1
        // LOD1 is also the close portrait on touch devices. Preserve the
        // thin layered lids, irises, facial hair and overlapping cravat folds.
        if (medium && y > 1.455 && y < 1.755 &&
            ((x < .085 && z < -.06) || (x < .055 && z < -.01) || (x < .12 && y < 1.59 && z < -.1))) locks[i] = 1
      }
    }
    for (let i = 0; i < indices.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const a = indices[i + k], b = indices[i + (k + 1) % 3]
        if (Math.hypot(uv[2 * a] - uv[2 * b], uv[2 * a + 1] - uv[2 * b + 1]) > (medium ? .06 : .12)) {
          locks[a] |= 2; locks[b] |= 2
        }
      }
    }
  }
  const target = 3 * Math.max(1, Math.round(indices.length / 3 * ratio))
  // Allow split edges and small disconnected ornaments to collapse in the fleet.
  // Select existing positions with their original colors and skin influences.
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
        const { indices, root } = components(prim, MeshoptSimplifier.generatePositionRemap(prim.getAttribute('POSITION').getArray(), 3))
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
      if (!starfall) {
        transferCharts(prim, result)
      } else if (result.length) {
        prim.setIndices(prim.getIndices().clone().setArray(result))
        compactPrimitive(prim)
      } else {
        prim.dispose()
      }
    }
    if (!mesh.listPrimitives().length) mesh.dispose()
  }
}
