import { parts } from '../data/modules.ts'
import { chartRadius, seaRadius } from '../data/voyage.ts'
import { slots } from '../space.ts'
import { Campaign } from './campaign.ts'

// One checkpoint per origin. Keep physics, crew in transit and presentation
// out of the checkpoint; Voyage binds the captain to the home deck on boot.
export const saveKey='cloud-leviathan.voyage'
interface Slot {
  getItem(key:string):string|null
  setItem(key:string,value:string):void
  removeItem(key:string):void
}

function checkpoint(r:Campaign){
  const {clock,throttle,energy,endurance,faults,ore,steel,plans,mined,built,services,spoils,forging,finished,victory,used,ramSpent,waypoint}=r
  return {version:1,clock,throttle,energy,endurance,faults,ore,steel,plans,mined,built,services,spoils,forging,finished,victory,used,ramSpent,waypoint,
    islands:r.islands.map(i=>Number(i.mined)+2*Number(i.searched)),
    ships:r.ships.map(({id,pos,heading,speed,hull,joint,depth,stun,awake,looted,firedAt,loadout,wrecks,gunFiredAt})=>({
      id,x:pos.x,z:pos.z,heading,speed,hull,joint,depth,stun,awake,looted,firedAt,loadout,wrecks:[...wrecks],gunFiredAt,
    })),
  }
}

const between=(n:number,max:number)=>Number.isFinite(n)&&n>=0&&n<=max
const count=(n:number)=>Number.isSafeInteger(n)&&n>=0
const percent=(n:number)=>between(n,100)
const list=<T>(a:T[],size:number,valid:(item:T)=>boolean)=>Array.isArray(a)&&a.length===size&&a.every(valid)

function decode(data:ReturnType<typeof checkpoint>){
  if(data.version!==1)return
  const r=new Campaign()
  const {ships,islands,clock,throttle,energy,endurance,faults,ore,steel,plans,mined,built,services,spoils,forging,finished,victory,used,ramSpent,waypoint}=data
  const timestamp=(n:number)=>Number.isFinite(n)&&n<=clock
  if(!Number.isFinite(clock)||clock<=0||!count(throttle)||throttle>3||!percent(energy)||!percent(endurance)||
    !list(faults,r.faults.length,percent)||![ore,steel,plans,mined,built,services,spoils].every(count)||!between(forging,12)||
    ![finished,victory,ramSpent].every(v=>typeof v==='boolean')||![used.dive,used.ram,used.overdrive].every(timestamp)||
    waypoint!==null&&(!Number.isFinite(waypoint.x)||!Number.isFinite(waypoint.z)||Math.hypot(waypoint.x,waypoint.z)>chartRadius)||
    !list(islands,r.islands.length,n=>count(n)&&n<=3)||!Array.isArray(ships)||ships.length!==r.ships.length)return
  for(const [i,s] of r.ships.entries()){
    const {id,x,z,heading,speed,hull,joint,depth,stun,awake,looted,firedAt,loadout,wrecks,gunFiredAt}=ships[i]
    if(id!==s.id||![x,z,heading].every(Number.isFinite)||Math.hypot(x,z)>seaRadius+100||!between(speed,54)||
      !percent(hull)||!between(joint,30)||!between(depth,15)||!between(stun,4)||typeof awake!=='boolean'||typeof looted!=='boolean'||
      !timestamp(firedAt)||!list(gunFiredAt,slots.length,timestamp)||!list(loadout,slots.length,p=>p===null||parts.includes(p))||
      !Array.isArray(wrecks)||!wrecks.every(n=>count(n)&&loadout[n]===null))return
    s.pos.set(x,0,z)
    Object.assign(s,{heading,speed,hull,joint,depth,stun,awake,looted,firedAt,loadout,gunFiredAt})
    for(const slot of wrecks)s.wrecks.add(slot)
    s.pose(clock)
  }
  r.islands.forEach((site,i)=>{site.mined=!!(islands[i]&1);site.searched=!!(islands[i]&2)})
  if(r.home.looted||spoils!==r.foes.filter(f=>f.looted).length||mined!==r.islands.filter(i=>i.mined).length||
    finished&&spoils!==r.foes.length||victory&&!finished)return
  Object.assign(r,{clock,throttle,energy,endurance,faults,ore,steel,plans,mined,built,services,spoils,forging,finished,victory,used,ramSpent,waypoint})
  r.ended=r.home.hull<=0
  if(!r.ended&&!finished&&spoils===r.foes.length)r.finished=r.victory=true
  return r
}

export function restore(slot:Slot){
  const text=slot.getItem(saveKey)
  if(text===null)return
  try{
    const run=decode(JSON.parse(text))
    if(run)return run
  }catch{/* Invalid JSON or incomplete checkpoint: discard the entire slot. */}
  slot.removeItem(saveKey)
}

export function save(slot:Slot,run:Campaign){
  slot.setItem(saveKey,JSON.stringify(checkpoint(run)))
}
