import type { Voyage } from './voyage.ts'
import { clamp, radii } from '../space.ts'
import { opponents } from './combat.ts'

export function navigate(g:Voyage,dt:number,steer:number){
  const a=g.run.home
  g.region.weatherAt(a)
  const speed=g.run.throttle/3,load=a.weight/110
  const boost=a.count('turbine')*.6+a.count('boiler')*1.15
  g.run.faults[0]=clamp(g.run.faults[0]+dt*(a.count('boiler')*.12+speed*.24))
  g.run.faults[1]=clamp(g.run.faults[1]+g.region.poison*dt*3)
  g.run.faults[2]=clamp(g.run.faults[2]+dt*speed*(.22+load*.24))
  g.run.energy=clamp(g.run.energy+dt*((.55+boost)*(1-g.run.faults[0]*.006)-speed*(1.5+load)-g.region.storm*.8))
  g.run.endurance=clamp(g.run.endurance+dt*(speed>.01?-speed*(.65+load):2.5))
  const condition=(a.joint>0 ? .58:1)*(g.run.energy<5 ? .55:1)*(g.run.endurance<5 ? .45:1)*(g.run.taskName ? .75:1)
  if((g.run.faults[0]>=95||g.run.faults[1]>=90||g.run.endurance<=0)&&a.hull>3)a.hull-=dt*.75
  g.run.forge(dt)
  a.heading+=steer*dt*.54
  a.speed+=(speed*20*condition/(1+load*.6)-a.speed)*(1-Math.exp(-dt*1.5))
  opponents(g,dt)
  for(const s of g.run.ships){
    s.joint=Math.max(0,s.joint-dt)
    s.velocity.set(Math.sin(s.heading)*s.speed,0,-Math.cos(s.heading)*s.speed);s.pos.addScaledVector(s.velocity,dt)
    if(s===a){
      for(const o of g.region.active.values()){
        const d=Math.hypot(o.pos.x-a.pos.x,o.pos.z-a.pos.z), limit=radii[o.space]+25
        if(d<limit){a.pos.x+=(a.pos.x-o.pos.x)*(limit-d)/d;a.pos.z+=(a.pos.z-o.pos.z)*(limit-d)/d}
      }
      if(a.pos.length()>2240){a.pos.setLength(2239);g.run.throttle=0;g.toast('抵达航图边界，请转向')}
    }
    s.pose(g.run.clock)
  }
  g.region.chunks(g)
}
