import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { Document, NodeIO, TextureInfo } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import { Matrix4, Triangle, Vector3 } from 'three'
import sharp from 'sharp'
import { compressDomain } from '../art/pipeline/export.mjs'

await MeshoptDecoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
const read = async (domain, lod) => (await io.read(`public/models/${domain}-lod${lod}.glb`)).getRoot()

test('tiled UV0 and the unique ORM mask survive compression on every LOD', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'dual-uv-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const doc = new Document(), buffer = doc.createBuffer()
  const attr = (type, values) => doc.createAccessor().setType(type).setArray(values).setBuffer(buffer)
  const prim = doc.createPrimitive().setMaterial(doc.createMaterial('test'))
    .setIndices(attr('SCALAR', new Uint16Array([0, 1, 2, 2, 1, 3])))
    .setAttribute('POSITION', attr('VEC3', new Float32Array([0,0,0, 1,0,0, 0,1,0, 1,1,0])))
    .setAttribute('NORMAL', attr('VEC3', new Float32Array([0,0,1, 0,0,1, 0,0,1, 0,0,1])))
    .setAttribute('TEXCOORD_0', attr('VEC2', new Float32Array([-1,0, 2,0, -1,3, 2,3])))
    .setAttribute('TEXCOORD_1', attr('VEC2', new Float32Array([0,0, 1,0, 0,1, 1,1])))
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)))
  await io.write(join(dir, 'fortress.glb'), doc)
  for (const slot of ['albedo','normal','ao','metallic','roughness']) {
    await sharp({ create: { width: 8, height: 8, channels: 3, background: '#8080ff' } }).png().toFile(join(dir, `test_${slot}.png`))
  }
  for await (const { bytes } of compressDomain(dir, 'fortress')) {
    const p = (await io.readBinary(bytes)).getRoot().listMeshes()[0].listPrimitives()[0]
    const mat = p.getMaterial(), tile = p.getAttribute('TEXCOORD_0'), mask = p.getAttribute('TEXCOORD_1')
    assert.deepEqual(tile.getMin([]), [-1, 0])
    assert.deepEqual(tile.getMax([]), [2, 3])
    for (let i = 0; i < tile.getCount(); i++) {
      const [u, v] = mask.getElement(i, [])
      assert.deepEqual(tile.getElement(i, []), [3 * u - 1, 3 * v])
    }
    for (const info of [mat.getNormalTextureInfo(), mat.getBaseColorTextureInfo()]) {
      assert.deepEqual([info.getTexCoord(), info.getWrapS(), info.getWrapT()], [0, TextureInfo.WrapMode.REPEAT, TextureInfo.WrapMode.REPEAT])
    }
    for (const info of [mat.getOcclusionTextureInfo(), mat.getMetallicRoughnessTextureInfo()]) {
      assert.deepEqual([info.getTexCoord(), info.getWrapS(), info.getWrapT()], [1, TextureInfo.WrapMode.CLAMP_TO_EDGE, TextureInfo.WrapMode.CLAMP_TO_EDGE])
    }
  }
})

function* faces(root, tileName) {
  for (const node of root.listNodes()) {
    const matrix = new Matrix4().fromArray(node.getWorldMatrix())
    for (const prim of node.getMesh()?.listPrimitives() ?? []) {
      const material = prim.getMaterial(), indices = prim.getIndices().getArray()
      if (tileName && material.getName() !== tileName) continue
      const pos = prim.getAttribute('POSITION'), atlas = prim.getAttribute(`TEXCOORD_${tileName ? 0 : material.getOcclusionTextureInfo().getTexCoord()}`)
      for (let i = 0; i < indices.length; i += 3) {
        const corners = [indices[i], indices[i + 1], indices[i + 2]]
        const tri = new Triangle(...corners.map(j => new Vector3().fromArray(pos.getElement(j, [])).applyMatrix4(matrix)))
        const area = tri.getArea()
        if (area > 1e-10) yield { node, material, tri, area, uv: corners.map(j => atlas.getElement(j, [])) }
      }
    }
  }
}

