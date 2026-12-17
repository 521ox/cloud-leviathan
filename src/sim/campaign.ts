import { homeId, clamp } from '../space.ts'
import { stations, service } from '../data/modules.ts'
import { Vessel } from './vessel.ts'
import { chart } from './world.ts'
import { skills, type Skill } from '../data/voyage.ts'

export class Campaign {
  readonly home=new Vessel(homeId,'破晓号',0,0)
  readonly foes=[new Vessel('raider','赤牙 · 掠夺者',86,-248),new Vessel('reaver','铁狱 · 执刑者',-523,-375)]
  readonly ships=[this.home,...this.foes]
  readonly islands=chart()
  clock=0
  waypoint:{x:number;z:number}|null=null
  used={dive:-100,ram:-100,overdrive:-100}
  remaining(id:Skill){return Math.max(0,this.used[id]+skills[id].duration-this.clock)}
  cooldown(id:Skill){return Math.max(0,this.used[id]+skills[id].cooldown-this.clock)}
  get diving(){return this.remaining('dive')>0}
  ramSpent=false
  get charging(){return !this.ramSpent&&this.remaining('ram')>0}
  get boosted(){return this.remaining('overdrive')>0}
  throttle=0
  energy=88
  endurance=96
  faults=stations.map(s=>s.initial)
  ore=58
  steel=14
  plans=0
  mined=0
  built=0
  services=0
  spoils=0
  forging=0
  ended=false
  victory=false
  finished=false
  get taskName(){return this.faults.map((n,i)=>n>=service.warning?stations[i].reason:'').filter(Boolean)[0]}
  get objective(){
    if(!this.mined)return '发射钩索，采集遗迹矿石'
    if(!this.built)return '在背甲空位建造一座模块'
    if(!this.services)return '进入动力舱，完成一次检修'
    if(this.spoils===0)return '击伤敌方巨兽，接舷夺取图纸'
    if(this.spoils===1)return '击败另一名掠夺者，夺回航路'
    return '航路已打通 · 自由探索'
  }
  get quest(){return !this.mined?0:!this.built?1:!this.services?2:Math.min(5,3+this.spoils)}
  forge(dt:number){
    if(this.home.count('forge')&&this.ore>=3){this.forging+=dt*this.home.count('forge');if(this.forging>=12){this.forging-=12;this.ore-=3;this.steel++}}
  }
  repair(index:number){
    const station=stations[index]
    this.faults[index]=0;this.services++
    if(station.repairHull)this.home.hull=clamp(this.home.hull+station.repairHull)
    if(station.restoreJoint){this.endurance=100;this.home.joint=0}
    this.energy=clamp(this.energy+service.energy)
  }
  respawn(){
    this.used={dive:-100,ram:-100,overdrive:-100};this.home.depth=0
    this.ended=false;this.home.hull=this.energy=this.endurance=100;this.home.joint=0
    this.faults=stations.map(s=>s.respawn);this.home.pos.set(0,0,0);this.home.heading=0;this.home.speed=this.throttle=0
    this.steel=Math.max(this.steel,6);this.ore=Math.max(this.ore,20)
    this.home.pose(this.clock)
  }
}
