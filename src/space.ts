import { Matrix4, Vector3 } from 'three'

// Distances are metres. A deck's origin is at floor level; its bow points down -Z.
export const slots = [-12,-8,-4,4,8,12].flatMap(z => [-8,-4,4,8].map(x => ({ x, z })))
export const socket = (i: number) => `socket_deck_${String(i + 1).padStart(2,'0')}`
export const radii = { small:11, medium:20, large:34 }
export const homeId = 'dawn'
export const cacheSite = { x:0, z:-2 }
export const cableHeight = 2.41
export type Size = keyof typeof radii
export type Space = 'deck' | 'hold' | Size
export interface Block { x:number; z:number; width:number; depth:number; height:number; base?:number }
export interface Frame { id:string; space:Space; matrix:Matrix4 }
export interface Impact { owner:string; target:string; point:Vector3; slot:number; joint:boolean; damage:number; intercept?:boolean }
export interface Projectile { position:Vector3; velocity:Vector3; owner:string }
export interface Fragment { position:Vector3; angle:number; life:number }

export const clamp = (n:number,max=100) => Math.min(max,Math.max(0,n))
export const angleDelta = (n:number) => Math.atan2(Math.sin(n), Math.cos(n))
export const towards = (a:Vector3,b:Vector3) => Math.atan2(b.x-a.x, a.z-b.z)
export const at = (f:Frame, x=0,y=0,z=0) => new Vector3(x,y,z).applyMatrix4(f.matrix)
export const holdFrame:Frame = {id:'hold',space:'hold',matrix:new Matrix4()}
export const boardRange = 165