test('reduced scale tiles keep bind-space density independently of the unique atlas', async t => {
  for (const lod of [0, 1, 2]) {
    const samples = []
    let total = 0, stretched = 0
    for (const { area, uv: [[x,y],[u,v],[s,r]] } of faces(await read('leviathan',lod), 'leviathan@scales')) {
      // Normalize to the hero sheet so the far tier tests chart scale too.
      const density = 512 * Math.sqrt(Math.abs((u-x)*(r-y)-(v-y)*(s-x)) / (2*area))
      samples.push({density,area})
      total += area
      if (density < 10) stretched += area
    }
    samples.sort((a,b) => a.density-b.density)
    const percentile = p => {
      let sum = 0
      return samples.find(s => (sum += s.area) >= p*total).density
    }
    t.diagnostic(`LOD${lod} scales at 512px: P10 ${percentile(.1).toFixed(1)}, P50 ${percentile(.5).toFixed(1)} tx/m; ${stretched.toFixed(3)} m² below 10`)
    assert.ok(percentile(.1) > 58 && stretched < .1)
  }
})

// Some dedicated maps (the lit chest lining) have intentionally large faces.
// Match all three corners in cyclic order, allowing UV and position quantization.
function sameFace(source, uv, points) {
  return source.uv.some((_, offset) => uv.every(([u, v], i) => {
    const j = (i + offset) % 3, [s, t] = source.uv[j]
    return Math.abs(u - s) < .0002 && Math.abs(v - t) < .0002 && points[i].distanceTo(source.points[j]) < .01
  }))
}

const domains = ['fortress', 'leviathan', 'core', 'islands']
for (const domain of domains) {
  test(`${domain} LODs preserve unique atlas spans and area`, async t => {
    const originals = new Map(), results = []
    let baseArea
    for (const lod of [0, 1, 2]) {
      const failures = new Map()
      let total = 0
      for (const { node, material, tri: { a, b, c }, uv } of faces(await read(domain, lod))) {
        const [[x, y], [u, v], [s, r]] = uv
        total += Math.abs((u - x) * (r - y) - (v - y) * (s - x)) / 2
        if (Math.max(a.distanceToSquared(b), b.distanceToSquared(c), c.distanceToSquared(a)) >= 4) continue
        if (![0, 1].some(k => Math.max(...uv.map(p => p[k])) - Math.min(...uv.map(p => p[k])) > .25)) continue
        const key = `${node.getName()}/${material.getName()}`
        if (!lod) {
          if (!originals.has(key)) originals.set(key, [])
          originals.get(key).push({ uv, points: [a, b, c] })
        } else if (!originals.get(key)?.some(face => sameFace(face, uv, [a, b, c]))) {
          failures.set(key, (failures.get(key) ?? 0) + 1)
        }
      }
      if (!lod) baseArea = total
      else {
        const ratio = total / baseArea
        t.diagnostic(`${domain} LOD${lod}: ${[...failures.values()].reduce((a, b) => a + b, 0)} new spans, UV area ${ratio.toFixed(4)}× LOD0`)
        results.push({ failures, ratio })
      }
    }
    for (const { failures, ratio } of results) {
      assert.deepEqual(Object.fromEntries(failures), {})
      // Allow small chart and quantization changes, not repeated coverage
      // of the same atlas by hundreds of unrelated bridging triangles.
      assert.ok(ratio > 0 && ratio <= 1.05)
    }
  })
}

// Use the shipped browser transcoder's classic-script entry point. RGBA32
// keeps the sign of tangent Z; reconstructing blue from RG would hide flips.
async function basisDecoder() {
  const script = readFileSync('public/basis/basis_transcoder.js', 'utf8')
  const basis = runInNewContext(`${script}\nBASIS`, { TextDecoder, Uint8Array, console })
  const module = await basis({ wasmBinary: readFileSync('public/basis/basis_transcoder.wasm') })
  module.initializeBasis()
  return bytes => {
    const file = new module.KTX2File(bytes)
    try {
      const rgba32 = 13, width = file.getWidth(), height = file.getHeight()
      const pixels = new Uint8Array(width * height * 4)
      assert.ok(file.startTranscoding() && file.transcodeImage(pixels, 0, 0, 0, rgba32, 0, -1, -1))
      return { width, height, pixels }
    } finally {
      file.close(); file.delete()
    }
  }
}

function reversed(uv, { width, height, pixels }, inset) {
  // Test actual texel centres. Subpixel bevels can be tens of texels long
  // but cover no centres, so rounding UV samples reads a neighbouring face.
  const [a, b, c] = uv.map(([u, v]) => new Vector3(u * width, v * height, 0))
  const point = new Vector3(), weights = new Vector3()
  let count = 0, flipped = 0
  for (let y = Math.floor(Math.min(a.y, b.y, c.y)); y < Math.max(a.y, b.y, c.y); y++) {
    for (let x = Math.floor(Math.min(a.x, b.x, c.x)); x < Math.max(a.x, b.x, c.x); x++) {
      if (!Triangle.getBarycoord(point.set(x + .5, y + .5, 0), a, b, c, weights)) continue
      if (Math.min(weights.x, weights.y, weights.z) < inset) continue
      if (pixels[4 * (y * width + x) + 2] < 128) flipped++
      count++
    }
  }
  return { count, flipped }
}

