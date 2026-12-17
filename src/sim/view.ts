import type { Matrix4, Vector3 } from 'three'
import type { Voyage } from './voyage.ts'
import type { Vessel } from './vessel.ts'
import type { Island } from './world.ts'

// Live references: consumers borrow math values and clone before transforming them.
export type Position=Readonly<Pick<Vector3,'x'|'y'|'z'|'clone'|'length'|'lengthSq'|'distanceTo'|'distanceToSquared'|'dot'>>
type State<T> = T extends Vector3 ? Position : T extends Matrix4 ? Readonly<T> :
  T extends ReadonlyMap<infer K,infer V> ? ReadonlyMap<K,State<V>> :
  T extends ReadonlySet<infer V> ? ReadonlySet<State<V>> :
  T extends readonly (infer V)[] ? readonly State<V>[] :
  T extends object ? {readonly [K in keyof T as T[K] extends Function ? never : K]:State<T[K]>} : T

export type Tier = 'high' | 'medium' | 'low'
export type VesselView=State<Vessel>
export type IslandView=State<Island>
export type GameView=State<Voyage> & {
  nearest(unmined?:boolean):IslandView|undefined
  aimPoint(foe:VesselView):Vector3
  readonly physics:Pick<Voyage['physics'],'followCamera'>
}
