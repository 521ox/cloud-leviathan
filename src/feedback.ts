import type { Vector3 } from 'three/webgpu'

/** Emitted synchronously by the simulation, once per actual event. Positions are in world space. */
export type CombatCue = {
  kind:'fire'|'flak'|'impact'|'intercept'|'incoming'|'loaded'
  owner:string
  target:string
  point:Vector3
  slot?:number
  joint?:boolean
}
