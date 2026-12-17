import type { Matrix4, Vector3 } from 'three/webgpu'

// Distances are metres. A deck's origin is at floor level; its bow points down -Z.
export const slots = [-12,-8,-4,4,8,12].flatMap(z => [-8,-4,4,8].map(x => ({ x, z })))
export const socket = (i: number) => `socket_deck_${String(i + 1).padStart(2,'0')}`
export const radii = { small:11, medium:20, large:34 }
export const homeId = 'dawn'
export const gunPivot = 1.79
export const barrelLength = 2
export const reloadSeconds = 3.1
export const shellSpeed = 93.75
export const flightSeconds = (pivotRange:number) => Math.max(.4,(pivotRange-barrelLength)/shellSpeed)
export const cacheSite = { x:0, z:-2 }
export const cableHeight = 2.41
export type Size = keyof typeof radii
export type Space = 'deck' | 'hold' | Size
export interface Block { x:number; z:number; width:number; depth:number; height:number; base?:number }
export interface Frame { id:string; space:Space; matrix:Matrix4 }
export interface Impact { owner:string; target:string; point:Vector3; slot:number; joint:boolean; damage:number; intercept?:boolean }
export interface Projectile { position:Vector3; velocity:Vector3; owner:string }
export interface Fragment { position:Vector3; angle:number; life:number }
