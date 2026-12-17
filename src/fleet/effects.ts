import * as T from 'three/webgpu'
import type { Tier, GameView } from '../sim/view.ts'
import type { CombatCue } from '../feedback.ts'
import { Mist } from './mist.ts'
import { cableHeight } from '../space.ts'
import { blastRadius, sentry, warning } from '../data/raid.ts'

const { sin, cos, PI }=Math
const axis=new T.Vector3(0,0,1)
const up=new T.Vector3(0,1,0)
const lifetime={fire:1.25,impact:3.6,flak:.15,intercept:.72,detonate:4.5}
type Blast={kind:keyof typeof lifetime; point:T.Vector3; direction:T.Vector3; at:number}

export class Effects {
  private readonly root=new T.Group()
  private kit?:T.Group
  private readonly hook={head:new T.Group(),ore:new T.Group()}
  private readonly light=new Mist(1200,true)
  private readonly ash=new Mist(160,false)
  private readonly sparks:number
  private wasRiding=false
  private landedAt=-1
  private readonly cable=new T.InstancedMesh(new T.TubeGeometry(
    new T.LineCurve3(new T.Vector3(0,0,-1),axis),1,1,8),new T.MeshBasicMaterial(),64)
  private readonly streaks=new T.InstancedMesh(new T.ConeGeometry(1,2,6).rotateX(-PI/2),new T.MeshBasicMaterial(),1024)
  private readonly rings=new T.InstancedMesh(new T.TorusGeometry(1,.018,4,48),
    new T.MeshBasicMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,fog:false}),32)
  private readonly debris=new T.InstancedMesh(new T.DodecahedronGeometry(),
    new T.MeshStandardMaterial({metalness:.67,roughness:.38,flatShading:true}),80)
  private readonly batches=[this.cable,this.streaks,this.debris,this.rings]
  private readonly temp=new T.Object3D()
  private readonly dir=new T.Vector3()
  private readonly color=new T.Color()
  private readonly curve=new T.CatmullRomCurve3([new T.Vector3(),new T.Vector3(),new T.Vector3()])
  private readonly a=new T.Vector3()
  private readonly b=new T.Vector3()
  private voyage?:GameView
  private readonly blasts:Blast[]=[]

  constructor(scene:T.Scene,tier:Tier) {
    this.sparks=tier==='high'?38:tier==='medium'?24:14
    for(const mesh of this.batches){
      mesh.frustumCulled=false;mesh.count=0
      mesh.setColorAt(0,this.color)
    }
    this.light.mesh.renderOrder=2
    this.rings.renderOrder=1
    this.hook.head.visible=false
    this.hook.ore.position.z=.9
    this.root.add(this.hook.head,...this.batches,this.ash.mesh,this.light.mesh)
    scene.add(this.root)
  }

  private stroke(mesh:T.InstancedMesh,a:T.Vector3,b:T.Vector3Like,radius:number,r:number,g:number,blue:number) {
    const o=this.temp
    if(mesh.count===mesh.instanceMatrix.count)return
    this.dir.subVectors(b,a)
    o.position.lerpVectors(a,b,.5); o.scale.set(radius,radius,this.dir.length()*.55)
    o.quaternion.setFromUnitVectors(axis,this.dir.normalize()); o.updateMatrix()
    mesh.setMatrixAt(mesh.count,o.matrix); mesh.setColorAt(mesh.count++,this.color.setRGB(r,g,blue))
  }

  private tether(v:GameView) {
    const rope=v.rope, {head,ore}=this.hook
    head.visible=!!rope
    if(!rope)return
    const curve=this.curve, [a,rider,b]=curve.points
    a.copy(rope.start).applyMatrix4(rope.from.matrix); b.copy(rope.end).applyMatrix4(rope.to.matrix)
    const t=rope.time
    if(rope.mine) {
      // Launch, catch, then winch the haul back along the same span.
      const span=T.MathUtils.smoothstep(t,0,.76)*(1-T.MathUtils.smoothstep(t,1,2.2))
      b.lerpVectors(a,b,span)
      b.y+=4*sin(PI*span)
      rider.lerpVectors(a,b,.5); rider.y-=Math.min(2.5,a.distanceTo(b)*.027)
    } else {
      a.y+=cableHeight; b.y+=cableHeight
      rider.copy(v.physics.worldFoot); rider.y+=cableHeight
    }
    ore.visible=!!rope.mine&&t>=.76; ore.rotation.y=t*4
    const p=this.a, last=this.b.copy(a)
    for(let i=1;i<=64;i++) {
      curve.getPoint(i/64,p)
      const pulse=(i/64+t*(ore.visible?1.2:-1.2)+10)%1
      const glint=.1+.61*pulse**14
      this.stroke(this.cable,last,p,.038,glint,glint*.7,glint*.41)
      if(i%8===0&&i!==32)this.light.add(p.x,p.y,p.z,.5,.23,1.8,1.64,.16+.46*pulse**6)
      last.copy(p)
    }
    head.position.copy(b); head.quaternion.setFromUnitVectors(axis,last.sub(curve.getPoint(.999,p)).normalize()); head.rotateZ(t*5)
    this.light.add(b.x,b.y,b.z,7,ore.visible?5:.35,2.3,ore.visible?.2:2.6,1)
  }

  combat({kind,point,owner}:CombatCue):void {
    if(kind==='incoming'||kind==='loaded'||kind==='lock'||kind==='alarm')return
    if(kind==='ram'||kind==='dive'||kind==='overdrive')return
    const direction=up.clone(), physics=this.voyage?.physics
    if(physics&&(kind==='fire'||kind==='flak')){
      let nearest=Infinity
      for(const shot of kind==='fire'?physics.shots:physics.tracers){
        if(shot.owner!==owner)continue
        const d=shot.position.distanceToSquared(point)
        if(d<nearest){nearest=d;direction.copy(shot.velocity).normalize()}
      }
    }
    if(this.blasts.length===24)this.blasts.shift()
    this.blasts.push({kind,point:point.clone(),direction,at:this.voyage?.run.clock??0})
  }

  private wave(p:T.Vector3,normal:T.Vector3,radius:number,energy:number,cold:boolean){
    const mesh=this.rings,o=this.temp
    if(mesh.count===mesh.instanceMatrix.count)return
    o.position.copy(p);o.quaternion.setFromUnitVectors(axis,normal);o.scale.setScalar(radius);o.updateMatrix()
    mesh.setMatrixAt(mesh.count,o.matrix)
    mesh.setColorAt(mesh.count++,this.color.setRGB(cold?.35:1,.82,cold?1.6:.48).multiplyScalar(energy))
  }

  private blast({kind,point:p,direction,at}:Blast,t:number){
    const a=this.a,b=this.b,impact=kind==='impact'||kind==='detonate',cold=kind==='intercept',launch=kind==='fire'
    const size=kind==='detonate'?3.4:impact?1:launch?.62:cold?.52:.23
    const flash=Math.max(0,1-t/(impact?.38:launch?.24:.15))
    if(flash>0){
      this.light.add(p.x,p.y,p.z,size*(14+24*flash),cold?2:9,cold?6:2.4,cold?10:.25,flash**3)
      this.light.add(p.x,p.y,p.z,size*9,10,9,6,flash)
      if(launch||kind==='flak'){
        for(let i=1;i<=4;i++){
          b.copy(p).addScaledVector(direction,size*i*(1.4+5*t))
          this.light.add(b.x,b.y,b.z,size*(10-i),8,4-i*.75,.28,flash**2)
        }
      }
    }
    if(kind==='flak')return
    const wave=t/(impact?.54:.32)
    if(wave<1){
      const radius=size*(1+16*wave*(2-wave))
      this.wave(p,direction,radius,(1-wave)**2,cold)
      if(cold)this.wave(p,axis,radius*.83,(1-wave)**2,true)
    }
    const count=launch?this.sparks>>1:this.sparks
    if(t<1.1)for(let i=0;i<count;i++){
      const phase=2.4*i+at,fade=1-t/((cold?.46:launch?.54:.84)+.25*sin(phase*7))
      if(fade<=0)continue
      const y=2*(i+.5)/count-1,r=Math.sqrt(1-y*y),speed=size*(23+13*cos(phase*4))
      b.set(r*cos(phase),y,r*sin(phase))
      if(launch)b.addScaledVector(direction,1.55)
      const distance=speed*(1-Math.exp(-2*t))*.67
      a.copy(b).multiplyScalar(distance*(1-.32*fade)).add(p);a.y+=t*(4-9*t)
      b.multiplyScalar(distance).add(p);b.y+=t*(4-10*t)
      this.stroke(this.streaks,a,b,.085*fade,cold?1:7*fade,cold?5*fade:2.7*fade**2,cold?8*fade:.14)
      this.light.add(b.x,b.y,b.z,1.4,cold?.4:5,cold?3:1,cold?6:.12,fade**2)
    }
    if(cold)return
    // Stagger the lobes so a hot lower column feeds the rising soot cap.
    const lobes=launch?5:Math.ceil(this.sparks*.46)
    for(let i=0;i<lobes;i++){
      const phase=i*2.4+at,delay=(i%4)*(launch?.045:.24),age=t-delay
      if(age<0)continue
      const life=age/(lifetime[kind]-delay),roll=phase+age*(i%2?1:-1)
      const spread=size*(1+3.5*(1-Math.exp(-age*3)))*(1-.18*(i%4))
      b.copy(p).addScaledVector(direction,launch?i*.74:0)
      b.x+=spread*cos(phase)+size*sin(roll)+age*1.6
      b.z+=spread*sin(phase)+size*cos(roll)
      b.y+=size*(age*(3.2+sin(phase))+1.2*sin(roll))
      const heat=Math.max(0,1-age/(launch?.28:.88)),radius=size*(3+8*Math.sqrt(life))
      this.ash.add(b.x,b.y,b.z,radius,.035+.38*heat**3,.029+.07*heat,.032,.94*(1-life**2))
      if(heat>0)this.light.add(b.x,b.y,b.z,radius*1.15,5,1.35*heat,.07,heat**2)
    }
  }

  update(voyage:GameView,kit?:T.Group):void {
    const firstFrame=!this.voyage
    this.voyage=voyage
    if(kit!==this.kit){
      this.kit=kit
      const {head,ore}=this.hook
      ore.clear();head.clear()
      if(kit){
        ore.add(kit.getObjectByName('ore')!.clone())
        head.add(kit.getObjectByName('grapple')!.clone(),ore)
      }
    }
    if(voyage.inHold)return
    const metal=this.debris, o=this.temp, a=this.a, b=this.b
    this.light.begin(); this.ash.begin(); for(const mesh of this.batches)mesh.count=0
    this.tether(voyage)
    const raid=voyage.raid
    if(raid?.lock){
      const frame=raid.foe.matrix,charge=1-raid.reload/warning
      a.copy(sentry).applyMatrix4(frame)
      b.copy(raid.lock);b.y=.12;b.applyMatrix4(frame)
      this.stroke(this.cable,a,b,.033+.04*charge,6,.035,.01)
      this.light.add(a.x,a.y,a.z,1+charge*2,8,.12,.02,1)
      this.light.add(b.x,b.y,b.z,blastRadius*2,5,.05,.01,.32+charge*.5)
      this.dir.copy(up).transformDirection(frame)
      for(const radius of [blastRadius,blastRadius*(1-charge)]){
        this.wave(b,this.dir,radius,1,false)
        this.rings.setColorAt(this.rings.count-1,this.color.setRGB(6,.08,.01))
      }
    }
    if(this.wasRiding&&!voyage.physics.flying)this.landedAt=voyage.run.clock
    this.wasRiding=voyage.physics.flying
    const since=voyage.run.clock-this.landedAt
    if(since<.55){
      const p=voyage.physics.worldFoot, r=.25+2.9*since
      for(let i=0;i<13;i++)this.ash.add(p.x+r*sin(2.4*i),p.y+.1+since*.22,p.z+r*cos(2.4*i),
        .64+since,.85,.64,.39,.6*(1-since/.55)**2)
    }
    for(const {position:p,velocity} of voyage.physics.tracers){
      a.copy(p).addScaledVector(velocity,-.032)
      this.stroke(this.streaks,a,p,.105,4,6,2)
      this.light.add(p.x,p.y,p.z,2.5,3,5,1,1)
    }
    for(const {position:p,velocity} of voyage.physics.shots) {
      a.copy(p).addScaledVector(velocity,-.075)
      this.stroke(this.streaks,a,p,.23,6,2.9,.45)
      this.light.add(p.x,p.y,p.z,5,6,2,.4,1)
      for(let i=0;i<10;i++) {
        const t=(i+1)*.015, fade=1-i/10
        b.copy(p).addScaledVector(velocity,-t); b.y-=10*t*t
        this.light.add(b.x,b.y,b.z,2.6*fade,3,1,.12,.68*fade)
        if(i>3)this.ash.add(b.x,b.y,b.z,1.8-fade,.65,.56,.48,.36*fade)
      }
    }
    for(const {position,angle,life} of voyage.physics.debris) {
      o.position.copy(position); o.rotation.set(angle,.58*angle,metal.count*2+angle*.34)
      o.scale.set(.21,.112,.4).multiplyScalar(Math.min(1,life*5)); o.updateMatrix()
      metal.setMatrixAt(metal.count,o.matrix)
      metal.setColorAt(metal.count,this.color.setHex(metal.count%3?0x455162:0xc77c3c)); metal.count++
    }
    for(let i=this.blasts.length-1;i>=0;i--){
      const blast=this.blasts[i],age=voyage.run.clock-blast.at
      if(age>=lifetime[blast.kind])this.blasts.splice(i,1)
      else this.blast(blast,age)
    }
    this.light.end(); this.ash.end()
    for(const mesh of this.batches) {
      // Submit zero instances at startup so the first shell and impact don't
      // have to compile their own material variants in the middle of combat.
      mesh.visible=firstFrame||mesh.count>0
      if(mesh.count){mesh.instanceMatrix.needsUpdate=true; mesh.instanceColor!.needsUpdate=true}
    }
    if(firstFrame)this.light.mesh.visible=this.ash.mesh.visible=true
  }

  dispose():void {
    this.root.removeFromParent(); this.light.dispose(); this.ash.dispose()
    this.root.remove(this.light.mesh,this.ash.mesh,this.hook.head)
    const owned=new Set<T.BufferGeometry|T.Material>()
    this.root.traverse(o=>{
      if(o instanceof T.Mesh){owned.add(o.geometry); owned.add(o.material)}
    })
    for(const resource of owned)resource.dispose()
    for(const mesh of this.batches)mesh.dispose()
    this.root.clear()
  }
}
