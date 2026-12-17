import { PerspectiveCamera, Vector3, MathUtils } from 'three/webgpu'
import { at, homeId, slots } from './space'
import { stations } from './data/modules'
import type { GameView } from './sim/view'
import type { CombatCue } from './feedback'

const {clamp, damp}=MathUtils
// Unit peak critically damped impulse. Each new launch restarts the envelope.
const impulse=(age:number,rate:number)=>age*rate*Math.exp(1-age*rate)
const forward=(yaw:number)=>new Vector3(Math.sin(yaw),0,-Math.cos(yaw))
const side=(yaw:number)=>new Vector3(Math.cos(yaw),0,Math.sin(yaw))
const portraits=[
  {center:[-1.18,3.9,0],angle:.14,elevation:.086,r:16.85,fov:39},
  {center:[2.22,6.38,-.2],angle:.47,elevation:.095,r:7.15,fov:41},
  {center:[-2.46,1.94,0],angle:-.16,elevation:.12,r:6.3,fov:44},
  {center:[2.17,2.76,-.2],angle:.23,elevation:.045,r:5.65,fov:41},
]

export class CameraRig {
  private orbit=1.88
  private height=.219
  private distance=115
  private close=false
  private firedAt=-10
  private connectedAt=-10
  private damagedAt=-10
  private pitch=-.12
  private targetPitch=this.pitch
  private heading=0
  private targetHeading=0
  private targetOrbit=this.orbit
  private targetHeight=this.height
  private anchor=new Vector3()
  private anchorVelocity=new Vector3()
  private lastBase=new Vector3()
  private following=false
  private shift=0
  private previous=''
  private viewing=-1
  private freeStation=-1
  private panTime=0
  private zoom=1
  private orbitX=0
  private orbitY=0
  private previewTime=0
  private reveal=0
  private readonly motion=matchMedia('(prefers-reduced-motion: reduce)')
  yaw=0

