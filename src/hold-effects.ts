import * as THREE from 'three/webgpu'
import { cameraPosition, normalWorld, positionWorld, uniform, vec2 } from 'three/tsl'

// Slice the oblique light prism in three directions. Weighting by view angle
// avoids edge-on gaps as the player walks through it. Opaque depth terminates
// the integral at the gears, arteries and decks, including from inside the beam.
export function oculus() {
  const positions: number[] = [], normals: number[] = []
  const bounds = [[-12, 3], [0, 13], [-12.21, 8]]
  const step = .42
  for (let axis = 0; axis < 3; axis++) {
    for (let h = bounds[axis][0] + step / 2; h < bounds[axis][1]; h += step) {
      const normal = new THREE.Vector3().setComponent(axis, 1)
      const offset = axis === 0 ? -h : 10 - h, slope = axis === 0 ? .553 : .61
      const lo = Math.max(0, (offset - 2.43) / (slope + .043))
      const hi = Math.min(20.21, (offset + 2.43) / (slope - .043))
      if (axis !== 2 && lo >= hi) continue
      for (const corner of [0, 1, 3, 0, 3, 2]) {
        const d = axis === 2 ? h + 12.21 : corner & 2 ? hi : lo
        const r = 2.43 + d * .043
        const x = -.553 * d + (corner & 1 ? r : -r)
        const y = 10 - .61 * d + (corner & (axis === 2 ? 2 : 1) ? r : -r)
        positions.push(axis === 0 ? h : x, axis === 1 ? h : y, d - 12.21)
        normals.push(normal.x, normal.y, normal.z)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  const time = uniform(0)
  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    blending: THREE.AdditiveBlending, color: 0xc2e4ff, forceSinglePass: true,
  })
  const depth = positionWorld.z.add(12.21)
  const p = positionWorld.xy.sub(vec2(0, 10)).add(depth.mul(vec2(.553, .61)))
    .div(depth.mul(.043).add(2.43))
  const view = cameraPosition.sub(positionWorld).normalize().abs()
  const facing = view.dot(normalWorld)
  const square = facing.mul(facing)
  const weight = square.mul(square).div(view.mul(view).dot(view))
  const radius = p.length()
  const spokes = p.x.abs().min(p.y.abs()).min(p.x.abs().sub(p.y.abs()).abs().mul(.707))
  const bars = spokes.smoothstep(.01, .105).mul(.8).add(.2)
  const veil = p.x.mul(26).add(p.y.mul(8)).add(time.mul(.29)).sin().mul(.22).add(1)
  // Thin, brighter lanes between the oblique muntins survive the long path
  // through the shaft when looking almost directly back toward the glass.
  const across = p.x.mul(.592).sub(p.y.mul(.806))
  const lanes = across.add(.34).abs().smoothstep(.022, .143).oneMinus().mul(5.3)
    .add(across.sub(.16).abs().smoothstep(.01, .092).oneMinus().mul(3.5))
    .add(across.add(.63).abs().smoothstep(.005, .063).oneMinus().mul(3.35))
    .add(.2)
  const aperture = radius.smoothstep(.62, 1).oneMinus().mul(bars, veil, lanes)
  // The myocardium cuts the bottom-right sector out of the projected window.
  const shadow = p.sub(vec2(1.28, -.82)).length().smoothstep(.92, 1.29)
  const transmission = depth.smoothstep(4, 7).mul(shadow.oneMinus()).oneMinus()
  material.opacityNode = aperture.mul(weight, transmission, step * .056)
    .div(depth.mul(.113).add(1))
  const mesh = new THREE.Mesh(geometry, material)
  mesh.renderOrder = 1
  return { mesh, time }
}
