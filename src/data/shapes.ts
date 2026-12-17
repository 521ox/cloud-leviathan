import { Quaternion, Vector3 } from 'three'
import { cacheSite, homeId, radii, type Frame } from '../space.ts'
import { building, stations } from './modules.ts'
import { sentry } from './raid.ts'

type Box={kind:'box';x:number;y:number;z:number;width:number;height:number;depth:number;group?:'crew'|'solid';rotation?:Quaternion}
type Shape=Box|{kind:'joint';x:number;y:number;z:number;radius:number}|{kind:'ground';x:number;y:number;z:number;radius:number;height:number}
const box=(x:number,y:number,z:number,width:number,height:number,depth:number,group?:Box['group']):Box=>
  ({kind:'box',x,y,z,width,height,depth,group})
const sides=[-1,1]
const rails=(end:number)=>sides.flatMap(side=>[
  box(side*12,5,0,.5,12,end*2,'crew'),box(0,5,side*end,24,12,.5,'crew'),
])
const cache=box(cacheSite.x,.53,cacheSite.z,1.52,1.06,.92,'crew')
export const joints=[-15,15].flatMap(x=>[-10,10].map(z=>({kind:'joint' as const,x,y:-13,z,radius:3.2})))
const hull=[...rails(20),box(0,-11.5,0,24,23,40,'solid'),box(0,2,17,6,4,6),...joints]
const rotation=new Quaternion().setFromAxisAngle(new Vector3(1,0,0),-Math.atan(.5))
const center=new Vector3(0,-.2,0).applyQuaternion(rotation).add(new Vector3(0,2,2))
const hold=[...rails(13),box(0,-.5,0,24,1,26),box(0,2,9.5,24,4,7),box(0,4,-6,6,8,6),
  ...sides.flatMap(side=>[box(side*8.72,3.5,-6.36,2,7,2),box(side*7.25,4.45,6,9.5,1.1,.18),
    ...stations.filter(s=>Math.sign(s.x)===side).map(s=>box(s.x,s.y+1,s.z,2,2,2))]),
  {...box(center.x,center.y,center.z,5,.4,Math.sqrt(80)),rotation},
]
const decks:Record<string,readonly Shape[]>={[homeId]:hull}
const enemy=[...hull,box(sentry.x,1,sentry.z,building.width,2,building.depth,'crew')]
const landmarks:Record<string,readonly Shape[]>={iris:[box(2.2,3,-.2,2.7,6,2.7),box(-2.65,2,0,1.65,4,1.6)]}

export function shapes({space,id}:Frame):readonly Shape[]{
  if(space==='deck')return decks[id]??enemy
  if(space==='hold')return hold
  return [{kind:'ground',x:0,y:-2,z:0,radius:radii[space],height:4},...(landmarks[id]??[]),cache]
}
