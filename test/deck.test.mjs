import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import { ClampToEdgeWrapping, Group, Matrix4, Mesh, RepeatWrapping, Texture, Triangle, Vector3 } from 'three/webgpu'
import { DeckLibrary } from '../src/fleet/deck.ts'
import { parts } from '../src/data/modules.ts'

test('deck finishes stream once with repeating relief and clamped wear on every tier', async () => {
  for (const tier of ['high', 'medium', 'low']) {
    const library = new DeckLibrary(), maps = new Map(), disposed = new Set()
    await library.load({ async loadAsync(path) {
      const bytes = await readFile(`public/${path}`)
      assert.equal(bytes.toString('ascii', 1, 7), 'KTX 20')
      const width = bytes.readUInt32LE(20), height = bytes.readUInt32LE(24)
      assert.ok(Math.min(width, height) >= 512, path)
      assert.equal(bytes.readUInt32LE(40), Math.floor(Math.log2(Math.max(width, height))) + 1)
      const map = new Texture()
      map.addEventListener('dispose', () => disposed.add(path))
      assert.ok(!maps.has(path))
      maps.set(path, map)
      return map
    } }, tier)
    for (const [path, map] of maps) {
      const mode = path.endsWith('joinery.ktx2') ? ClampToEdgeWrapping : RepeatWrapping
      assert.equal(map.wrapS, mode); assert.equal(map.wrapT, mode)
    }
    for (const key of ['oak','navy','brass','cast','enamel','trim']) {
      const paint = library.paints.get(`study_${key}`)
      assert.ok(paint.normalNode && paint.roughnessNode && paint.aoNode && paint.colorNode, key)
    }
    const pane = library.paints.get('study_pane')
    assert.ok(pane.transparent && !pane.depthWrite && pane.opacityNode)
    assert.ok(library.paints.get('study_lamp').emissiveNode)
    assert.ok(library.paints.get('study_jewel').emissiveNode)
    const standard = library.paints.get('study_standard'), pennant = library.paints.get('study_pennant')
    assert.ok(standard.positionNode && pennant.positionNode && standard.positionNode !== pennant.positionNode)
    // A culled kit can contain multiple fittings using the same finish. Warm
    // each final material once per shadow path, without changing the previews.
    const kit = new Group()
    for (const name of [...library.paints.keys(), 'study_brass', 'deckwork']) {
      const mesh = new Mesh()
      mesh.material.name = name
      kit.add(mesh)
    }
    const samples = library.programs(kit, tier).children
    assert.equal(samples.length, library.paints.size * (tier === 'low' ? 1 : 2))
    for (const paint of library.paints.values()) {
      const variants = samples.filter(s => s.material === paint)
      assert.deepEqual(variants.map(s => s.receiveShadow).sort(), tier === 'low' ? [false] : [false,true])
      const source = kit.children.find(m => m.material.name === paint.name)
      assert.notEqual(source.material, paint)
      assert.ok(variants.every(s => !s.frustumCulled && s.geometry === source.geometry))
    }
    const enamel = library.paints.get('study_enamel'), enemy = enamel.clone()
    enemy.color.setRGB(1,.59,.45)
    assert.deepEqual(enamel.color.toArray(), [1,1,1])
    assert.equal(enemy.normalNode, enamel.normalNode)
    enemy.dispose()
    library.dispose()
    assert.equal(disposed.size, maps.size)
  }
})

function checkBoards(node, prim) {
  const matrix = new Matrix4().fromArray(node.getWorldMatrix())
  const pos = prim.getAttribute('POSITION'), tile = prim.getAttribute('TEXCOORD_0')
  const indices = prim.getIndices().getArray(), courses = new Set()
  const point = i => new Vector3().fromArray(pos.getElement(i, [])).applyMatrix4(matrix)
  let area = 0
  for (let i=0;i<indices.length;i+=3) {
    // A reduced vertical skirt can share an edge with the walking plane.
    const tri = Array.from(indices.subarray(i,i+3),point)
    if (tri.some(p => Math.abs(p.y)>.005)) continue
    area += new Triangle(...tri).getArea()
    for (let j=0;j<3;j++) {
      const k = (j+1)%3, a = tri[j], b = tri[k]
      if (Math.abs(a.x-b.x)>.005 || Math.abs(a.z-b.z)<2) continue
      const [u,v] = tile.getElement(indices[i+j], []), [s,t] = tile.getElement(indices[i+k], [])
      assert.ok(Math.abs(u-s)<.001, 'oak grain must run along the plank')
      assert.ok(Math.abs(6*Math.abs(v-t)-Math.abs(a.z-b.z))<.01, 'six-metre grain repeat')
      courses.add(Math.floor(a.x*2))
    }
  }
  assert.ok(area > 24*40*.88, 'walking surfaces retain deck coverage after bevels, joints and the hatch cut')
  assert.equal(courses.size, 48)
}

