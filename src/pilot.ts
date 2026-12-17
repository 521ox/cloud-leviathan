import { Vector3, MathUtils } from 'three'
import type { Pilot } from './hud'
import type { GameView } from './sim/view'
import type { Command, Voyage } from './sim/voyage'
import type { CameraRig } from './camera'
import type { Plotter } from './plotter'
import type { autosave } from './autosave'

type Actions=Pick<Voyage,'command'|'adjustAim'|'module'|'select'|'portrait'|'throttle'|'update'|'mark'>
const {clamp}=MathUtils
const forward=(yaw:number)=>new Vector3(Math.sin(yaw),0,-Math.cos(yaw))
const side=(yaw:number)=>new Vector3(Math.cos(yaw),0,Math.sin(yaw))
const buttons:Record<string,Command>={Tab:'deck',KeyB:'build',KeyF:'gun',KeyQ:'zip',Escape:'pause',KeyR:'reset',KeyT:'aim'}

export class Controls implements Pilot {
  campaign?:ReturnType<typeof autosave>
  mark:Pilot['mark']=point=>this.actions.mark(point)
  quality=()=>{
    if(this.campaign&&!this.campaign.flush()){alert('无法保存航程，请检查本地存储后再切换画质。');return}
    location.hash=location.hash==='#eco'?'':'eco';location.reload()
  }
  private readonly events=new AbortController()
  private pressed=new Set<string>()
  private x=0
  private z=0
  private held=false
  private jumping=false
  private pointers=new Map<number,Vector3>()
  private dragged=false
  private canvas:HTMLCanvasElement
  private unlockedAt=-Infinity
  private readonly g:GameView
  private readonly actions:Actions
  constructor(game:GameView,actions:Actions,private readonly rig:CameraRig,canvas:HTMLCanvasElement,private readonly plot:Plotter){
    this.g=game;this.actions=actions;this.canvas=canvas
  }
  connect(){
    const {g:game,actions,rig,canvas,plot}=this
    const signal=this.events.signal
    window.addEventListener('keydown',e=>{
      if(e.altKey||e.ctrlKey||e.metaKey)return
      if(e.code==='Escape'&&(this.locked||performance.now()-this.unlockedAt<180)){
        this.unlock();return
      }
      if(game.ui.study){
        if(e.key==='Escape'){this.inspect(-1);return}
        if(e.repeat)return
        if(Number(e.key)>=1&&Number(e.key)<=rig.portraits)this.inspect(Number(e.key)-1)
        if(e.code==='KeyH')this.inspect(-2)
        if(e.code==='KeyR')this.inspect(game.ui.shot)
        return
      }
      if(e.code==='KeyN'&&!e.repeat){this.command('chart');return}
      if(game.chartOpen)return
      if(e.code==='Tab'&&!game.paused)e.preventDefault()
      if(e.repeat||game.stopped&&e.code!=='Escape')return
      if(game.stopped&&e.code==='Tab')return
      this.pressed.add(e.code)
      if(e.code==='Escape'&&(game.mode==='build'||game.mode==='gun')&&!game.paused)this.command(game.mode)
      else if(buttons[e.code])this.command(buttons[e.code])
      else if(e.code==='KeyC')this.command('dive')
      else if(e.code==='KeyV')this.command('ram')
      else if(e.code==='KeyG')this.command('overdrive')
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
        rig.look(e.movementX,e.movementY,true,this.dragged)
    },{signal})
    window.addEventListener('blur',release,{signal})
    document.addEventListener('visibilitychange',()=>{if(document.hidden){release();if(!game.stopped&&!game.ui.study)actions.command('pause')}},{signal})
    canvas.addEventListener('contextmenu',e=>e.preventDefault(),{signal})
    canvas.addEventListener('wheel',e=>{
      e.preventDefault()
      if(game.ui.study||!game.stopped&&game.mode==='sail')rig.scale(Math.exp(e.deltaY*.001))
    },{signal,passive:false})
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
          rig.scale(factor)
        }
      }else if(game.ui.study){
        rig.orbitPortrait(dx,dy)
      }else if(game.mode==='gun'){
        actions.adjustAim(dx*.069,-dy*.069)
      }else if(this.canLook)rig.look(dx,dy,false,this.dragged)
      p.x=e.clientX;p.y=e.clientY
    },{signal})
    canvas.addEventListener('pointerup',e=>{
      if(this.pointers.delete(e.pointerId)&&!this.dragged&&!game.stopped){
        if(game.ui.study&&game.ui.cleanFrame)this.inspect(-2)
        else if(game.mode==='build'){
          const slot=plot.pick(e.clientX,e.clientY)
          if(slot!==undefined)actions.select(slot)
        }
        else if(game.mode==='gun')actions.command('act')
        else if(e.pointerType==='mouse'&&e.button===0&&this.canLook&&!game.physics.flying&&canvas.requestPointerLock){
          try{canvas.requestPointerLock()?.catch(()=>{})}catch{/* Drag remains available in restricted embeds. */}
        }
      }
    },{signal})
    canvas.addEventListener('pointercancel',e=>this.pointers.delete(e.pointerId),{signal})
  }
  private get locked(){return document.pointerLockElement===this.canvas}
  private get canLook(){return !this.g.stopped&&!this.g.ui.study&&['sail','walk','hold'].includes(this.g.mode)}
  private unlock(){if(this.locked)document.exitPointerLock()}
  enter(){this.held=false;if(!this.canLook)this.unlock()}
  command=(action:Command)=>{
    if(action==='reset')this.rig.reset()
    this.actions.command(action)
    if(this.g.stopped)this.unlock()
  }
  speed=(step:number)=>this.actions.throttle(this.g.run.throttle+step)
  inspect=(view:number)=>{
    this.actions.portrait(view)
    if(view>=0)this.rig.frame()
  }
  interact=(held:boolean)=>{this.held=held;if(held)this.actions.command('act')}
  stick=(x:number,z:number)=>{this.x=x;this.z=z}
  jump=()=>{this.jumping=true}
  module:Pilot['module']=id=>this.actions.module(id)
  tick(dt:number){
    const g=this.g
    const key=(code:string)=>Number(this.pressed.has(code))
    const x=key('KeyD')-key('KeyA')+this.x,z=key('KeyW')-key('KeyS')-this.z
    const move=new Vector3()
    let turn=0
    if(!g.transition&&!g.physics.flying){
      if(g.mode==='sail'){
        turn=clamp(x,-1,1)
        if(Math.abs(this.z)>.16)this.actions.throttle(Math.round(-this.z*3))
        if(this.jumping)this.actions.throttle(0)
      }else if(g.mode==='walk'||g.inHold){
        const speed=key('ShiftLeft')||key('ShiftRight')||this.x||this.z?5.7:2.8
        move.addScaledVector(forward(this.rig.yaw),z).addScaledVector(side(this.rig.yaw),x).clampLength(0,1).multiplyScalar(speed)
      }
    }
    this.actions.update(dt,move,turn,this.jumping&&(g.mode==='walk'||g.inHold),this.held)
    if(g.stopped)this.unlock()
    this.jumping=false
  }
  dispose(){this.campaign?.dispose();this.events.abort();this.unlock()}
}
