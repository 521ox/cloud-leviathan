import { PerspectiveCamera, Vector3 } from 'three/webgpu'
import { at, cacheSite, homeId, slots } from './space'
import type { CombatCue } from './feedback'
import { extraction, sentry } from './data/raid'
import { building, catalogue, stations } from './data/modules'
import type { GameView } from './sim/view'

const tau=2*Math.PI, deg=180/Math.PI, ivory='#fff6e3', gold='#f1d6a4', teal='#a5dcd9', red='#ff927a'
const azimuth=(a:number)=>(a+3600)%360
const rose=['北','东北','东','东南','南','西南','西','西北']
const bearing=(delta:Vector3)=>Math.atan2(delta.x,-delta.z)

export class Plotter {
  private ctx:CanvasRenderingContext2D
  private map:CanvasRenderingContext2D
  private width=1
  private height=1
  private points:{x:number; y:number;index:number}[]=[]
  private face=new Vector3()
  private game:GameView
  private cam:PerspectiveCamera
  private next=0
  private impact=-1
  private critical=false
  private incoming=-1
  constructor(g:GameView,camera:PerspectiveCamera){
    this.game=g;this.cam=camera
    this.ctx=(document.getElementById('plot') as HTMLCanvasElement).getContext('2d')!
    this.map=(document.getElementById('chart') as HTMLCanvasElement).getContext('2d')!
    this.map.canvas.width=this.map.canvas.height=360;this.map.scale(2,2)
  }
  resize(w:number,h:number){
    this.width=w;this.height=h
    const d=Math.min(2,window.devicePixelRatio)
    this.ctx.canvas.width=w*d;this.ctx.canvas.height=h*d;this.ctx.scale(d,d)
  }
  combat(cue:CombatCue){
    if(cue.kind==='impact'&&cue.owner===homeId){
      this.impact=this.game.run.clock
      this.critical=!!cue.joint||(cue.slot??-1)>=0
    }
    if(cue.kind==='incoming')this.incoming=Math.max(this.incoming,this.game.run.clock+cue.point.distanceTo(this.game.run.home.pos)/cue.speed)
    if((cue.kind==='intercept'||(cue.kind==='impact'&&cue.target===homeId))&&!this.game.physics.shots.some(p=>p.owner!==homeId))this.incoming=-1
  }