function checkPanes(node, prim, centerZ, height, sides) {
  const matrix = new Matrix4().fromArray(node.getWorldMatrix())
  const pos = prim.getAttribute('POSITION'), indices = prim.getIndices().getArray()
  const bays = new Set()
  for (let i=0;i<indices.length;i+=3) {
    const tri = new Triangle(...Array.from(indices.subarray(i,i+3), j =>
      new Vector3().fromArray(pos.getElement(j, [])).applyMatrix4(matrix)))
    const center = tri.getMidpoint(new Vector3()), normal = tri.getNormal(new Vector3())
    if (Math.abs(center.y-height)>.5 || tri.getArea()<.15) continue
    if (center.x*normal.x+(center.z-centerZ)*normal.z<=0) continue
    const bay = Math.round(Math.atan2(-normal.z,normal.x)*sides/(2*Math.PI))
    bays.add((bay+sides)%sides)
  }
  assert.equal(bays.size,sides,`missing outward glazing at height ${height}`)
}

test('every fortress pivot uses the shared dual-UV finishes across LODs', async () => {
  await MeshoptDecoder.ready
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
  const library = new DeckLibrary()
  await library.load({loadAsync: async () => new Texture()}, 'medium')
  const exactLayers = new Map([
    ['deck', ['brass','cabin','cast','lamp','navy','oak','pane','trim']],
    ['turbine', ['brass','cast','navy','trim']],
    ['rotor', ['brass','enamel','navy']],
  ])
  const required = ['deck','bridge','wheel','helm','hatch','hatch_lid','rotor','turret_base','turret_barrel',
    'flak_base','flak_barrel','grapple','ore','treasure','chest_lid','wreck','trolley',...parts]
  let names
  for (const lod of [0,1,2]) {
    const root = (await io.read(`public/models/fortress-lod${lod}.glb`)).getRoot()
    const seen = new Map(), textures = new Set()
    for (const node of root.listNodes()) for (const p of node.getMesh()?.listPrimitives() ?? []) {
      const m = p.getMaterial()
      const pivot = node.getParentNode().getName()
      assert.ok(library.paints.has(m.getName()), `${pivot}: unresolved ${m.getName()}`)
      const tile = p.getAttribute('TEXCOORD_0'), mask = p.getAttribute('TEXCOORD_1')
      assert.equal(tile.getCount(), mask.getCount())
      assert.ok(mask.getMin([]).every(x => x >= 0))
      for (const info of [m.getBaseColorTextureInfo(),m.getNormalTextureInfo(),m.getOcclusionTextureInfo()]) {
        assert.equal(info.getTexCoord(), 1)
      }
      if (pivot === 'deck' && m.getName() === 'study_oak') checkBoards(node, p)
      if (m.getName() === 'study_pane' && pivot === 'deck') {
        checkPanes(node,p,17,2.56,8)
        checkPanes(node,p,17,7.04,12)
      }
      if (m.getName() === 'study_pane' && pivot === 'watch') checkPanes(node,p,0,6.53,10)
      if (m.getName() === 'study_trim') {
        assert.ok(tile.getMin([])[1] > 0 && tile.getMax([])[1] < 1)
      }
      for (const map of [m.getBaseColorTexture(),m.getNormalTexture(),m.getOcclusionTexture()]) textures.add(map)
      seen.set(node.getName(), [pivot, m.getName().slice(6)])
    }
    assert.equal(textures.size, 3)
    for (const pivot of required) {
      const actual = [...seen.values()].filter(([p]) => p === pivot).map(([,layer]) => layer)
      const expected = exactLayers.get(pivot)
      if (expected) {
        assert.deepEqual(actual.sort(), expected, `${pivot} finishes at LOD${lod}`)
        continue
      }
      assert.ok(actual.length, `missing ${pivot} at LOD${lod}`)
      if ([...parts,'bridge','helm','hatch','hatch_lid','turret_barrel','flak_barrel','treasure','wreck'].includes(pivot)) {
        assert.ok(actual.includes('trim'), `${pivot} lacks fitted trim`)
      }
      if (pivot==='watch') assert.ok(actual.includes('pane') && actual.includes('lamp'))
    }
    names ??= seen
    assert.deepEqual(seen, names, 'rebind requires stable mesh names and pivots')
  }
  library.dispose()
})
