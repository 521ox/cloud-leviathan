import { Vector3, MathUtils } from 'three'
import { boardRange, holdFrame, homeId, slots, type Frame } from '../space.ts'
import type { Physics } from '../physics.ts'
import type { SimEvent } from '../feedback.ts'
import { aims, stations, salvo, type Part } from '../data/modules.ts'
import { Vessel } from './vessel.ts'
import { Region, type Island } from './world.ts'
import { Campaign } from './campaign.ts'
import { Session } from './session.ts'
import { Combat, aimPoint, gunnery, impacts } from './combat.ts'
import { navigate } from './navigation.ts'
import { advanceRope, contact, interact, zip } from './crew.ts'
import { advanceRaid, raidAction, raidTip, type Raid } from './raid.ts'
import { place } from './building.ts'
import type { VesselView } from './view.ts'
import { chartRadius, islandRange, skills, type Skill } from '../data/voyage.ts'
import { activate } from './leviathan.ts'

export type Mode = 'sail' | 'walk' | 'build' | 'gun' | 'hold'
export type Command = Skill | 'chart' | 'deck' | 'build' | 'act' | 'zip' | 'gun' | 'pause' | 'aim' | 'remove' | 'helm' | 'respawn' | 'continue' | 'reset'

export class Voyage {
  readonly physics:Physics
  readonly run:Campaign
  chartOpen=false
  mark(point:Campaign['waypoint']){
    if(this.chartOpen&&(!point||Math.hypot(point.x,point.z)<=chartRadius))this.run.waypoint=point
  }
  readonly region=new Region()
  readonly ui=new Session()
  readonly combat=new Combat()
  mode:Mode='sail'
  returnMode:Mode='sail'
  holdClock=0
  private battleRemainder=0
  paused=false
  transition=0
  indoorReady=false
  outdoorReady=false
  indoorRequest=false
  station=-1
  progress=0
  task=-1
  raid:Raid|null=null
  rope: {from:Frame;to:Frame;start:Vector3;end:Vector3;time:number;mine?:Island}|null=null
  onEvent:(event:SimEvent)=>void=()=>{}
  emit(event:SimEvent){this.ui.receive(event);this.onEvent(event)}
  toast(text:string,seconds=2.6){this.emit({kind:'notice',text,seconds})}
  ready(indoor:boolean,outdoor:boolean){this.indoorReady=indoor;this.outdoorReady=outdoor}
  throttle(value:number){this.run.throttle=MathUtils.clamp(value,0,3)}
  select(slot:number){this.ui.selected=slot}
  module(part:Part){this.ui.part=part}
  adjustAim(dx:number,dy:number){
    const p=this.ui.offset
    p.x=MathUtils.clamp(p.x+dx,-24,24);p.y=MathUtils.clamp(p.y+dy,-22,22)
  }
  portrait(view:number){
    if(view===-1){this.ui.study=false;this.ui.cleanFrame=false;this.changeMode('walk')}
    else if(view===-2)this.ui.cleanFrame=!this.ui.cleanFrame
    else this.ui.shot=view
  }
  nearest(unmined=false){return this.region.nearest(this,unmined)}
  aimPoint(foe:VesselView){return aimPoint(this,foe)}
  constructor(physics:Physics,run=new Campaign()){
    this.run=run
    this.region.weatherAt(run.home)
    this.physics=physics
    for(const s of this.run.ships){physics.add(s);s.sync(physics)}
    physics.add(holdFrame);physics.enter(homeId,new Vector3(0,0,2.1))
    this.region.chunks(this)
  }
  get stopped(){return this.chartOpen || this.paused || this.run.ended || this.run.victory}
  inspect(){
    const site=this.region.active.get('iris')!
    this.physics.add(site);this.physics.enter(site.id,new Vector3(0,0,6.4))
    this.mode='walk';this.ui.study=true
  }
  get aboard(){return this.physics.bound===homeId}
  get inHold(){return this.physics.bound==='hold'}
  get world(){return this.inHold ? holdFrame : this.run.ships.find(s=>s.id===this.physics.bound) ?? this.region.active.get(this.physics.bound)!}
  get target(){return this.run.foes.filter(s=>!s.looted).sort((a,b)=>a.pos.distanceToSquared(this.run.home.pos)-b.pos.distanceToSquared(this.run.home.pos))[0]}
  get range(){const gun=this.run.home.mainGun;return gun.range+gun.watchBonus*this.run.home.count('watch')}
  get hookRange(){return 86+54*this.run.home.count('hook')}
  get reload(){
    const {home,clock,used}=this.run
    const bonus=Math.max(0,Math.min(clock,used.overdrive+skills.overdrive.duration)-Math.max(home.firedAt,used.overdrive))
    return Math.max(0,home.mainGun.reload-(clock-home.firedAt)-bonus)
  }
  get reloadSeconds(){
    const work=this.reload
    // Each remaining boosted second saves one second, up to half the work.
    return work-Math.min(work/2,this.run.remaining('overdrive'))
  }
  get nearHatch(){return (this.aboard||!!this.raid&&!this.inHold)&&this.physics.foot.length()<3.35}
  get zipTarget():Vessel|Island|undefined {
    const foe=this.target
    if(foe?.boardable && foe.pos.distanceTo(this.run.home.pos)<=boardRange) return foe
    if(this.mode==='gun')return
    const a=this.nearest()
    if(a && a.pos.distanceTo(this.run.home.pos)<=islandRange) return a
  }
  get focus(){
    if(!this.aboard)return this.world
    if(this.mode==='gun'||this.target?.awake||this.run.services&&this.run.built&&this.run.mined)return this.target??this.nearest()
    return this.nearest(true) ?? this.target
  }
  get closeCannon(){const p=this.physics.foot;return slots.findIndex((s,i)=>salvo(this.run.home.loadout[i]) && Math.hypot(p.x-s.x,p.z-s.z)<3.6)}
  get recovered(){
    const f=this.world
    return f instanceof Vessel?f.looted:!!this.region.active.get(f.id)?.searched
  }
  get action(){
    if(this.physics.flying)return '滑索航行中'
    if(this.transition)return this.inHold?'返回背甲':'舱门开启中'
    if(this.raid)return raidAction(this,this.raid)
    if(this.inHold) return this.station>=0?stations[this.station].verb:this.physics.foot.z>8?'返回甲板':'靠近检修站'
    if(!this.aboard)return this.recovered?'返回母舰':'搜寻图纸'
    if(this.mode==='gun'){
      const seconds=this.reloadSeconds
      return seconds>0?`装填 ${(Math.ceil(seconds*10)/10).toFixed(1)}s`:'开炮'
    }
    if(this.mode==='build')return '确认建造'
    if(this.mode==='walk'){
      if(this.nearHatch)return '进入动力舱'
      if(this.physics.foot.distanceTo(new Vector3(0,0,-16))<3.4)return '操纵船舵'
      if(this.closeCannon>=0)return '操控重炮'
    }
    if(this.rope?.mine)return '回收钩索'
    return '采集矿石'
  }
  get tip(){
    if(this.transition)return '液压舱门 · '+(this.indoorReady||this.inHold?'正在开启':'准备动力舱')
    if(this.physics.flying)return '滑索已连接 · 自动着陆'
    if(this.raid)return raidTip(this,this.raid)
    if(this.mode==='hold')return this.station>=0?'按住交互键完成检修':this.physics.foot.z>8?'左右检修阀门与滤芯 · 沿中间斜坡下行':'检修后沿中央斜坡返回上层'
    if(!this.aboard)return this.action==='返回母舰'?'战利品已装载':'走到宝箱前，按交互键开启'
    if(this.mode==='walk')return this.nearHatch?'背甲中央 · 液压舱门':'走近船舵、舱门或重炮进行交互'
    if(this.mode==='gun')return '切换目标部位 · 拖动微调瞄准'
    if(this.run.taskName)return this.run.taskName+' · 前往动力舱检修'
    if(this.run.built && !this.run.services)return '切换甲板视角，从中央舱门进入动力舱'
    return ''
  }
  changeMode(mode:Mode){
    this.mode=mode
    this.emit({kind:'mode'})
  }
  command(c:Command){
    if(this.chartOpen){if(c==='chart'||c==='pause')this.chartOpen=false;return}
    if(c==='chart'&&!this.stopped&&!this.ui.study&&!this.transition){this.chartOpen=true;return}
    if(c==='reset'){this.ui.offset={x:0,y:0};return}
    if(c==='pause'&&!this.run.ended&&!this.run.victory){this.paused=!this.paused;return}
    if(c==='continue'){this.run.victory=this.paused=false;return}
    if(c==='respawn'&&this.run.ended){
      this.combat.reset();this.battleRemainder=0
      this.run.respawn()
      this.raid=null;this.indoorRequest=false;this.station=-1
      this.rope=null;this.task=-1;this.transition=0;this.progress=0
      this.physics.enter(homeId,new Vector3(0,0,2));this.changeMode('sail');return
    }
    if(this.stopped||this.physics.flying||this.transition)return
    if(c==='dive'||c==='ram'||c==='overdrive'){activate(this,c);return}
    if(c==='act'){interact(this);return}
    if(c==='zip'&&!this.inHold){zip(this);return}
    if(!this.aboard)return
    if(c==='deck'||c==='helm')this.changeMode(this.mode==='sail'&&c==='deck'?'walk':'sail')
    else if(c==='build'){
      if(this.mode==='build')this.changeMode(this.returnMode)
      else {this.returnMode=this.mode==='walk'?'walk':'sail';this.changeMode('build')}
    }
    else if(c==='gun'){
      if(this.mode==='gun')this.changeMode(this.returnMode)
      else if(this.run.home.cannon<0)this.toast('需要先在背甲上建造蒸汽重炮')
      else if(!this.target)this.toast('附近航路已安全')
      else {this.returnMode=this.mode==='walk'?'walk':'sail'; this.changeMode('gun')}
    }else if(c==='aim'){this.ui.aim=(this.ui.aim+1)%aims.length;this.ui.offset={x:0,y:0}}
    else if(c==='remove'&&this.mode==='build')place(this,true)
  }
  update(dt:number,move:Vector3,steer:number,jump:boolean,hold:boolean){
    if(this.stopped)return
    this.ui.tick(dt)
    if(this.inHold){
      this.holdClock+=dt
      this.physics.stepHold(dt,move,jump)
      this.battleRemainder+=dt
      while(this.battleRemainder>=.1&&!this.run.ended){
        this.battleRemainder-=.1
        this.battle(.1,move,0,false)
      }
      if(this.transition&&this.transition+dt>=1&&this.outdoorReady&&this.battleRemainder>0&&!this.run.ended){
        this.battle(this.battleRemainder,move,0,false)
        this.battleRemainder=0
      }
      if(this.raid&&!this.run.ended)advanceRaid(this,this.raid,dt)
      if(!this.run.ended&&this.inHold)contact(this,dt,hold)
      return
    }
    this.battle(dt,move,steer,jump)
    if(this.ui.study||this.stopped)return
    if(this.raid)advanceRaid(this,this.raid,dt)
    advanceRope(this,dt)
    contact(this,dt,hold)
  }
  private battle(dt:number,move:Vector3,steer:number,jump:boolean){
    this.run.clock+=dt
    if(this.ui.study)return
    navigate(this,dt,steer);gunnery(this)
    const hits=this.inHold?this.physics.stepBattle(dt):this.physics.step(dt,move,jump)
    impacts(this,hits)
    if(this.run.home.hull<=0)this.run.ended=true
  }
}
