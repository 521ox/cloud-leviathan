import { Matrix4, Vector3 } from 'three'
import { clamp, type Frame, type Size } from '../space.ts'
import type { Voyage } from './voyage.ts'
import { poison, storm } from '../data/voyage.ts'

export interface Island extends Frame {space:Size; pos:Vector3; name:string; mined:boolean; searched:boolean}
function island(id:string,name:string,x:number,z:number,size:Size,azimuth=0):Island {
  const pos=new Vector3(x,0,z)
  const matrix=new Matrix4().makeRotationY(azimuth).setPosition(pos)
  return {id,name,pos,space:size,matrix,mined:false,searched:false}
}
const clamp01=(x:number)=>clamp(x,1)
const specials = () => [island('iris','星陨遗迹',-91,-57,'small',1.74),island('gate','旧王庭',-270,257,'large'),
  island('flint','铜绿矿场',72,-336,'small'),island('tide','潮汐神庙',-413,-164,'large'),island('reed','风铃屿',160,83,'medium')]

export function chart(){
  const islands=specials()
  for(let i=-7;i<=7;i++)for(let j=-7;j<=7;j++){
    const x=i*345+120*Math.sin(i*128+j*41),z=j*345+119*Math.cos(i*51-j*23)
    if(Math.hypot(x,z)<320||islands.some(a=>Math.hypot(a.pos.x-x,a.pos.z-z)<145))continue
    islands.push(island(`isle${i}:${j}`,['苍石拱门','无名遗都','落星礁','守望尖塔'][Math.abs(i+j)%4],x,z,(['large','small','medium'] as const)[Math.abs(i-j)%3]))
  }
  return islands
}

export class Region {
  readonly active=new Map<string,Island>()
  private lastChunk=''
  storm=0
  poison=0
  weatherAt(a:Voyage['run']['home']){
    this.storm=clamp01(1-Math.hypot(a.pos.x-storm.x,a.pos.z-storm.z)/storm.radius)
    this.poison=clamp01(1-Math.hypot(a.pos.x-poison.x,a.pos.z-poison.z)/poison.radius)
  }
  get weather(){return this.poison>.32?'毒雾区':this.storm>.32?'雷暴区':'晴空'}
  chunks(g:Voyage){
    const p=g.run.home.pos, key=`${Math.round(p.x/70)}:${Math.round(p.z/70)}`
    if(key===this.lastChunk)return
    this.lastChunk=key
    for(const o of g.run.islands){
      const d=p.distanceTo(o.pos)
      if(d<1030) this.active.set(o.id,o)
      else if(d>1120 && o!==g.rope?.to && o.id!==g.physics.bound) this.active.delete(o.id)
    }
  }
  nearest(g:Voyage,unmined=false){
    let best: Island|undefined, distance=Infinity
    for(const a of this.active.values()){
      const d=a.pos.distanceTo(g.run.home.pos)
      if(d<distance && (unmined?!a.mined:!a.searched)){best=a;distance=d}
    }
    return best
  }
}