  constructor(private readonly g:GameView,private readonly camera:PerspectiveCamera){}
  get portraits(){return portraits.length}
  enter(){
    const game=this.g
    this.yaw=this.heading=this.targetHeading=game.raid?.remaining&&!game.aboard?Math.PI:0
    this.pitch=this.targetPitch=game.inHold?-.17:game.raid&&!game.aboard?-.31:-.12
    this.following=false
    this.firedAt=this.connectedAt=-10
    if(game.mode==='sail'&&this.previous==='walk'){this.orbit=this.targetOrbit=.45;this.height=this.targetHeight=1.14;this.distance=172}
    this.freeStation=this.viewing=-1
    this.panTime=game.inHold||game.mode==='walk'||this.previous==='hold'?0:.54
  }
  reset(){
    this.targetHeading=0;this.targetOrbit=1.88;this.targetHeight=.219;this.distance=115;this.targetPitch=-.12
  }
  frame(){this.zoom=1;this.orbitX=this.orbitY=0}
  scale(factor:number){
    if(this.g.ui.study)this.zoom=clamp(this.zoom*factor,.26,2.4)
    else this.distance=clamp(this.distance*factor,56,215)
  }
  orbitPortrait(dx:number,dy:number){
    this.orbitX-=dx*.005;this.orbitY=clamp(this.orbitY+dy*.004,-.2,1.23)
  }
  look(dx:number,dy:number,locked:boolean,dragged:boolean){
    const g=this.g
    if(g.mode==='sail'){
      this.targetOrbit-=dx*(locked?.0026:.006)
      this.targetHeight=clamp(this.targetHeight+dy*(locked?.0022:.004),.01,1.46)
    }else{
      if(g.inHold&&(locked||dragged))this.freeStation=g.station
      this.targetHeading+=dx*(locked?.0026:.005)
      this.targetPitch=clamp(this.targetPitch-dy*(locked?.0022:.004),-1.03,.92)
    }
  }
  combat=(cue:CombatCue)=>{
    const g=this.g
    if(cue.kind==='detonate'){
      const source=cue.point.clone().applyMatrix4(g.run.home.matrix.clone().invert())
      this.yaw=this.heading=this.targetHeading=Math.atan2(source.x,-source.z)
    }
    if(this.motion.matches||g.ui.study)return
    if(cue.kind==='impact'&&cue.target===homeId)this.damagedAt=g.run.clock
    else if(g.mode==='gun'&&cue.owner===homeId){
      if(cue.kind==='fire')this.firedAt=g.run.clock
      if(cue.kind==='impact')this.connectedAt=g.run.clock
    }
  }
  get near(){
    if(this.g.ui.study)return false
    if(this.g.mode!=='sail')return true
    if(this.distance<90)this.close=true
    else if(this.distance>105)this.close=false
    return this.close
  }
  view(dt:number,w:number,h:number,preview=false){
    const g=this.g,cam=this.camera,aspect=w/h,p=g.physics.worldFoot,t=g.run.clock
    const blend=this.motion.matches?1:1-Math.exp(-32*dt)
    this.heading+=(this.targetHeading-this.heading)*blend
    this.pitch+=(this.targetPitch-this.pitch)*blend
    this.orbit+=(this.targetOrbit-this.orbit)*blend
    this.height+=(this.targetHeight-this.height)*blend
    const eye=new Vector3(),look=new Vector3(),f=forward(this.heading),up=new Vector3(0,1,0)
    let fov=48,near=.25,shiftX=0,shiftY=0
    if(g.ui.study){
      const lens=portraits[g.ui.shot],az=lens.angle+this.orbitX,el=lens.elevation+this.orbitY
      const distance=lens.r*this.zoom*Math.max(1,(g.ui.shot===0?1.12:.78)/aspect)
      const frame=g.world.matrix
      look.fromArray(lens.center)
      eye.set(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el)).multiplyScalar(distance).add(look).applyMatrix4(frame)
      look.applyMatrix4(frame)
      fov=lens.fov;near=.08
    }else if(g.physics.flying&&g.rope){
      const d=at(g.rope.to).sub(at(g.rope.from)).normalize()
      if(g.raid?.remaining)d.negate()
      eye.copy(p).addScaledVector(d,-6).addScaledVector(d.clone().cross(up),2.5);eye.y+=3.8
      look.copy(p).addScaledVector(d,4.5);look.y+=.3;fov=66
    }else if(g.inHold){
      this.yaw=this.heading
      if(g.station<0)this.freeStation=-1
      const focus=g.task>=0||g.station!==this.freeStation?g.station:-1
      if(this.viewing!==focus){this.viewing=focus;this.panTime=.43}
      near=.07;fov=aspect<1?83:70
      if(focus>=0){
        const s=stations[focus]
        eye.set(s.x-Math.sign(s.x)*1.18,s.y+1.98,s.z+(s.y?3.41:3.15))
        look.set(s.x,s.y+1.17,s.z+(focus===0?.73:.24))
        fov=aspect<1?78:55
      }else{
        eye.copy(p);eye.y+=1.66
        look.copy(eye).add(f);look.y+=Math.tan(this.pitch)
      }
    }else if(g.mode==='build'){
      const vertical=aspect<1.05
      const ratio=vertical?Math.max(1,.68/aspect):1
      eye.copy(at(g.run.home,0,(vertical?88:66)*ratio,vertical?8:13));look.copy(at(g.run.home));fov=46
      shiftX=vertical?0:Math.min(175,w*.16);shiftY=vertical?-h*.11:0
    }else if(g.mode==='gun'&&g.target){
      const slot=slots[g.run.home.cannon],start=at(g.run.home,slot.x,3.4,slot.z)
      const kick=this.motion.matches?0:impulse(t-this.firedAt,22)
      const hit=this.motion.matches?0:impulse(t-this.connectedAt,54)
      look.copy(g.aimPoint(g.target))
      eye.copy(start).addScaledVector(look.clone().sub(start).normalize(),2-.38*kick+.09*hit);eye.y+=2.2
      look.y+=eye.distanceTo(look)*(.011*kick-.0035*hit)
      fov=(aspect<1?42:28)+1.25*kick-.55*hit;near=.12
    }else if(g.mode==='sail'){
      if(preview){this.reveal=1;if(!this.motion.matches)this.previewTime+=dt}
      else this.reveal=this.motion.matches?0:Math.max(0,this.reveal-dt*.74)
      const mix=this.reveal*this.reveal*(3-2*this.reveal),phase=this.previewTime*.065
      const wide=aspect>=1.15
      const angle=this.orbit-g.run.home.heading+(aspect<1?.37:0)+mix*(.51+.46*Math.sin(phase))
      const distance=this.distance*(aspect<1?Math.min(2.15,.76/aspect):1)*(1+mix*(wide?Math.max(-.12,1.68/aspect-1):.04))
      const elevation=this.height+mix*(.065*Math.cos(phase)-.06)
      shiftX=wide?w*.16*mix:0;shiftY=wide?0:-h*.03*mix
      const step=g.run.home.speed*.009*Math.sin(t*2.51)
      const sway=this.motion.matches?0:step
      look.copy(g.run.home.pos).addScaledVector(forward(g.run.home.heading),aspect<1?-4:-2);look.y+=-6+sway
      eye.copy(look).add(new Vector3(Math.sin(angle)*Math.cos(elevation),Math.sin(elevation),Math.cos(angle)*Math.cos(elevation)).multiplyScalar(distance))
      eye.y+=sway*1.8;fov=aspect<1?63:42
    }else{
      const base=g.physics.foot.clone();base.y+=1.44
      this.follow(base,dt)
      const dir=f.clone();dir.y=Math.tan(this.pitch);dir.normalize()
      eye.copy(this.anchor).addScaledVector(dir,-4.6);eye.y+=1.1
      if(!g.aboard&&!g.raid)eye.addScaledVector(side(this.heading),1.34)
      look.copy(this.anchor).addScaledVector(dir,3.2)
      if(g.transition){eye.lerp(new Vector3(.3,3.2,2.6),g.transition);look.lerp(new Vector3(),g.transition)}
      g.physics.followCamera(base,eye)
      this.yaw=Math.atan2(look.x-eye.x,eye.z-look.z)
      eye.applyMatrix4(g.world.matrix);look.applyMatrix4(g.world.matrix);fov=aspect<1?75:64;near=.12
    }
    if(g.mode!=='sail')this.reveal=0
    if(this.motion.matches)this.panTime=0
    else if((g.aboard||g.inHold)&&!g.physics.flying&&!g.ui.study&&g.mode!=='build'){
      const age=t-this.damagedAt
      look.y-=eye.distanceTo(look)*.009*impulse(age,17)*Math.sin(age*38)
    }
    const a=this.panTime>0?1-Math.exp(-dt*10):1
    this.panTime=Math.max(0,this.panTime-dt)
    cam.position.lerp(eye,a)
    const before=cam.quaternion.clone();cam.lookAt(look);cam.quaternion.slerp(before,1-a)
    cam.fov=damp(cam.fov,fov,this.panTime>0?11:10000,Math.max(dt,.01));cam.near=near
    if(shiftX||shiftY){cam.setViewOffset(w,h,-shiftX,-shiftY,w,h);this.shift=1}
    else if(this.shift){cam.clearViewOffset();this.shift=0}
    cam.aspect=aspect;cam.updateProjectionMatrix();cam.updateMatrixWorld()
    this.previous=g.mode
  }
  private follow(base:Vector3,dt:number){
    if(!this.following||this.motion.matches||this.lastBase.distanceToSquared(base)>4){
      this.anchor.copy(base);this.anchorVelocity.setScalar(0);this.following=true
    }else if(dt>0){
      // Exact critically damped spring for a linearly moving local target.
      const rate=24,decay=Math.exp(-rate*dt)
      const speed=base.clone().sub(this.lastBase).divideScalar(dt)
      const error=this.anchor.sub(this.lastBase).addScaledVector(speed,2/rate)
      const slope=this.anchorVelocity.sub(speed).addScaledVector(error,rate)
      error.addScaledVector(slope,dt)
      slope.addScaledVector(error,-rate).multiplyScalar(decay).add(speed)
      error.multiplyScalar(decay).add(base).addScaledVector(speed,-2/rate)
    }
    this.lastBase.copy(base)
  }
}
