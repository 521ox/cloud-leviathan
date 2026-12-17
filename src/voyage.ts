import { Euler, Matrix4, Quaternion, Vector3 } from 'three/webgpu'
import { cacheSite, flightSeconds, gunPivot, homeId, radii, reloadSeconds, slots, type Frame, type Projectile, type Size } from './space.ts'
import type { Physics } from './physics.ts'
import type { CombatCue } from './feedback.ts'

export const catalogue = {
  turbine:{ name:'风力涡轮', ore:12, steel:2, plans:0, mass:3, h:9, effect:'从云层气流中回收动力' },
  boiler:{ name:'蒸汽锅炉', ore:16, steel:4, plans:0, mass:6, h:5, effect:'持续供能，同时缓慢增压' },
  forge:{ name:'炼钢炉', ore:18, steel:4, plans:0, mass:8, h:5, effect:'每 12 秒将 3 原矿熔成 1 钢材' },
  hook:{ name:'钩索塔', ore:14, steel:3, plans:0, mass:4, h:7, effect:'增加采集距离与每次采收量' },
  watch:{ name:'瞭望台', ore:20, steel:3, plans:1, mass:5, h:10, effect:'延伸主炮锁定范围 80 米' },
  cannon:{ name:'蒸汽重炮', ore:20, steel:6, plans:0, mass:9, h:4, effect:'每增加一门，齐射时多发射一枚炮弹' },
  flak:{ name:'防空机枪', ore:24, steel:6, plans:1, mass:6, h:4, effect:'近防火力自动拦截敌方炮弹' },
  wall:{ name:'装甲护墙', ore:8, steel:2, plans:0, mass:4, h:3.5, effect:'每段减少 8% 来袭伤害，最高 48%' },
}
export type Part = keyof typeof catalogue
export const parts = Object.keys(catalogue) as Part[]
export type Mode = 'sail' | 'walk' | 'build' | 'gun' | 'hold'
export type Tier = 'high' | 'medium' | 'low'
export type Command = 'deck' | 'build' | 'act' | 'zip' | 'gun' | 'pause' | 'aim' | 'remove' | 'helm' | 'respawn' | 'continue' | 'reset'
export const stations = [
  {x:-6,y:4,z:9, name:'泄压阀',verb:'拧阀泄压', reason:'锅炉过压'},
  {x:6,y:4,z:9,name:'滤芯',verb:'清理滤芯',reason:'滤芯堵塞'},
  {x:-7,y:0,z:-3,name:'传动齿轮',verb:'给齿轮上油',reason:'齿轮干涩'},
  {x:7,y:0,z:-3,name:'装甲裂口',verb:'焊接裂纹',reason:'甲壳开裂'},
]
export const aims = ['舰体','主炮','关节']
const clamp = (n:number,max=100) => Math.min(max,Math.max(0,n))
export const angleDelta = (n:number) => Math.atan2(Math.sin(n), Math.cos(n))
export const towards = (a:Vector3,b:Vector3) => Math.atan2(b.x-a.x, a.z-b.z)
export const at = (f:Frame, x=0,y=0,z=0) => new Vector3(x,y,z).applyMatrix4(f.matrix)
export const holdFrame:Frame = {id:'hold',space:'hold',matrix:new Matrix4()}
export const boardRange = 165

