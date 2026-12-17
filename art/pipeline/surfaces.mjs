import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { TextureInfo } from '@gltf-transform/core'
import { KHRTextureBasisu } from '@gltf-transform/extensions'
import { listTextureInfoByMaterial } from '@gltf-transform/functions'
import { skinBinder } from './skin.mjs'

const exe = process.platform === 'win32' ? 'basisu.exe' : 'basisu'
const basis = fileURLToPath(import.meta.resolve(`@gpu-tex-enc/basis/bin/${process.platform}-${process.arch}/${exe}`))

async function readMap(path, limit, slot, kernel = 'lanczos3') {
  // Drop the bake's unused alpha before filtering to retain the RGB island padding.
  const { data, info } = await sharp(path, { ignoreIcc: slot !== 'albedo' })
    .removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const image = sharp(data, { raw: info }).resize(limit, limit, { fit: 'inside', withoutEnlargement: true, kernel })
  if (slot === 'albedo') image.pipelineColourspace('scrgb').toColourspace('srgb')
  return image
}

export async function packChannels(path, limit, slots) {
  const channels = []
  let width, height
  for (const slot of slots) {
    const image = await readMap(path(slot), limit, slot)
    const { data, info } = await image.extractChannel(0).raw().toBuffer({ resolveWithObject: true })
    if (channels.length && (info.width !== width || info.height !== height)) {
      throw new Error(`ORM bake dimensions do not match: ${path(slot)}`)
    }
    width = info.width
    height = info.height
    channels.push(data)
  }
  const rgb = Buffer.allocUnsafe(width * height * 3)
  for (let i = 0; i < width * height; i++) {
    rgb[3 * i] = channels[0][i]
    rgb[3 * i + 1] = channels[1][i]
    rgb[3 * i + 2] = channels[2][i]
  }
  return sharp(rgb, { raw: { width, height, channels: 3 } })
}

export async function encode(dir, image, slot, wall, repeat) {
  await image.png().toFile(join(dir, 'input.png'))
  // UASTC uses KTX2 Zstandard by default. Keep RGB normal and ORM channels
  // independent, with no green inversion or color-space conversion.
  // The dedicated wall atlas has much more high-frequency patina than the
  // close-up instruments. Limit the cost of encoding sub-pixel variation.
  const lambda = wall ? '3' : slot === 'normal' ? '.5' : '1'
  const flags = slot === 'albedo' ? ['-q', '240', '-mip_srgb']
    : ['-uastc', '-linear', '-uastc_rdo_l', lambda, '-ktx2_zstandard_level', '12']
  if (slot === 'normal') flags.push('-renorm', '-mip_renorm')
  execFileSync(basis, ['-file', 'input.png', '-output_file', 'map.ktx2', '-ktx2',
    '-mipmap', ...(repeat ? [] : ['-mip_clamp']), '-mip_filter', 'tent', ...flags], { cwd: dir })
  return readFile(join(dir, 'map.ktx2'))
}

const glow = new Map([
  ['crystal', [.035, .78, .92]], ['Tidefire', [.04, .87, .94]],
  ['filament', [1, .39, .045]], ['hide_ventricle', [.38, .006, .012]], ['ichor', [.82, .008, .045]],
])

