import * as THREE from 'three/webgpu'
import { attribute, diffuseColor, float, materialEmissive, mx_noise_float, positionLocal, uv, vec3 } from 'three/tsl'
import { oculus } from './hold-effects.ts'
import type { DeckLibrary } from './fleet/deck.ts'

const { sin, cos, PI } = Math

// One instanced draw for steam, suspended embers and the welding arc.
function vapour() {
  const count = 344
  const geometry = new THREE.PlaneGeometry()
  const position = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4)
  const color = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4)
  geometry.setAttribute('plume', position)
  geometry.setAttribute('tint', color)
  const plume = attribute('plume', 'vec4'), tint = attribute('tint', 'vec4')
  const material = new THREE.SpriteNodeMaterial({ depthWrite: false, blending: THREE.AdditiveBlending })
  material.positionNode = plume.xyz
  material.scaleNode = plume.ww
  material.colorNode = tint.rgb
  const radius = uv().sub(.5).length().mul(2)
  material.opacityNode = radius.smoothstep(.04, 1).oneMinus().pow(2).mul(tint.a)
  const mesh = new THREE.InstancedMesh(geometry, material, count)
  mesh.frustumCulled = false
  function update(t: number, station: number, progress: number, pressure: number) {
    for (let i = 0; i < count; i++) {
      const s = i % 2 ? 1 : -1
      if (i < 192) {
        const piston = i < 64, flange = !piston && i < 128
        const f = (t * (piston ? .84 : .67) + Math.floor(i / 2) / 32) % 1
        const jet = (1 - (1 - f) ** 3) * (1.47 + .62 * pressure)
        const spread = f * (.18 + .41 * f)
        const x = piston ? 8.02 - jet : flange ? 4.32 + jet * .78 : 4.5 + .24 * jet
        const y = piston ? 5.87 + 1.86 * f * f : flange ? 1.32 + 2.35 * f * f : 1.08 + f * 3.05
        const z = piston ? -6.12 : flange ? -5.83 : -4.65
        const puff = .75 + .25 * sin((t - f) * 11 + s + (piston ? 0 : 2.5))
        position.setXYZW(i, s * x + spread * sin(i * 9 + t * 2), y + spread * cos(i * 7.2 + t),
          z + .26 * jet + spread * sin(i * 5), .28 + 2.08 * f * puff)
        color.setXYZW(i, .81, .9, 1, (piston || flange ? .39 : .19) * puff * (1 - f) ** 1.45)
      } else if (i < 290) {
        const f = (t * .019 + i * .372) % 1, d = f * 16
        position.setXYZW(i, -.553 * d + 1.82 * sin(i * 8.7 + t * .14),
          10 - .61 * d + 1.6 * cos(i * 1.31 + t * .24), -12.21 + d, .036 + .04 * sin(i) ** 2)
        color.setXYZW(i, 7, 5.9, 3.8, (.59 + .41 * sin(t * 2 + i)) * sin(f * PI))
      } else if (i < 320) {
        const f = (t * .052 + i * .367) % 1
        position.setXYZW(i, 8 * sin(i * 3.9) + cos(t * .3 + i), f * 10, 7 * cos(i * 7), .065)
        color.setXYZW(i, 5, 1.7, .41, sin(f * PI))
      } else if (station === 3) {
        const f = (t * 2.3 + i * .494) % 1
        position.setXYZW(i, 7 + f * sin(i * 9), 2 - 1.2 * progress + f * (cos(i) - f), -2.85 + f * .63, .122)
        color.setXYZW(i, 14, 6, 1, 1 - f)
      } else color.setXYZW(i, 0, 0, 0, 0)
    }
    position.needsUpdate = color.needsUpdate = true
  }
  return { mesh, update }
}

export class Hold {
  readonly scene = new THREE.Scene()
  private readonly parts = new Map<string, THREE.Object3D>()
  private readonly heart = new THREE.MeshSSSNodeMaterial()
  private readonly originals = new Map<THREE.Mesh<THREE.BufferGeometry, THREE.Material>, THREE.MeshStandardMaterial>()
  private readonly vessels: THREE.MeshStandardMaterial[] = []
  private readonly steam = vapour()
  private readonly shaft = oculus()
  private readonly sun = new THREE.SpotLight(0xbce3ff, 1120, 27, .33, .56, 2)
  private readonly pulse = new THREE.PointLight(0xff3921, 60, 11)
  private readonly maintenance = new THREE.PointLight(0xffb544, 0, 4)
  private readonly lamps: {light:THREE.PointLight;rgb:number}[]=[]
  private cycle = 0