export class Vessel implements Frame {
  readonly id:string
  readonly name:string
  readonly space = 'deck'
  readonly matrix=new Matrix4()
  readonly pos: Vector3
  readonly velocity=new Vector3()
  readonly loadout:(Part|null)[]=slots.map(()=>null)
  readonly gunFiredAt=slots.map(()=>-20)
  readonly gunAim=slots.map(()=>new Vector3())
  readonly wrecks=new Set<number>()
  heading=0
  speed=0
  hull=100
  joint=0
  hitAt=-10
  firedAt=-10
  aimAt=new Vector3()
  awake=false
  looted=false
  revision=0
  constructor(id:string,name:string,x:number,z:number) {
    this.id=id; this.name=name; this.pos=new Vector3(x,0,z)
    if(id===homeId) {
      this.loadout[0]='cannon';this.loadout[3]='hook';this.loadout[8]='boiler';this.loadout[15]='forge'
      this.loadout[16]='watch';this.loadout[22]='turbine'
    } else {
      this.loadout[0]='wall';this.loadout[3]='wall';this.loadout[6]='cannon';this.loadout[12]='boiler'
      this.loadout[15]='turbine';this.loadout[20]='watch';this.loadout[23]='wall'
      this.heading=Math.PI
    }
    this.pose(0)
  }
  get cannon(){return this.loadout.indexOf('cannon')}
  get boardable(){return this.hull<=55 || this.joint>0 || this.cannon<0}
  count(part:Part){return this.loadout.filter(p=>p===part).length}
  get weight(){return this.loadout.reduce((s,p)=>s+(p?catalogue[p].mass:0),0)}
  pose(t:number){
    const k=t*1.22+this.id.length
    const stride=Math.min(1,Math.abs(this.speed)/6)
    this.pos.y=.34*Math.sin(k)+stride*.25*Math.sin(2.2*k)
    this.matrix.compose(this.pos,new Quaternion().setFromEuler(new Euler(.012*Math.sin(k),-this.heading,.018*Math.cos(.79*k),'YXZ')),new Vector3(1,1,1))
  }
  sync(physics:Physics){
    this.revision++
    physics.blocks(this.id,this.loadout.map((p,i)=>p?{...slots[i],width:3.28,depth:3.28,height:catalogue[p].h}:null))
  }
}

export interface Island extends Frame {space:Size; pos:Vector3; name:string; mined:boolean; searched:boolean}
function island(id:string,name:string,x:number,z:number,size:Size,azimuth=0):Island {
  const pos=new Vector3(x,0,z)
  const matrix=new Matrix4().makeRotationY(azimuth).setPosition(pos)
  return {id,name,pos,space:size,matrix,mined:false,searched:false}
}
const clamp01=(x:number)=>clamp(x,1)
const specials = () => [island('iris','星陨遗迹',-91,-57,'small',1.74),island('gate','旧王庭',-270,257,'large'),
  island('flint','铜绿矿场',72,-336,'small'),island('tide','潮汐神庙',-413,-164,'large'),island('reed','风铃屿',160,83,'medium')]