export async function bindBakes(doc, rawDir, lod, starfall, ship) {
  doc.createExtension(KHRTextureBasisu).setRequired(true)
  const dual = new Map()
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const material = prim.getMaterial()
      // The small eye and gill atlas uses identical charts. Reuse the accessor
      // so WebGL shares the skin shader on first title and scope entry.
      if (material.getName() === 'Tidefire') prim.setAttribute('TEXCOORD_1', prim.getAttribute('TEXCOORD_0'))
      const hasMask = !!prim.getAttribute('TEXCOORD_1')
      if (dual.has(material) && dual.get(material) !== hasMask) {
        throw new Error(`${material.getName()} mixes single and dual UV layouts`)
      }
      dual.set(material, hasMask)
    }
  }
  const dir = await mkdtemp(join(tmpdir(), 'leviathan-basis-'))
  try {
    const joinery = new Map()
    const bindSkin = skinBinder(doc, rawDir, dir, lod, encode, packChannels)
    for (const material of doc.getRoot().listMaterials()) {
      const name = material.getName()
      if (name.includes('@')) {
        await bindSkin(material)
        if (glow.has(material.getName())) material.setEmissiveFactor(glow.get(material.getName()))
        continue
      }
      // The embedded study maps are a single UV1 preview while the shared
      // repeating library streams. Never duplicate them per finish.
      const study = name.startsWith('study_')
      const masked = dual.get(material) && !study
      const tiled = masked && name !== 'Tidefire'
      const atlas = study ? 'joinery' : name
      const path = slot => join(rawDir, `${atlas}_${slot}.png`)
      async function texture(slot) {
        if (study && joinery.has(slot)) return joinery.get(slot)
        let limit = starfall ? (name === 'leaf' ? 512 : 2048) >> lod
          : [2048, slot === 'albedo' ? 512 : 256, 128][lod]
        if (name === 'captain') limit = [2048, 1024, 192][lod]
        if (ship && lod) {
          const accent = name === 'crystal' || name === 'Tidefire'
          if (lod === 2) limit = accent ? 64 : 96
          else if (accent) limit = slot === 'albedo' ? 256 : 128
          else if (slot !== 'albedo') limit = 192
        }
        if (lod === 1 && name === 'pericardium') limit = 512
        if (lod === 1 && name === 'Tidefire') limit = slot === 'albedo' ? 512 : 256
        if (study) limit = [slot === 'albedo' ? 1024 : 2048, slot === 'albedo' ? 512 : 192, 96][lod]
        // At 1K, ETC1S encoded a white block at the lip after Lanczos
        // downsampling. Mitchell keeps the lip colour on this albedo.
        const portrait = name === 'captain' && lod === 1 && slot === 'albedo'
        const image = slot === 'orm' ? await packChannels(path, limit, ['ao', 'roughness', 'metallic'])
          : await readMap(path(slot), limit, slot, portrait ? 'mitchell' : undefined)
        const bytes = await encode(dir, image, slot, false, tiled && slot !== 'orm')
        const map = doc.createTexture(`${atlas}_${slot}`).setImage(bytes).setMimeType('image/ktx2')
        if (study) joinery.set(slot, map)
        return map
      }
      const orm = await texture('orm')
      material.setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(1).setRoughnessFactor(1)
        .setBaseColorTexture(await texture('albedo')).setNormalTexture(await texture('normal'))
        .setNormalScale(starfall ? { column: .68, bark: .57, rock: .54, leaf: .55 }[name] : 1).setOcclusionStrength(.78)
        .setOcclusionTexture(orm).setMetallicRoughnessTexture(orm)
      if (name === 'leaf' || name === 'cloth') material.setDoubleSided(true)
      if (name === 'study_pane') material.setAlphaMode('BLEND').setBaseColorFactor([1, .98, .92, .2])
      if (name === 'study_lamp') material.setEmissiveFactor([1, .48, .16])
      if (name === 'study_jewel') material.setEmissiveFactor([.035, .78, .92])
      if (glow.has(name)) material.setEmissiveFactor(glow.get(name))
      if (name === 'pericardium') material.setAlphaMode('BLEND').setBaseColorFactor([1, .32, .36, .32]).setDoubleSided(true)
      for (const info of listTextureInfoByMaterial(material)) {
        const mask = info === material.getOcclusionTextureInfo() || info === material.getMetallicRoughnessTextureInfo()
        const wrap = tiled && !mask ? TextureInfo.WrapMode.REPEAT : TextureInfo.WrapMode.CLAMP_TO_EDGE
        info.setTexCoord(study || (masked && mask) ? 1 : 0).setWrapS(wrap).setWrapT(wrap)
      }
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