  constructor(model: THREE.Group, private readonly heartbeat:()=>void, shadowSize:number) {
    this.scene.add(model, this.steam.mesh, this.shaft.mesh, this.sun, this.sun.target, this.pulse, this.maintenance)
    this.scene.environmentIntensity = .12
    this.scene.fog = new THREE.FogExp2(0x0a131a, .021)
    this.sun.position.set(0, 10, -11.98)
    this.sun.target.position.set(-9, 0, 4.2)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.setScalar(shadowSize)
    this.sun.shadow.camera.near = 1.2
    this.sun.shadow.normalBias = .018
    this.sun.shadow.bias = -.00016
    this.pulse.castShadow = false
    this.maintenance.castShadow = false
    this.scene.background = new THREE.Color(0x231923)
    this.pulse.position.set(0, 4.4, -5.9)
    this.scene.add(new THREE.HemisphereLight(0xc4dcf3, 0x744849, .155))
    const lamp = (x: number, y: number, z: number, rgb: number, power: number, range: number) => {
      const light = new THREE.PointLight(rgb, power, range)
      this.lamps.push({light,rgb})
      light.castShadow = false
      light.position.set(x, y, z)
      this.scene.add(light)
    }
    lamp(0, 9.7, -10, 0x79d9ff, 185, 16)
    lamp(-1.3, 8.2, 3, 0xffdfae, 57, 14)
    for (const s of [-1, 1]) {
      lamp(s * 6.3, 5.8, -4.15, s < 0 ? 0xffcb83 : 0xffdfaf, s < 0 ? 68 : 51, 11)
      lamp(s * 9.5, 7.9, -7.63, 0x77d8ff, 34, 7)
      lamp(s * 4.25, 6.55, 8.5, 0xffdfa9, 23, 9)
    }
    const finishes=new Map<THREE.MeshStandardMaterial,THREE.MeshStandardNodeMaterial>()
    model.traverse(obj => {
      this.parts.set(obj.name, obj)
      if (!(obj instanceof THREE.Mesh)) return
      const m: THREE.MeshStandardMaterial = obj.material
      // Only these batches intersect the oblique shaft. The shell, grating,
      // window glass and its moving cloud layer stay out of the depth pass.
      const pivot = obj.parent?.name
      const atlas = m.name.split('@')[0]
      obj.castShadow = m.name === 'hide_ventricle' ||
        (atlas === 'machinery' && (pivot === 'Cathedral' || pivot === 'PortFly'))
      obj.receiveShadow = obj.castShadow || atlas === 'bulkhead' ||
        (atlas === 'core' && pivot === 'Cathedral')
      // Backlit instruments need a little reflected cabin light, especially
      // under the red alarm. Keep the engraved ink, patina and vertex tints.
      let paint=finishes.get(m)
      if(!paint&&(m.name==='core@grain'||m.name==='core@dial')){
        paint=new THREE.MeshStandardNodeMaterial()
        THREE.MeshStandardMaterial.prototype.copy.call(paint,m)
        paint.emissiveNode=diffuseColor.rgb.mul(m.name==='core@dial' ? .42 : .23)
        finishes.set(m,paint)
      }
      if(paint){
        this.originals.set(obj,m)
        obj.material=paint
      }
      if (m.name === 'hide_ventricle') {
        this.originals.set(obj, m)
        this.heart.setValues({ name: m.name, color: m.color, vertexColors: m.vertexColors,
          map: m.map, normalMap: m.normalMap, normalScale: m.normalScale,
          metalness: m.metalness, metalnessMap: m.metalnessMap, roughness: m.roughness,
          roughnessMap: m.roughnessMap, aoMap: m.aoMap, aoMapIntensity: m.aoMapIntensity,
          emissive: m.emissive, emissiveMap: m.emissiveMap, clearcoat: .61, clearcoatRoughness: .17,
          clearcoatNormalMap: m.normalMap, clearcoatNormalScale: m.normalScale.clone().multiplyScalar(.32) })
        // Tissue density modulates both transmitted light and the deeper cardiac glow.
        const tissue = mx_noise_float(positionLocal.mul(vec3(2.1, 1.1, 2.1)))
          .add(mx_noise_float(positionLocal.mul(8)).mul(.28)).add(.53).clamp(.09, 1.24)
        this.heart.emissiveNode = materialEmissive.mul(tissue)
        this.heart.thicknessColorNode = vec3(.61, .062, .079).mul(tissue)
        this.heart.thicknessScaleNode = float(1.68)
        this.heart.thicknessDistortionNode = float(.43)
        obj.material = this.heart
      } else if (m.name === 'pericardium' || m.name === 'filament' || m.name === 'ichor') {
        this.originals.set(obj, m)
        obj.material = m.clone()
        if (m.name === 'pericardium') obj.material.depthWrite = false
        else if (m.name === 'ichor') this.vessels.push(obj.material)
        else {
          // The atlas contains both amber mantles and blue glass. Let the
          // baked albedo shape their emission rather than filling it uniformly.
          obj.material.emissiveMap = m.map
          obj.material.emissive.setRGB(1, .93, .85)
          obj.material.emissiveIntensity = 1.35
        }
      }
    })
    this.update(0, 0, .5, -1, 0)
  }