export class Voyage {
  readonly physics:Physics
  readonly home=new Vessel(homeId,'破晓号',0,0)
  readonly foes=[new Vessel('raider','赤牙 · 掠夺者',86,-248),new Vessel('reaver','铁狱 · 执刑者',-523,-375)]
  readonly ships=[this.home,...this.foes]
  readonly islands: Island[]=specials()
  readonly active=new Map<string,Island>()
  private lastChunk=''
  mode:Mode='sail'
  study=false
  shot=0
  cleanFrame=false
  returnMode:Mode='sail'
  clock=0
  holdClock=0
  private battleRemainder=0
  private loading=false
  private readonly volley:{at:number;slot:number;target:Vessel;aim:number;offset:{x:number;y:number}}[]=[]
  throttle=0
  energy=88
  endurance=96
  faults=[52,18,29,12]
  ore=58
  steel=14
  plans=0
  mined=0
  built=0
  services=0
  spoils=0
  forging=0
  storm=0
  poison=0
  part:Part='turbine'
  selected=-1
  aim=0
  offset={x:0,y:0}
  paused=false
  ended=false
  victory=false
  transition=0
  indoorReady=false
  outdoorReady=false
  indoorRequest=false
  station=-1
  progress=0
  task=-1
  notice=''
  private noticeLeft=0
  rope: {from:Frame;to:Frame;start:Vector3;end:Vector3;time:number;mine?:Island}|null=null
  private readonly bursts=new Map<number,{target:Projectile;remaining:number}>()
  onEnter:()=>void=()=>{}
  onCombat:(cue:CombatCue)=>void=()=>{}
  constructor(physics:Physics){
    this.physics=physics
    for(let i=-7;i<=7;i++)for(let j=-7;j<=7;j++){
      const x=i*345+120*Math.sin(i*128+j*41),z=j*345+119*Math.cos(i*51-j*23)
      if(Math.hypot(x,z)<320||this.islands.some(a=>Math.hypot(a.pos.x-x,a.pos.z-z)<145))continue
      this.islands.push(island(`isle${i}:${j}`,['苍石拱门','无名遗都','落星礁','守望尖塔'][Math.abs(i+j)%4],x,z,(['large','small','medium'] as const)[Math.abs(i-j)%3]))
    }
    for(const s of this.ships){physics.add(s);s.sync(physics)}
    physics.add(holdFrame);physics.enter(homeId,new Vector3(0,0,2.1))
    this.chunks()
  }
  get stopped(){return this.paused || this.ended || this.victory}
  inspect(){
    const site=this.active.get('iris')!
    this.physics.add(site);this.physics.enter(site.id,new Vector3(0,0,6.4))
    this.mode='walk';this.study=true
  }
  get aboard(){return this.physics.bound===homeId}
  get inHold(){return this.physics.bound==='hold'}
  get world(){return this.inHold ? holdFrame : this.ships.find(s=>s.id===this.physics.bound) ?? this.active.get(this.physics.bound)!}
  get target(){return this.foes.filter(s=>!s.looted).sort((a,b)=>a.pos.distanceToSquared(this.home.pos)-b.pos.distanceToSquared(this.home.pos))[0]}
  get range(){return 245+80*this.home.count('watch')}
  get hookRange(){return 86+54*this.home.count('hook')}
  get weather(){return this.poison>.32?'毒雾区':this.storm>.32?'雷暴区':'晴空'}
  get reload(){return Math.max(0,reloadSeconds-(this.clock-this.home.firedAt))}
  get nearHatch(){return this.aboard && this.physics.foot.length()<3.35}
  get taskName(){return this.faults.map((n,i)=>n>=76?stations[i].reason:'').filter(Boolean)[0]}
  get objective(){
    if(!this.mined)return '发射钩索，采集遗迹矿石'
    if(!this.built)return '在背甲空位建造一座模块'
    if(!this.services)return '进入动力舱，完成一次检修'
    if(this.spoils===0)return '击伤敌方巨兽，接舷夺取图纸'
    if(this.spoils===1)return '击败另一名掠夺者，夺回航路'
    return '航路已打通 · 自由探索'
  }
  toast(text:string, seconds=2.6){this.notice=text;this.noticeLeft=seconds}
  chunks(){
    const p=this.home.pos, key=`${Math.round(p.x/70)}:${Math.round(p.z/70)}`
    if(key===this.lastChunk)return
    this.lastChunk=key
    for(const o of this.islands){
      const d=p.distanceTo(o.pos)
      if(d<1030) this.active.set(o.id,o)
      else if(d>1120 && o!==this.rope?.to && o.id!==this.physics.bound) this.active.delete(o.id)
    }
  }
  nearest(unmined=false){
    let best: Island|undefined, distance=Infinity
    for(const a of this.active.values()){
      const d=a.pos.distanceTo(this.home.pos)
      if(d<distance && (unmined?!a.mined:!a.searched)){best=a;distance=d}
    }
    return best
  }
  get zipTarget():Vessel|Island|undefined {
    const foe=this.target
    if(foe?.boardable && foe.pos.distanceTo(this.home.pos)<=boardRange) return foe
    if(this.mode==='gun')return
    const a=this.nearest()
    if(a && a.pos.distanceTo(this.home.pos)<=145) return a
  }
  get focus(){
    if(!this.aboard)return this.world
    if(this.mode==='gun'||this.target?.awake||this.services&&this.built&&this.mined)return this.target??this.nearest()
    return this.nearest(true) ?? this.target
  }
  get closeCannon(){const p=this.physics.foot;return slots.findIndex((s,i)=>this.home.loadout[i]==='cannon' && Math.hypot(p.x-s.x,p.z-s.z)<3.6)}
  get recovered(){
    const f=this.world
    return f instanceof Vessel?f.looted:!!this.active.get(f.id)?.searched
  }
  get action(){
    if(this.physics.flying)return '滑索航行中'
    if(this.transition)return this.inHold?'返回背甲':'舱门开启中'
    if(this.inHold) return this.station>=0?stations[this.station].verb:this.physics.foot.z>8?'返回甲板':'靠近检修站'
    if(!this.aboard){
      const f=this.world
      return this.recovered?'返回母舰':f instanceof Vessel?'夺取战利品':'搜寻图纸'
    }
    if(this.mode==='gun')return this.reload>0?`装填 ${(Math.ceil(this.reload*10)/10).toFixed(1)}s`:'开炮'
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
    if(this.mode==='hold')return this.station>=0?'按住交互键完成检修':this.physics.foot.z>8?'左右检修阀门与滤芯 · 沿中间斜坡下行':'检修后沿中央斜坡返回上层'
    if(!this.aboard)return this.action==='返回母舰'?'战利品已装载':'走到宝箱前，按交互键开启'
    if(this.mode==='walk')return this.nearHatch?'背甲中央 · 液压舱门':'走近船舵、舱门或重炮进行交互'
    if(this.mode==='gun')return '切换目标部位 · 拖动微调瞄准'
    if(this.taskName)return this.taskName+' · 前往动力舱检修'
    if(this.built && !this.services)return '切换甲板视角，从中央舱门进入动力舱'
    return ''
  }
  changeMode(mode:Mode){
    this.selected=-1;this.mode=mode;this.offset={x:0,y:0}
    this.onEnter()
  }
  command(c:Command){
    if(c==='pause'&&!this.ended&&!this.victory){this.paused=!this.paused;return}
    if(c==='continue'){this.victory=this.paused=false;return}
    if(c==='respawn'&&this.ended){
      this.volley.length=0;this.bursts.clear();this.battleRemainder=0
      this.ended=false;this.home.hull=this.energy=this.endurance=100;this.home.joint=0
      this.faults=[25,0,0,0];this.home.pos.set(0,0,0);this.home.heading=0;this.home.speed=this.throttle=0
      this.rope=null;this.task=-1;this.transition=0;this.progress=0;this.steel=Math.max(this.steel,6);this.ore=Math.max(this.ore,20)
      this.home.pose(this.clock);this.physics.enter(homeId,new Vector3(0,0,2));this.changeMode('sail');return
    }
    if(this.stopped||this.physics.flying||this.transition)return
    if(c==='act'){this.interact();return}
    if(c==='zip'&&!this.inHold){this.zip();return}
    if(!this.aboard)return
    if(c==='deck'||c==='helm')this.changeMode(this.mode==='sail'&&c==='deck'?'walk':'sail')
    else if(c==='build'){
      if(this.mode==='build')this.changeMode(this.returnMode)
      else {this.returnMode=this.mode==='walk'?'walk':'sail';this.changeMode('build')}
    }
    else if(c==='gun'){
      if(this.mode==='gun')this.changeMode(this.returnMode)
      else if(this.home.cannon<0)this.toast('需要先在背甲上建造蒸汽重炮')
      else if(!this.target)this.toast('附近航路已安全')
      else {this.returnMode=this.mode==='walk'?'walk':'sail'; this.changeMode('gun')}
    }else if(c==='aim'){this.aim=(this.aim+1)%3;this.offset={x:0,y:0}}
    else if(c==='remove'&&this.mode==='build')this.place(true)
  }
  place(remove=false){
    const i=this.selected
    if(i<0){this.toast('先点选背甲上的建造锚点');return}
    const prev=this.home.loadout[i]
    if(remove){
      if(!prev)return
      this.ore+=Math.floor(catalogue[prev].ore*.65);this.steel+=Math.floor(catalogue[prev].steel*.65)
      this.home.loadout[i]=null;this.toast('已拆除 · 回收部分材料')
      this.cancelGun(i)
    }else{
      if(prev){this.toast('该锚点已有模块');return}
      const p=this.physics.foot,s=slots[i],cfg=catalogue[this.part]
      if(Math.abs(p.x-s.x)<2.1&&Math.abs(p.z-s.z)<2.1){this.toast('舰长正站在这里，请先移开');return}
      if(this.plans<cfg.plans){this.toast('需要古代图纸 · 登岛或夺宝获取');return}
      if(this.ore<cfg.ore||this.steel<cfg.steel){this.toast('材料不足 · 采矿或登岛搜刮');return}
      this.ore-=cfg.ore;this.steel-=cfg.steel;this.home.loadout[i]=this.part;this.built++
      this.home.wrecks.delete(i)
      this.toast(`${cfg.name}已上线 · 负重 +${cfg.mass} 吨`)
    }
    this.home.sync(this.physics);this.selected=-1
  }
  private interact(){
    if(this.inHold){
      if(this.station>=0)this.task=this.station
      else if(this.physics.foot.z>8)this.transition=.001
      else this.toast('上层检修阀门与滤芯，下层维护齿轮与装甲')
    }else if(!this.aboard){
      const f=this.world,p=this.physics.foot
      if(this.recovered){this.zip();return}
      if(Math.hypot(p.x-cacheSite.x,p.z-cacheSite.z)>3.4){this.toast('再靠近宝箱一些');return}
      if(f instanceof Vessel){
        f.looted=true;f.awake=false;this.spoils++;this.steel+=16;this.plans+=2;this.ore+=40
        this.toast('敌舰宝库 · 原矿 +40，钢材 +16，图纸 +2')
      }else{
        const a=this.active.get(f.id)!;a.searched=true;this.plans++;this.steel+=5;this.ore+=10
        this.toast('遗迹宝库 · 原矿 +10，钢材 +5，图纸 +1')
      }
    }else if(this.mode==='build')this.place()
    else if(this.mode==='gun')this.fire()
    else if(this.mode==='walk'&&this.nearHatch){this.indoorRequest=true;this.transition=.001}
    else if(this.mode==='walk'&&this.physics.foot.distanceTo(new Vector3(0,0,-16))<3.4)this.changeMode('sail')
    else if(this.mode==='walk'&&this.closeCannon>=0)this.command('gun')
    else if(!this.rope){
      const mine=this.nearest(true)
      if(!mine||mine.pos.distanceTo(this.home.pos)>this.hookRange){this.toast(`靠近未采集的遗迹至 ${this.hookRange} 米内`);return}
      const s=slots[this.home.loadout.indexOf('hook')]??{x:0,z:-16}
      this.rope={from:this.home,to:mine,start:new Vector3(s.x,5,s.z),end:new Vector3(0,2,-2),time:0,mine}
    }
  }
  private zip(){
    if(this.rope)return
    const to=this.aboard?this.zipTarget:this.home
    if(!to){this.toast(this.mode==='gun'?`击破防线后，靠近敌舰至 ${boardRange} 米内`:`靠近遗迹至 145 米内，或击伤敌舰后靠近至 ${boardRange} 米内`);return}
    if(!(to instanceof Vessel))this.physics.add(to)
    const landing=new Vector3(0,0,to===this.home?2:4.5)
    this.rope={from:this.world,to,start:this.physics.foot.clone(),end:landing,time:0}
    this.physics.zip(to.id,landing);this.throttle=0;this.changeMode('walk')
  }
  aimPoint(foe:Vessel,aim=this.aim,offset=this.offset){
    let p:Vector3
    if(aim===1 && foe.cannon>=0){const s=slots[foe.cannon];p=at(foe,s.x,2,s.z)}
    else if(aim===2){
      const relative=this.home.pos.clone().applyMatrix4(foe.matrix.clone().invert())
      p=at(foe,relative.x>=0?15:-15,-13,relative.z>=0?10:-10)
    }else p=at(foe,0,-5,0)
    const side=foe.pos.clone().sub(this.home.pos).cross(new Vector3(0,1,0)).normalize()
    return p.addScaledVector(side,offset.x).add(new Vector3(0,offset.y,0))
  }
  private cancelGun(slot:number){
    this.bursts.delete(slot)
    const index=this.volley.findIndex(g=>g.slot===slot)
    if(index>=0)this.volley.splice(index,1)
    this.home.gunFiredAt[slot]=-20
  }
  private fire(){
    const a=this.home,b=this.target
    if(!b||this.reload>0)return
    if(a.cannon<0){this.changeMode('sail');return}
    if(a.pos.distanceTo(b.pos)>this.range){this.toast(`目标超出 ${this.range} 米射程`);return}
    if(this.energy<6){this.toast('动力不足，停船等待恢复');return}
    this.energy-=6;b.awake=true;this.loading=true
    for(let i=a.cannon+1;i<slots.length;i++)if(a.loadout[i]==='cannon'){
      this.volley.push({at:this.clock+.12*(this.volley.length+1),slot:i,target:b,aim:this.aim,offset:{...this.offset}})
    }
    this.shoot(a,b,this.aimPoint(b))
  }
  private shoot(a:Vessel,b:Vessel,p:Vector3,secondary?:number){
    const slot=secondary??a.cannon,s=slots[slot],pivot=at(a,s.x,gunPivot,s.z)
    const aim=a.gunAim[slot].copy(p).addScaledVector(b.velocity,flightSeconds(pivot.distanceTo(p)))
    a.gunFiredAt[slot]=this.clock
    if(secondary===undefined){a.firedAt=this.clock;a.aimAt.copy(aim)}
    const start=this.physics.fire(a.id,pivot,aim,secondary===undefined?undefined:8)
    this.onCombat({kind:'fire',owner:a.id,target:b.id,point:start,slot})
    if(b===this.home)this.onCombat({kind:'incoming',owner:a.id,target:b.id,point:start,slot})
  }
  private gunnery(){
    const a=this.home
    while(this.volley.length&&this.volley[0].at<=this.clock){
      const {slot,target,aim,offset}=this.volley.shift()!
      if(!target.looted&&a.pos.distanceTo(target.pos)<=this.range)this.shoot(a,target,this.aimPoint(target,aim,offset),slot)
    }
    if(this.loading&&!this.reload){
      this.loading=false
      this.onCombat({kind:'loaded',owner:a.id,target:a.id,point:a.pos})
    }
    if(!this.physics.shots.length){this.bursts.clear();return}
    for(let slot=0;slot<slots.length;slot++){
      if(a.loadout[slot]!=='flak')continue
      const burst=this.bursts.get(slot)
      if(this.clock-a.gunFiredAt[slot]<(burst?.remaining ? .075:13))continue
      const s=slots[slot],pivot=at(a,s.x,gunPivot,s.z)
      const shot=this.physics.defend(a.id,slot,pivot,a.gunAim[slot],burst?.target)
      if(!shot){this.bursts.delete(slot);continue}
      if(!burst)this.bursts.set(slot,{target:shot.target,remaining:2})
      else if(!--burst.remaining)this.bursts.delete(slot)
      a.gunFiredAt[slot]=this.clock
      this.onCombat({kind:'flak',owner:a.id,target:shot.target.owner,point:shot.point,slot})
    }
  }
  private contact(dt:number,hold:boolean){
    const p=this.physics.foot
    this.station=this.inHold?stations.findIndex(s=>Math.hypot(p.x-s.x,p.z-s.z,p.y-s.y)<3.25):-1
    if(this.transition){
      this.transition=Math.min(1,this.transition+dt)
      if(this.transition>=1&&(this.inHold?this.outdoorReady:this.indoorReady)){
        this.transition=0;this.task=-1;this.progress=0;this.station=-1
        this.indoorRequest=false
        if(this.inHold){this.physics.enter(homeId,new Vector3(0,0,2.3));this.changeMode('walk')}
        else{this.physics.enter('hold',new Vector3(0,4,9));this.changeMode('hold')}
      }
    }else if(this.inHold){
      if(this.task<0)return
      if(this.station!==this.task||!hold){this.task=-1;this.progress=0;return}
      this.progress+=dt/.98
      if(this.progress>=1){
        this.faults[this.task]=0;this.services++
        if(this.task===3)this.home.hull=clamp(this.home.hull+42)
        if(this.task===2){this.endurance=100;this.home.joint=0}
        this.energy=clamp(this.energy+15)
        this.toast(`${stations[this.task].name}检修完成`);this.task=-1;this.progress=0
      }
    }
  }
  private navigate(dt:number,steer:number){
    const a=this.home
    this.storm=clamp01(1-Math.hypot(a.pos.x-30,a.pos.z+430)/230)
    this.poison=clamp01(1-Math.hypot(a.pos.x+395,a.pos.z+165)/195)
    const speed=this.throttle/3,load=a.weight/110
    const boost=a.count('turbine')*.6+a.count('boiler')*1.15
    this.faults[0]=clamp(this.faults[0]+dt*(a.count('boiler')*.12+speed*.24))
    this.faults[1]=clamp(this.faults[1]+this.poison*dt*3)
    this.faults[2]=clamp(this.faults[2]+dt*speed*(.22+load*.24))
    this.energy=clamp(this.energy+dt*((.55+boost)*(1-this.faults[0]*.006)-speed*(1.5+load)-this.storm*.8))
    this.endurance=clamp(this.endurance+dt*(speed>.01?-speed*(.65+load):2.5))
    const condition=(a.joint>0 ? .58:1)*(this.energy<5 ? .55:1)*(this.endurance<5 ? .45:1)*(this.taskName ? .75:1)
    if((this.faults[0]>=95||this.faults[1]>=90||this.endurance<=0)&&a.hull>3)a.hull-=dt*.75
    if(a.count('forge')&&this.ore>=3){this.forging+=dt*a.count('forge');if(this.forging>=12){this.forging-=12;this.ore-=3;this.steel++}}
    a.heading+=steer*dt*.54
    a.speed+=(speed*20*condition/(1+load*.6)-a.speed)*(1-Math.exp(-dt*1.5))
    for(const b of this.foes){
      const dist=b.pos.distanceTo(a.pos)
      if(dist<194)b.awake=true
      if(dist>455)b.awake=false
      const hunt=b.awake&&!b.looted
      const turn=hunt?towards(b.pos,a.pos):Math.PI+Math.sin(this.clock/17)*1.4
      b.heading+=clamp01(dt*1.3)*angleDelta(turn-b.heading)
      b.speed=b.hull<=0||b.looted?0:hunt?(dist>103?7:0)*(b.joint>0?.29:1):.85
      if(hunt&&b.cannon>=0&&b.hull>0&&dist<240&&this.clock-b.firedAt>10&&this.physics.bound!==b.id){
        const aim=at(a,Math.sin(this.clock)*7,-2,Math.cos(this.clock)*11);this.shoot(b,a,aim)
      }
    }
    for(const s of this.ships){
      s.joint=Math.max(0,s.joint-dt)
      s.velocity.set(Math.sin(s.heading)*s.speed,0,-Math.cos(s.heading)*s.speed);s.pos.addScaledVector(s.velocity,dt)
      if(s===a){
        for(const o of this.active.values()){
          const d=Math.hypot(o.pos.x-a.pos.x,o.pos.z-a.pos.z), limit=radii[o.space]+25
          if(d<limit){a.pos.x+=(a.pos.x-o.pos.x)*(limit-d)/d;a.pos.z+=(a.pos.z-o.pos.z)*(limit-d)/d}
        }
        if(a.pos.length()>2240){a.pos.setLength(2239);this.throttle=0;this.toast('抵达航图边界，请转向')}
      }
      s.pose(this.clock)
    }
    this.chunks()
  }
  update(dt:number,move:Vector3,steer:number,jump:boolean,hold:boolean){
    if(this.stopped)return
    if(this.notice&&(this.noticeLeft-=dt)<=0)this.notice=''
    if(this.inHold){
      this.holdClock+=dt
      this.physics.stepHold(dt,move,jump)
      this.battleRemainder+=dt
      while(this.battleRemainder>=.1&&!this.ended){
        this.battleRemainder-=.1
        this.battle(.1,move,0,false)
      }
      if(this.transition&&this.transition+dt>=1&&this.outdoorReady&&this.battleRemainder>0&&!this.ended){
        this.battle(this.battleRemainder,move,0,false)
        this.battleRemainder=0
      }
      if(!this.ended)this.contact(dt,hold)
      return
    }
    this.battle(dt,move,steer,jump)
    if(!this.study&&!this.stopped)this.contact(dt,hold)
  }
  private battle(dt:number,move:Vector3,steer:number,jump:boolean){
    this.clock+=dt
    if(this.study)return
    this.navigate(dt,steer);this.gunnery()
    const hits=this.inHold?this.physics.stepBattle(dt):this.physics.step(dt,move,jump)
    for(const hit of hits){
      if(hit.intercept){
        this.onCombat({kind:'intercept',owner:hit.owner,target:hit.target,point:hit.point,slot:hit.slot})
        this.toast('防空机枪拦截来袭炮弹');continue
      }
      const victim=this.ships.find(v=>v.id===hit.target)
      if(!victim)continue
      const player=victim===this.home
      const damage=player?hit.damage*(1-Math.min(.48,victim.count('wall')*.08)):hit.damage
      victim.hull=clamp(victim.hull-damage);victim.hitAt=this.clock
      if(player)this.faults[3]=clamp(this.faults[3]+damage*1.7)
      if(hit.joint)victim.joint=30
      if(hit.slot>=0){
        victim.wrecks.add(hit.slot);victim.loadout[hit.slot]=null;victim.revision++
        if(player)this.cancelGun(hit.slot)
        this.physics.destroy(victim.id,hit.slot)
      }
      if(!this.inHold)this.physics.explode(hit.point)
      this.onCombat({kind:'impact',owner:hit.owner,target:hit.target,point:hit.point,slot:hit.slot,joint:hit.joint})
      this.toast(player?'甲壳受击！可进舱焊接裂纹':hit.joint?'命中关节 · 敌舰减速':hit.slot>=0?'敌方模块已摧毁':`命中舰体 · 伤害 ${damage}`)
      if(this.mode==='gun'&&this.home.cannon<0)this.changeMode('sail')
    }
    const r=this.rope
    if(r){
      r.time+=dt
      if(r.mine && r.time>=2.2){
        const reward=16+this.home.count('hook')*6
        r.mine.mined=true;this.ore+=reward;this.mined++;this.rope=null;this.toast(`采集完成 · 原矿 +${reward}`)
      }else if(!r.mine&&!this.physics.flying){
        if(r.from.space!=='deck')this.physics.remove(r.from.id)
        this.rope=null;this.changeMode('walk')
        if(this.aboard&&this.spoils===this.foes.length&&!this.finished){this.finished=this.victory=true}
      }
    }
    if(this.home.hull<=0)this.ended=true
  }
  private finished=false
}
