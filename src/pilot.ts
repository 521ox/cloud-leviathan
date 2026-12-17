import { PerspectiveCamera, Vector3, MathUtils } from 'three/webgpu'
import type { Pilot } from './hud'
import { homeId, slots } from './space'
import type { CombatCue } from './feedback'
import { at, stations, type Command, type Voyage } from './voyage'
import type { Plotter } from './plotter'

const {clamp, damp}=MathUtils
// Unit peak critically damped impulse. Each new launch restarts the envelope.
const impulse=(age:number,rate:number)=>age*rate*Math.exp(1-age*rate)
const forward=(yaw:number)=>new Vector3(Math.sin(yaw),0,-Math.cos(yaw))
const side=(yaw:number)=>new Vector3(Math.cos(yaw),0,Math.sin(yaw))
const buttons:Record<string,Command>={Tab:'deck',KeyB:'build',KeyF:'gun',KeyQ:'zip',Escape:'pause',KeyR:'reset',KeyT:'aim'}
const portraits=[
  {center:[-1.18,3.9,0],angle:.14,elevation:.086,r:16.85,fov:39},
  {center:[2.22,6.38,-.2],angle:.47,elevation:.095,r:7.15,fov:41},
  {center:[-2.46,1.94,0],angle:-.16,elevation:.12,r:6.3,fov:44},
  {center:[2.17,2.76,-.2],angle:.23,elevation:.045,r:5.65,fov:41},
]

export class Controls implements Pilot {
  private readonly events=new AbortController()
  private g:Voyage
  private camera:PerspectiveCamera
  private pressed=new Set<string>()
  private x=0
  private z=0
  private held=false
  private jumping=false
  private pointers=new Map<number,Vector3>()
  private dragged=false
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
  private canvas:HTMLCanvasElement
  private unlockedAt=-Infinity
  private shift=0
  private previous=''
  private viewing=-1
  private freeStation=-1
  private panTime=0
  private zoom=1
  private orbitX=0
  private orbitY=0
  private readonly motion=matchMedia('(prefers-reduced-motion: reduce)')
  yaw=0