  private halo(x:number,y:number,width:number,height:number,accent=false){
    const c=this.ctx
    c.save();c.shadowBlur=0;c.shadowOffsetY=0
    const fade=c.createLinearGradient(x,0,x+width,0)
    fade.addColorStop(0,'transparent');fade.addColorStop(.2,'#04131ea8')
    fade.addColorStop(.8,'#04131ea8');fade.addColorStop(1,'transparent')
    c.fillStyle=fade;c.fillRect(x,y,width,height)
    if(accent){
      const line=c.createLinearGradient(x+width*.14,0,x+width*.86,0)
      line.addColorStop(0,'transparent');line.addColorStop(.3,'#ecd19c94')
      line.addColorStop(.7,'#ecd19c94');line.addColorStop(1,'transparent')
      c.fillStyle=line;c.fillRect(x+width*.14,y+height-1,width*.72,1)
    }
    c.restore()
  }
  private warningRibbon(x:number,y:number,width:number,height:number){
    const c=this.ctx
    c.save();c.shadowBlur=0;c.shadowOffsetY=0
    const fade=c.createLinearGradient(x,0,x+width,0)
    fade.addColorStop(0,'transparent');fade.addColorStop(.16,'#361416d9')
    fade.addColorStop(.84,'#361416d9');fade.addColorStop(1,'transparent')
    c.fillStyle=fade;c.fillRect(x,y,width,height)
    const rim=c.createLinearGradient(x+width*.1,0,x+width*.9,0)
    rim.addColorStop(0,'transparent');rim.addColorStop(.25,red)
    rim.addColorStop(.75,red);rim.addColorStop(1,'transparent')
    c.fillStyle=rim;c.fillRect(x+width*.1,y,width*.8,1.5);c.fillRect(x+width*.1,y+height-1,width*.8,1)
    c.restore()
  }
  private battle(t:number){
    const g=this.game,c=this.ctx,w=this.width,h=this.height
    c.save();c.translate(w/2,h/2)
    if(g.mode==='gun'){
      if(g.reload>0){
        c.beginPath();c.arc(0,0,57,-Math.PI/2,-Math.PI/2+tau*(1-g.reload/g.run.home.mainGun.reload))
        c.lineWidth=2.5;c.strokeStyle=teal;c.stroke()
      }
      const age=t-this.impact
      if(age<.34){
        const inner=11+Math.exp(-age*16)*16
        c.globalAlpha=Math.min(1,(.34-age)*6);c.strokeStyle=this.critical?red:ivory
        c.lineWidth=3;c.shadowColor='#101010';c.shadowBlur=4;c.beginPath()
        for(let i=0;i<4;i++){
          c.moveTo(inner,inner);c.lineTo(inner+9,inner+9);c.rotate(Math.PI/2)
        }
        c.stroke();c.globalAlpha=1
      }
    }
    if(t<this.incoming){
      const label=g.inHold?`炮弹来袭  ·  甲壳 ${Math.ceil(g.run.home.hull)}%`:'炮弹来袭'
      c.font='700 14px system-ui,sans-serif';c.textAlign='center'
      const span=c.measureText(label).width+48,y=-Math.min(h*.25,Math.max(72,h/2-218))
      this.warningRibbon(-span/2,y-18,span,29)
      c.fillStyle='#ffc5b4';c.fillText(label,0,y+2)
    }
    c.restore()
  }
  private compass(heading:number){
    const c=this.ctx,w=this.width,small=w<800
    const compact=this.height<=520&&w>this.height
    const length=compact?Math.min(230,w*.23):Math.min(420,small?w*.6:w*.32)
    const y=compact?24:w<=760?56:w<980?64:30
    const course=azimuth(heading*deg)
    c.save();c.translate(compact?Math.min(w/2,w-240-length/2):w/2,y);c.lineWidth=1
    const shade=c.createLinearGradient(-length*.58,0,length*.58,0)
    shade.addColorStop(0,'transparent');shade.addColorStop(.26,'#04131e66')
    shade.addColorStop(.74,'#04131e66');shade.addColorStop(1,'transparent')
    c.fillStyle=shade;c.fillRect(-length*.58,-14,length*1.16,34)
    c.shadowColor='#05121e';c.shadowBlur=3;c.shadowOffsetY=1
    c.textAlign='center';c.font=`bold ${small?11:13}px Georgia,serif`
    for(let i=Math.ceil(course-61);i<course+62;i++){
      if(i%5!==0)continue
      const x=(i-course)*length/125,major=i%45===0
      c.globalAlpha=Math.min(1,1.8-Math.abs(i-course)/36)
      c.fillStyle=major?gold:ivory
      if(major)c.fillText(rose[azimuth(i)/45],x,3)
      else if(i%15===0&&!small&&!compact)c.fillText(String(azimuth(i)),x,3)
      c.fillRect(Math.round(x),8,1,i%15===0?9:4)
    }
    c.globalAlpha=1;c.fillStyle=gold
    c.beginPath();c.moveTo(-5,22);c.lineTo(0,15);c.lineTo(5,22);c.fill()
    c.strokeStyle='#f2cf8d9e';c.beginPath();c.moveTo(-length/2,20);c.lineTo(-8,20);c.moveTo(length/2,20);c.lineTo(8,20);c.stroke()
    const {waypoint,home}=this.game.run
    if(waypoint){
      const dx=waypoint.x-home.pos.x,dz=waypoint.z-home.pos.z,angle=Math.atan2(dx,-dz)-heading
      const offset=Math.atan2(Math.sin(angle),Math.cos(angle))*deg
      const x=Math.max(-.48,Math.min(.48,offset/125))*length
      c.fillStyle=teal;c.font='bold 13px system-ui,sans-serif'
      c.fillText('◆',x,24)
      const arrow=offset< -3?'◀':offset>3?'▶':'↑'
      const label=`${arrow} ${Math.round(azimuth(Math.atan2(dx,-dz)*deg))%360}° · ${Math.round(Math.hypot(dx,dz))} m`
      this.halo(-68,26,136,20);c.fillStyle=teal;c.fillText(label,0,40)
    }
    c.restore()
  }
  private chart(){
    const c=this.map,g=this.game
    c.clearRect(0,0,180,180);c.save();c.translate(90,90)
    c.beginPath();c.arc(0,0,86,0,tau);c.clip()
    const grad=c.createRadialGradient(4,-10,8,0,0,95)
    grad.addColorStop(0,'#203d4ad9');grad.addColorStop(1,'#041520ef');c.fillStyle=grad;c.fillRect(-90,-90,180,180)
    for(let i=0;i<72;i++){
      c.fillStyle=i%9===0?gold:'#d0b77e99';c.fillRect(-.7,-85,1.4,i%9===0?7:3)
      c.rotate(tau/72)
    }
    c.strokeStyle='#badfd937';c.lineWidth=.9
    for(const r of [24,48,73]){c.beginPath();c.arc(0,0,r,0,tau);c.stroke()}
    c.fillStyle='#bcd7cc31';c.fillRect(-75,0,150,1);c.fillRect(0,-75,1,150)
    const north=g.run.home.heading
    c.save();c.rotate(-north)
    c.fillStyle=ivory;c.font='bold 13px Georgia';c.textAlign='center';c.fillText('N',0,-65)
    for(const island of g.region.active.values()){
      const p=island.pos.clone().sub(g.run.home.pos).multiplyScalar(.216)
      if(p.length()>79)continue
      const r=island.space==='small'?4:island.space==='medium'?6:9
      c.beginPath()
      for(let i=0;i<13;i++){
        const a=i*tau/13,k=r*(.77+.23*Math.sin(i*9+island.pos.x))
        c.lineTo(p.x+k*Math.cos(a),p.z+k*Math.sin(a))
      }
      c.closePath();c.strokeStyle='#dac89d';c.fillStyle='#998660b8';c.fill();c.stroke()
      if(!island.mined){c.fillStyle=teal;c.fillRect(p.x-1.6,p.z-1.6,3.2,3.2)}
    }
    for(const foe of g.run.foes){
      if(foe.looted)continue
      const p=foe.pos.clone().sub(g.run.home.pos);const heading=bearing(p)
      c.save();c.rotate(heading);c.translate(0,-Math.min(p.length()*.216,76));c.fillStyle=red
      c.beginPath();c.moveTo(0,-5);c.lineTo(4,3);c.lineTo(0,1);c.lineTo(-4,3);c.fill();c.restore()
    }
    c.restore()
    c.fillStyle='#8ee3d92b';c.beginPath();c.moveTo(0,0);c.arc(0,0,72,-Math.PI*.62,-Math.PI*.38);c.fill()
    c.fillStyle=ivory;c.beginPath();c.moveTo(0,-10);c.lineTo(5,6);c.lineTo(0,3);c.lineTo(-5,6);c.fill();c.restore()
  }
  private project(p:Vector3){
    p.project(this.cam)
    return {x:this.width*(p.x+1)/2,y:this.height*(1-p.y)/2,front:p.z<1&&p.z>0}
  }
  private flag(p:Vector3,label:string,colour:string,level=1){
    const {x,y,front}=this.project(p),c=this.ctx
    if(!front||x<15||x>this.width-15||y<55||y>this.height-70)return
    c.save();c.translate(x,y);c.globalAlpha=level
    c.strokeStyle=colour;c.lineWidth=1.1;c.shadowBlur=5;c.shadowColor='#020c14'
    c.beginPath();c.moveTo(0,7);c.lineTo(-5.5,0);c.lineTo(0,-7);c.lineTo(5.5,0);c.closePath()
    c.fillStyle='#06172494';c.fill();c.stroke()
    c.fillStyle=colour;c.beginPath();c.arc(0,0,1.6,0,tau);c.fill()
    if(label){
      c.textAlign='center';c.font=`500 ${this.width<710?11.5:12.5}px system-ui, sans-serif`
      const width=c.measureText(label).width+34
      if(x>width*.5&&x<this.width-width*.5){
        this.halo(-width*.5,-32,width,21)
        c.shadowBlur=4;c.shadowColor='#020c14';c.shadowOffsetY=1
        c.fillStyle=ivory;c.fillText(label,0,-17)
      }
    }
    c.restore()
  }
  private waypoint(point:Vector3,name:string,tint:string){
    const mark=this.project(point.clone()),c=this.ctx
    if(mark.front&&mark.x>48&&mark.x<this.width-48&&mark.y>88&&mark.y<this.height-90){
      this.flag(point,name,tint)
      return
    }
    const left=point.applyMatrix4(this.cam.matrixWorldInverse).x<0
    c.save();c.translate(left?12:this.width-12,this.height*.51)
    c.font='500 12.5px system-ui,sans-serif';c.textAlign=left?'left':'right'
    const label=left?'‹  '+name:name+'  ›',width=c.measureText(label).width+28
    this.halo(left?-6:-width+6,-13,width,22)
    c.shadowBlur=4;c.shadowColor='#020c14';c.shadowOffsetY=1
    c.fillStyle=tint;c.fillText(label,left?6:-6,2);c.restore()
  }
  private beacon(point:Vector3,label:string){
    const c=this.ctx,{x,y,front}=this.project(point.clone())
    c.save();c.font='500 12.5px system-ui,sans-serif';c.textAlign='center'
    const half=c.measureText(label).width/2+20
    const left=point.applyMatrix4(this.cam.matrixWorldInverse).x<0
    const edge=!front||x<half+8||x>this.width-half-8
    const px=edge?(left?half+8:this.width-half-8):x
    const cap=this.game.mode==='walk'?this.height*.5-28:this.height*.64
    const py=edge?this.height*.49:Math.max(86,Math.min(cap,y-30))
    c.translate(px,py)
    this.halo(-half,-12,half*2,23,true)
    c.shadowColor='#020c14';c.shadowBlur=5;c.shadowOffsetY=1
    c.fillStyle=ivory;c.fillText(label,0,4)
    if(edge){c.scale(left?-1:1,1);c.translate(half-4,0)}else c.translate(0,18)
    c.rotate(Math.PI/4);c.strokeStyle=gold;c.lineWidth=1.1;c.fillStyle='#061724b0'
    c.fillRect(-3.5,-3.5,7,7);c.strokeRect(-3.5,-3.5,7,7);c.fillStyle=gold;c.fillRect(-1.2,-1.2,2.4,2.4);c.restore()
  }
  private serviceMarkers(){
    const g=this.game,upper=g.physics.foot.y>2
    const priority=g.station>=0?g.station:g.run.services&&!g.run.taskName?-1:g.run.faults.indexOf(Math.max(...g.run.faults))
    stations.forEach((s,i)=>{
      if(priority>=0?i!==priority:upper!==(s.y>0))return
      const markerHeight=this.width<=420&&i===g.station?1.52:1.99
      const point=new Vector3(s.x,s.y+markerHeight,s.z+(i===0?.73:.26))
      const tint=i===priority?teal:g.run.faults[i]>70?red:gold
      const name=i===priority&&g.station<0?`${s.y?'上层':'下层'} · ${s.name}`:s.name
      this.waypoint(point,name,tint)
    })
  }
  private raidMarkers(raid:NonNullable<GameView['raid']>){
    const g=this.game,p=g.physics.foot
    if(g.inHold){
      if(!raid.remaining)this.waypoint(new Vector3(0,3.6,-5.9),'敌舰心脏',red)
      else if(p.z<8){
        const ramp=Math.abs(p.x)>2.5&&p.y<2
        this.waypoint(ramp?new Vector3(0,1,-1):new Vector3(0,5,9),ramp?'中央斜坡':'上层舱门',teal)
      }
      return
    }
    if(raid.lock)this.flag(at(raid.foe,sentry.x,3.2,sentry.z),'警戒炮',red)
    if(raid.remaining)this.waypoint(at(raid.foe,0,1.5,extraction.z),'撤离滑索',teal)
    else if(!g.nearHatch)this.waypoint(at(raid.foe,0,1.3,0),'中央舱门',gold)
  }
  private build(){
    const g=this.game,c=this.ctx
    this.points=[]
    const foot=g.physics.foot
    const recommended=g.run.built||g.ui.selected>=0&&!g.run.home.loadout[g.ui.selected]?-1:
      slots.findIndex(({x,z},i)=>!g.run.home.loadout[i]&&(Math.abs(foot.x-x)>=building.clearance||Math.abs(foot.z-z)>=building.clearance))
    slots.forEach(({x,z},i)=>{
      const part=g.run.home.loadout[i], selected=g.ui.selected===i
      const p=this.project(at(g.run.home,x,part?Math.min(3,catalogue[part].h):.18,z))
      this.points.push({x:p.x,y:p.y,index:i})
      c.save();c.translate(p.x,p.y)
      const r=Math.max(10,Math.min(this.width*.03,this.height*.023,18))
      if(i===recommended){
        c.strokeStyle='#f5dba5cc';c.lineWidth=1.5;c.shadowBlur=10;c.shadowColor=gold
        c.beginPath();c.arc(0,0,r+6,0,tau);c.stroke()
        c.setLineDash([3,4]);c.lineWidth=1;c.beginPath();c.arc(0,0,r+10,0,tau);c.stroke();c.setLineDash([])
        c.shadowBlur=0
      }
      if(part){
        c.fillStyle=selected?'#3d2b14e0':'#061824cc'
        c.strokeStyle=selected?'#fff0c2':'#ecd19cb0';c.lineWidth=selected?2:1.2
        c.beginPath();c.arc(0,0,r*.82,0,tau);c.fill();c.stroke()
        c.font='600 11px Georgia,serif';c.textAlign='center';c.fillStyle=selected?'#fff9ea':ivory
        c.fillText(String(i+1),0,4)
      }else{
        c.fillStyle=selected?'#28464fd9':'#0617229e'
        c.strokeStyle=selected?gold:'#ecd19c85';c.lineWidth=selected?2:1.1
        c.rotate(Math.PI/4);c.fillRect(-r*.64,-r*.64,r*1.28,r*1.28);c.strokeRect(-r*.64,-r*.64,r*1.28,r*1.28);c.rotate(-Math.PI/4)
        c.strokeStyle=selected?'#fff7df':gold;c.lineWidth=selected?1.7:1.2
        const arm=r*.34;c.beginPath();c.moveTo(-arm,0);c.lineTo(arm,0);c.moveTo(0,-arm);c.lineTo(0,arm);c.stroke()
      }
      c.restore()
    })
  }
  pick(x:number,y:number){
    const best=this.points.map(p=>({...p,d:Math.hypot(p.x-x,p.y-y)})).sort((a,b)=>a.d-b.d)[0]
    if(best?.d<42)return best.index
  }
  draw(t:number){
    const g=this.game,c=this.ctx
    c.clearRect(0,0,this.width,this.height)
    if(g.mode==='gun'||t<this.incoming)this.battle(t)
    if(g.mode==='build'){this.build();return}
    if(g.inHold){if(g.raid)this.raidMarkers(g.raid);else this.serviceMarkers();return}
    if(g.physics.flying)return
    this.compass(g.mode==='sail'?g.run.home.heading:bearing(this.cam.getWorldDirection(this.face)))
    if(t>=this.next){this.chart();this.next=t+.09}
    if(g.raid){this.raidMarkers(g.raid);return}
    if(!g.aboard){if(!g.recovered)this.flag(at(g.world,cacheSite.x,1.58,cacheSite.z),'图纸宝箱',gold);return}
    if(g.mode==='walk'){
      if(!g.run.services||g.run.taskName)this.beacon(at(g.run.home,0,1,0),g.nearHatch?'进入动力舱':'中央舱门')
      else if(!g.nearHatch)this.flag(at(g.run.home,0,1,0),'动力舱',teal)
      const helmDist=Math.hypot(g.physics.foot.x,g.physics.foot.z+16)
      this.flag(at(g.run.home,0,2.7,-16),helmDist<10?'驾驶台':'',gold,helmDist<10?1:.55);return
    }
    const foe=g.target
    if(g.mode==='gun'&&foe){this.flag(at(foe,0,12,0),foe.name,red);return}
    const island=g.nearest(true)??g.nearest()
    if(island){
      const d=island.pos.distanceTo(g.run.home.pos),ready=!island.mined&&!g.rope&&d<=g.hookRange
      if(ready&&!g.run.mined&&!foe?.awake)this.beacon(at(island,0,12,0),`${island.name} · 采集矿石`)
      else this.flag(at(island,0,16,0),`${island.name}  ·  ${Math.round(d)} m`,ready?teal:gold)
    }
    if(foe&&foe.pos.distanceTo(g.run.home.pos)<410)this.flag(at(foe,0,20,0),`${foe.name}  ·  ${Math.round(foe.pos.distanceTo(g.run.home.pos))} m`,red)
  }
}