  bindDeck(library:DeckLibrary) {
    const finishes=new Map<THREE.MeshStandardMaterial,THREE.MeshStandardNodeMaterial>()
    for(const obj of this.parts.values()){
      if(!(obj instanceof THREE.Mesh)||this.originals.has(obj))continue
      const m:THREE.MeshStandardMaterial=obj.material
      let paint=finishes.get(m)
      if(!paint){
        paint=library.masked(m)
        if(!paint)continue
        paint.emissiveNode=diffuseColor.rgb.mul(m.name.startsWith('bulkhead@') ? .06 : .135)
        finishes.set(m,paint)
      }
      this.originals.set(obj,m)
      obj.material=paint
    }
  }

  update(seconds: number, dt: number, pressure: number, station: number, progress: number, nearby = -1, escape?:number): void {
    const hostile=escape!==undefined
    this.sun.color.setHex(hostile?0xff4329:0xbce3ff)
    for(const {light,rgb} of this.lamps)light.color.setHex(hostile?0xff5034:rgb)
    this.scene.fog!.color.setHex(hostile?0x410710:0x0a131a)
    if(hostile)pressure=1
    const part = (name: string) => this.parts.get(name)!
    const previous = this.cycle
    this.cycle += dt * (escape?2:.72 + pressure * .66)
    if (dt>0 && (!previous || Math.floor(previous)!==Math.floor(this.cycle))) this.heartbeat()
    const phase = this.cycle * 2 * PI
    const beat = (.5 + .5 * cos(phase)) ** 10 + .48 * (.5 + .5 * cos(phase - 1.38)) ** 17
    const organ = part('Ventricle')
    organ.scale.set(1 + .058 * beat, 1 - .047 * beat, 1 + .071 * beat)
    organ.rotation.z = .026 * sin(phase)
    this.heart.emissiveIntensity = .13 + 1.35 * beat
    this.pulse.intensity = 10 + 36 * beat
    if(hostile){
      this.heart.emissiveIntensity+=.65
      this.pulse.intensity+=55+(escape?165*beat:0)
    }
    for (const vessel of this.vessels) vessel.emissiveIntensity = .58 + 2.55 * beat
    part('Cirrus').position.x = sin(seconds * .14) * .32
    for (const side of ['Port', 'Starboard']) {
      const angle = this.cycle * (side === 'Port' ? .76 : -.76)
      part(side + 'Fly').rotation.z = angle
      part(side + 'Pinion').rotation.z = -2 * angle
      part(side + 'Ram').position.y = 3.44 + 1.18 * sin(angle * 3)
    }
    for (let i = 0; i < 4; i++) {
      part('Needle' + i).rotation.z = 1.98 - pressure * 3.96 + .053 * sin(seconds * 43 + i) + .12 * beat
    }
    part('Governor').rotation.z = station === 0 ? -progress * 4 * PI : 0
    const filter = part('Cartridge')
    filter.rotation.y = station === 1 ? progress * 2 * PI : 0
    filter.position.z = station === 1 ? sin(progress * PI) * .45 : 0
    const drip = part('Drip')
    drip.position.y = -1.37 * ((seconds * 1.24) % 1) ** 2
    drip.scale.setScalar(station === 2 ? 1 - progress : 1)
    const weld = station === 3
    this.maintenance.intensity = nearby < 0 ? 0 : weld ? 5 + 14 * sin(seconds * 57) ** 2 : 6 + 4 * sin(progress * PI)
    if (nearby >= 0) {
      this.maintenance.color.setHex(weld ? 0xb2eaff : 0xffbf53)
      const p = part('Service' + nearby)
      this.maintenance.position.set(0, weld ? .6 - progress * 1.2 : .43, weld ? .32 : 1.6)
        .applyQuaternion(p.quaternion).add(p.position)
    }
    this.steam.update(seconds, station, progress, pressure)
    this.shaft.time.value = seconds
  }

  dispose(): void {
    const materials=new Set<THREE.Material>()
    for (const [mesh, original] of this.originals) {
      materials.add(mesh.material)
      mesh.material = original
    }
    for(const material of materials)material.dispose()
    const { mesh } = this.steam
    mesh.geometry.dispose()
    mesh.material.dispose()
    mesh.dispose()
    this.shaft.mesh.geometry.dispose()
    this.shaft.mesh.material.dispose()
    this.sun.dispose()
    this.scene.clear()
  }
}
