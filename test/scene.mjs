import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import { Vector3 } from 'three'
import { Voyage } from '../src/sim/voyage.ts'

// Resolve the bundler package's extensionless imports against its native WASM.
const hooks=registerHooks({resolve(spec,context,next){
  if(spec==='@dimforge/rapier3d')return next(new URL('../node_modules/@dimforge/rapier3d/rapier.js',import.meta.url).href,context)
  if(context.parentURL?.includes('/rapier3d/')&&spec.startsWith('.')&&!/\.(js|wasm)$/.test(spec)){
    spec+=existsSync(new URL(spec+'.js',context.parentURL))?'.js':'/index.js'
  }
  return next(spec,context)
}})
const {Physics}=await import('../src/physics.ts')
hooks.deregister()

export function storage(){
  const data=new Map()
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}
}

export function scene(t,run){
  const physics=Physics.create(),game=new Voyage(physics,run),events=[],zero=new Vector3()
  t.after(()=>physics.dispose())
  game.onEvent=e=>events.push({...e,point:e.point?.clone(),time:game.run.clock})
  const tick=n=>{for(let i=0;i<n;i++)game.update(1/90,zero,0,false,false)}
  return {physics,game,tick,home:game.run.home,foe:game.target,cues:k=>events.filter(e=>e.kind===k)}
}