  constructor(game:Voyage,camera:PerspectiveCamera,canvas:HTMLCanvasElement,plot:Plotter){
    this.g=game;this.camera=camera;this.canvas=canvas
    const signal=this.events.signal
    game.onEnter=()=>{
      this.yaw=this.heading=this.targetHeading=0;this.pitch=this.targetPitch=game.inHold?-.17:-.12;this.held=false
      this.following=false
      this.firedAt=this.connectedAt=-10
      if(!this.canLook)this.unlock()
      if(game.mode==='sail'&&this.previous==='walk'){this.orbit=this.targetOrbit=.45;this.height=this.targetHeight=1.14;this.distance=172}
      this.freeStation=this.viewing=-1
      this.panTime=game.inHold||game.mode==='walk'||this.previous==='hold'?0:.54
    }
    window.addEventListener('keydown',e=>{
      if(e.altKey||e.ctrlKey||e.metaKey)return
      if(e.code==='Escape'&&(this.locked||performance.now()-this.unlockedAt<180)){
        this.unlock();return
      }
      if(game.study){
        if(e.key==='Escape'){this.inspect(-1);return}
        if(e.repeat)return
        if(Number(e.key)>=1&&Number(e.key)<=portraits.length)this.inspect(Number(e.key)-1)
        if(e.code==='KeyH')this.inspect(-2)
        if(e.code==='KeyR')this.inspect(game.shot)
        return
      }
      if(e.code==='Tab'&&!game.paused)e.preventDefault()
      if(e.repeat||game.stopped&&e.code!=='Escape')return
      if(game.stopped&&e.code==='Tab')return
      this.pressed.add(e.code)
      if(e.code==='Escape'&&(game.mode==='build'||game.mode==='gun')&&!game.paused)this.command(game.mode)
      else if(buttons[e.code])this.command(buttons[e.code])
      else if(e.code==='KeyE')this.interact(true)
      else if(e.code==='Space'){e.preventDefault();this.jump()}
      else if(game.mode==='sail'&&(e.code==='KeyW'||e.code==='KeyS'))this.speed(e.code==='KeyW'?1:-1)
    },{signal})
    window.addEventListener('keyup',e=>{this.pressed.delete(e.code);if(e.code==='KeyE')this.interact(false)},{signal})
    const release=()=>{this.pressed.clear();this.held=this.jumping=false;this.pointers.clear();this.stick(0,0);this.unlock()}
    document.addEventListener('pointerlockchange',()=>{
      this.pointers.clear()
      if(!this.locked){this.unlockedAt=performance.now();release()}
      else if(!this.canLook)this.unlock()
    },{signal})
    document.addEventListener('mousemove',e=>{
      if(this.locked&&this.canLook&&!game.physics.flying&&(e.movementX||e.movementY))
        this.look(e.movementX,e.movementY,true)
    },{signal})
    window.addEventListener('blur',release,{signal})
    document.addEventListener('visibilitychange',()=>{if(document.hidden){release();if(!game.stopped&&!game.study)game.command('pause')}},{signal})
    canvas.addEventListener('contextmenu',e=>e.preventDefault(),{signal})
    canvas.addEventListener('wheel',e=>{e.preventDefault();if(game.study)this.zoom=clamp(this.zoom*Math.exp(e.deltaY*.001),.26,2.4)
      else if(!game.stopped&&game.mode==='sail')this.distance=clamp(this.distance*Math.exp(e.deltaY*.001),56,215)},{signal,passive:false})
    canvas.addEventListener('pointerdown',e=>{
      if(game.stopped||this.locked)return
      canvas.setPointerCapture(e.pointerId);this.pointers.set(e.pointerId,new Vector3(e.clientX,e.clientY,0));this.dragged=this.pointers.size>1
    },{signal})
    canvas.addEventListener('pointermove',e=>{
      const p=this.pointers.get(e.pointerId)
      if(!p||game.stopped||game.physics.flying)return
      const dx=e.clientX-p.x,dy=e.clientY-p.y
      p.z+=Math.abs(dx)+Math.abs(dy)
      if(p.z>6)this.dragged=true
      const other=[...this.pointers.values()].find(a=>a!==p)
      if(other){
        const now=Math.hypot(other.x-e.clientX,other.y-e.clientY)
        if(now>1){
          const factor=Math.hypot(other.x-p.x,other.y-p.y)/now
          if(game.study)this.zoom=clamp(this.zoom*factor,.26,2.4)
          else this.distance=clamp(this.distance*factor,56,215)
        }
      }else if(game.study){
        this.orbitX-=dx*.005;this.orbitY=clamp(this.orbitY+dy*.004,-.2,1.23)
      }else if(game.mode==='gun'){
        game.offset.x=clamp(game.offset.x+dx*.069,-24,24);game.offset.y=clamp(game.offset.y-dy*.069,-22,22)
      }else if(this.canLook)this.look(dx,dy,false)
      p.x=e.clientX;p.y=e.clientY
    },{signal})
    canvas.addEventListener('pointerup',e=>{
      if(this.pointers.delete(e.pointerId)&&!this.dragged&&!game.stopped){
        if(game.study&&game.cleanFrame)this.inspect(-2)
        else if(game.mode==='build')plot.pick(e.clientX,e.clientY)
        else if(game.mode==='gun')game.command('act')
        else if(e.pointerType==='mouse'&&e.button===0&&this.canLook&&!game.physics.flying&&canvas.requestPointerLock){
          try{canvas.requestPointerLock()?.catch(()=>{})}catch{/* Drag remains available in restricted embeds. */}
        }
      }
    },{signal})
    canvas.addEventListener('pointercancel',e=>this.pointers.delete(e.pointerId),{signal})
  }
  private get locked(){return document.pointerLockElement===this.canvas}
  private get canLook(){return !this.g.stopped&&!this.g.study&&['sail','walk','hold'].includes(this.g.mode)}
  private unlock(){if(this.locked)document.exitPointerLock()}
  private look(dx:number,dy:number,locked:boolean){
    const g=this.g
    if(g.mode==='sail'){
      this.targetOrbit-=dx*(locked?.0026:.006)
      this.targetHeight=clamp(this.targetHeight+dy*(locked?.0022:.004),.01,1.46)
    }else{
      if(g.inHold&&(locked||this.dragged))this.freeStation=g.station
      this.targetHeading+=dx*(locked?.0026:.005)
      this.targetPitch=clamp(this.targetPitch-dy*(locked?.0022:.004),-1.03,.92)
    }
  }
  command=(action:Command)=>{
    if(action==='reset'){
      this.targetHeading=0;this.targetOrbit=1.88;this.targetHeight=.219;this.distance=115;this.targetPitch=-.12;this.g.offset={x:0,y:0}
    }else this.g.command(action)
    if(this.g.stopped)this.unlock()
  }
  speed=(step:number)=>{this.g.throttle=clamp(this.g.throttle+step,0,3)}
  inspect=(view:number)=>{
    if(view===-1){
      this.g.study=false;this.g.cleanFrame=false;this.g.changeMode('walk');return
    }
    if(view===-2){this.g.cleanFrame=!this.g.cleanFrame;return}
    this.g.shot=view;this.zoom=1;this.orbitX=this.orbitY=0
  }
  interact=(held:boolean)=>{this.held=held;if(held)this.g.command('act')}
  stick=(x:number,z:number)=>{this.x=x;this.z=z}
  jump=()=>{this.jumping=true}
  module:Pilot['module']=id=>{this.g.part=id}
  combat=(cue:CombatCue)=>{
    const g=this.g
    if(this.motion.matches||g.study)return
    if(cue.kind==='impact'&&cue.target===homeId)this.damagedAt=g.clock
    else if(g.mode==='gun'&&cue.owner===homeId){
      if(cue.kind==='fire')this.firedAt=g.clock
      if(cue.kind==='impact')this.connectedAt=g.clock
    }
  }
  get near(){
    if(this.g.study)return false
    if(this.g.mode!=='sail')return true
    if(this.distance<90)this.close=true
    else if(this.distance>105)this.close=false
    return this.close
  }
  tick(dt:number){
    const g=this.g
    const key=(code:string)=>Number(this.pressed.has(code))
    const x=key('KeyD')-key('KeyA')+this.x,z=key('KeyW')-key('KeyS')-this.z
    const move=new Vector3()
    let turn=0
    if(!g.transition&&!g.physics.flying){
      if(g.mode==='sail'){
        turn=clamp(x,-1,1)
        if(Math.abs(this.z)>.16)g.throttle=Math.round(clamp(-this.z*3,0,3))
        if(this.jumping)g.throttle=0
      }else if(g.mode==='walk'||g.inHold){
        const speed=key('ShiftLeft')||key('ShiftRight')||this.x||this.z?5.7:2.8
        move.addScaledVector(forward(this.yaw),z).addScaledVector(side(this.yaw),x).clampLength(0,1).multiplyScalar(speed)
      }
    }
    g.update(dt,move,turn,this.jumping&&(g.mode==='walk'||g.inHold),this.held)
    if(g.stopped)this.unlock()
    this.jumping=false
  }
  view(dt:number,w:number,h:number){
    const g=this.g,cam=this.camera,aspect=w/h,p=g.physics.worldFoot,t=g.clock
    const blend=this.motion.matches?1:1-Math.exp(-32*dt)
    this.heading+=(this.targetHeading-this.heading)*blend
    this.pitch+=(this.targetPitch-this.pitch)*blend
    this.orbit+=(this.targetOrbit-this.orbit)*blend
    this.height+=(this.targetHeight-this.height)*blend
    const eye=new Vector3(),look=new Vector3(),f=forward(this.heading),up=new Vector3(0,1,0)
    let fov=48,near=.25,shiftX=0,shiftY=0
    if(g.study){
      const lens=portraits[g.shot],az=lens.angle+this.orbitX,el=lens.elevation+this.orbitY
      const distance=lens.r*this.zoom*Math.max(1,(g.shot===0?1.12:.78)/aspect)
      const frame=g.world.matrix
      look.fromArray(lens.center)
      eye.set(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el)).multiplyScalar(distance).add(look).applyMatrix4(frame)
      look.applyMatrix4(frame)
      fov=lens.fov;near=.08
    }else if(g.physics.flying&&g.rope){
      const d=at(g.rope.to).sub(at(g.rope.from)).normalize()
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
      eye.copy(at(g.home,0,(vertical?88:66)*ratio,vertical?8:13));look.copy(at(g.home));fov=46
      shiftX=vertical?0:Math.min(175,w*.16);shiftY=vertical?-h*.11:0
    }else if(g.mode==='gun'&&g.target){
      const slot=slots[g.home.cannon],start=at(g.home,slot.x,3.4,slot.z)
      const kick=this.motion.matches?0:impulse(t-this.firedAt,22)
      const hit=this.motion.matches?0:impulse(t-this.connectedAt,54)
      look.copy(g.aimPoint(g.target))
      eye.copy(start).addScaledVector(look.clone().sub(start).normalize(),-5-.38*kick+.09*hit);eye.y+=3.7
      look.y+=eye.distanceTo(look)*(.011*kick-.0035*hit)
      fov=(aspect<1?42:28)+1.25*kick-.55*hit;near=.12
    }else if(g.mode==='sail'){
      const angle=this.orbit-g.home.heading+(aspect<1?.37:0)
      const distance=this.distance*(aspect<1?Math.min(2.15,.76/aspect):1)
      const step=g.home.speed*.009*Math.sin(t*2.51)
      const sway=this.motion.matches?0:step
      look.copy(g.home.pos).addScaledVector(forward(g.home.heading),aspect<1?-4:-2);look.y+=-6+sway
      eye.copy(look).add(new Vector3(Math.sin(angle)*Math.cos(this.height),Math.sin(this.height),Math.cos(angle)*Math.cos(this.height)).multiplyScalar(distance))
      eye.y+=sway*1.8;fov=aspect<1?63:42
    }else{
      const base=g.physics.foot.clone();base.y+=1.44
      this.follow(base,dt)
      const dir=f.clone();dir.y=Math.tan(this.pitch);dir.normalize()
      eye.copy(this.anchor).addScaledVector(dir,-4.6);eye.y+=1.1
      if(!g.aboard)eye.addScaledVector(side(this.heading),1.34)
      look.copy(this.anchor).addScaledVector(dir,3.2)
      if(g.transition){eye.lerp(new Vector3(.3,3.2,2.6),g.transition);look.lerp(new Vector3(),g.transition)}
      g.physics.followCamera(base,eye)
      this.yaw=Math.atan2(look.x-eye.x,eye.z-look.z)
      eye.applyMatrix4(g.world.matrix);look.applyMatrix4(g.world.matrix);fov=aspect<1?75:64;near=.12
    }
    if(this.motion.matches)this.panTime=0
    else if((g.aboard||g.inHold)&&!g.physics.flying&&!g.study&&g.mode!=='build'){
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
  dispose(){this.events.abort();this.unlock()}
}