const decoder = basisDecoder()
function checkMask({pixels}) {
  const low = [255,255,255], high = [0,0,0], different = [0,0,0]
  for (let i=0;i<pixels.length;i+=4) for (let j=0;j<3;j++) {
    low[j] = Math.min(low[j],pixels[i+j])
    high[j] = Math.max(high[j],pixels[i+j])
    if (Math.abs(pixels[i+j]-pixels[i+(j+1)%3]) > 20) different[j]++
  }
  for (let j=0;j<3;j++) {
    assert.ok(high[j]-low[j] > 100, `empty mask channel ${j}`)
    assert.ok(different[j] > pixels.length/400, `duplicate mask channel ${j}`)
  }
}

test('deck mask channels carry independent occlusion, wear and soil after Basis compression', async () => {
  const decode = await decoder
  checkMask(decode(new Uint8Array(readFileSync('public/deck/joinery.ktx2'))))
})

test('engine and harness masks remain independent; repeated relief has positive tangent Z across the whole tile', async () => {
  const decode = await decoder
  for (const domain of ['core','leviathan']) for (const lod of [0,1]) {
    const root = await read(domain,lod), tiles = new Set(), masks = new Set()
    for (const m of root.listMaterials()) {
      if (m.getNormalTextureInfo().getTexCoord() === m.getOcclusionTextureInfo().getTexCoord()) continue
      tiles.add(m.getNormalTexture())
      if (/@(navy|cast|brass|trim)$/.test(m.getName())) masks.add(m.getOcclusionTexture())
    }
    assert.equal(masks.size,domain==='core'?3:1)
    for (const mask of masks) checkMask(decode(mask.getImage()))
    for (const tile of tiles) {
      const {pixels} = decode(tile.getImage())
      let relief=0
      for (let i=0;i<pixels.length;i+=4) {
        if (pixels[i+2]<128) assert.fail(`${tile.getName()} reversed at ${i/4}`)
        if (Math.abs(pixels[i]-128)+Math.abs(pixels[i+1]-128)>5) relief++
      }
      assert.ok(relief>pixels.length/100,`${tile.getName()} flat`)
    }
  }
})

for (const domain of domains) test(`${domain} main surfaces have no reversed normal patches`, async t => {
  const decode = await decoder, maps = new Map(), blades = new Map(), patches = new Map()
  let total = 0, inverted = 0
  for (const { node, material, tri, area, uv } of faces(await read(domain, 0))) {
    if (area <= .015) continue
    const pivot = node.getParentNode()?.getName(), center = tri.getMidpoint(new Vector3()), nz = tri.getNormal(new Vector3()).z
    const blade = pivot === 'rotor' && Math.abs(nz) > .72 && Math.hypot(center.x, center.y - 3.56) > .53
    if (!maps.has(material)) maps.set(material, decode(material.getNormalTexture().getImage()))
    // Cover the full blade including the rim. Elsewhere sample interiors
    // to distinguish large faults from filtering at bevel transitions.
    const { count, flipped } = reversed(uv, maps.get(material), blade ? 0 : 1 / 16)
    if (blade) assert.ok(count, 'blade has no interior normal texels')
    if (!count) continue
    total += count; inverted += flipped
    const fraction = flipped / count
    if (blade) {
      const side = Math.sign(nz)
      const group = blades.get(side) ?? { area: 0, bad: 0, count: 0 }
      group.area += area; group.bad += area * fraction; group.count++
      blades.set(side, group)
    }
    // Require at least a 4×4 block's worth of bad texels for a local patch;
    // tiny fillets are also counted in the domain-wide coverage below.
    if (flipped >= 16 && fraction > .25) {
      if (!patches.has(pivot)) t.diagnostic(`${pivot} patch near ${center.toArray().map(v => v.toFixed(2))}`)
      patches.set(pivot, (patches.get(pivot) ?? 0) + 1)
    }
  }
  t.diagnostic(`${domain}: ${inverted}/${total} reversed interior texels`)
  if (domain === 'fortress') for (const side of [-1, 1]) {
    const { area, bad, count } = blades.get(side)
    t.diagnostic(`rotor ${side}Z: ${count} faces, ${(100 * bad / area).toFixed(3)}% reversed area`)
    assert.equal(bad, 0)
  }
  assert.ok(inverted / total < .005)
  assert.deepEqual(Object.fromEntries(patches), {})
})
