import R from '@dimforge/rapier3d'
import { Matrix4, Quaternion, Vector3 } from 'three'
import { radii, type Block, type Fragment, type Frame, type Impact, type Projectile } from './space.ts'
import { shapes } from './data/shapes.ts'
import { barrelLength, flightSeconds, type Salvo, type Defense } from './data/weapons.ts'

const h = 1 / 90
const gravity = 20
const zero = new Vector3()
const vec = (p: R.Vector) => new Vector3(p.x, p.y, p.z)
const solid = 0x10001 // shell queries exclude invisible guard rails and rider
const crew = 0x20002 // the bounded, flat deck supports the rider at exactly y=0

class Surface {
  readonly frame: Frame
  readonly world = new R.World(zero)
  readonly controller = this.world.createCharacterController(.015)
  readonly rider = this.world.createCollider(R.ColliderDesc.capsule(.51, .37).setSensor(true).setCollisionGroups(crew))
  readonly slots = new Map<number, number>()
  readonly joints = new Set<number>()
  readonly previous: Matrix4
  readonly inverse: Matrix4
  readonly oldInverse: Matrix4
  private readonly scratch = new Vector3()
  span = 0

  constructor(frame: Frame) {
    this.frame = frame
    this.previous = frame.matrix.clone()
    this.inverse = frame.matrix.clone().invert()
    this.oldInverse = this.inverse.clone()
    this.world.timestep = h
    this.controller.enableSnapToGround(.18)
    this.controller.setMaxSlopeClimbAngle(.75)
    this.controller.setMinSlopeSlideAngle(.8)
    for(const shape of shapes(frame)){
      const desc=shape.kind==='box'?R.ColliderDesc.cuboid(shape.width/2,shape.height/2,shape.depth/2):
        shape.kind==='joint'?R.ColliderDesc.ball(shape.radius):R.ColliderDesc.cylinder(shape.height/2,shape.radius)
      const collider=this.world.createCollider(desc.setTranslation(shape.x,shape.y,shape.z))
      if(shape.kind==='joint')this.joints.add(collider.handle)
      if(shape.kind==='box'){
        if(shape.group)collider.setCollisionGroups(shape.group==='crew'?crew:solid)
        if(shape.rotation)collider.setRotation(shape.rotation)
      }
    }
    this.world.step()
  }

  blocks(structures: readonly (Block|null)[]) {
    for (const handle of this.slots.keys()) this.world.removeCollider(this.world.getCollider(handle), false)
    this.slots.clear()
    structures.forEach((b,i) => {
      if (!b) return
      const shape = R.ColliderDesc.cuboid(b.width/2,b.height/2,b.depth/2)
      const c = this.world.createCollider(shape.setTranslation(b.x,(b.base ?? 0)+b.height/2,b.z))
      this.slots.set(c.handle,i)
    })
    this.world.step()
  }

  // Differencing the same material point includes both translation and angular motion.
  velocity(p: Vector3,out=new Vector3()) {
    if (!this.span) return out.setScalar(0)
    return out.copy(p).applyMatrix4(this.frame.matrix).sub(this.scratch.copy(p).applyMatrix4(this.previous)).divideScalar(this.span)
  }

  local(p: Vector3, fraction: number,out=new Vector3()) {
    return out.copy(p).applyMatrix4(this.oldInverse).lerp(this.scratch.copy(p).applyMatrix4(this.inverse), fraction)
  }
}

type Body = { body:R.RigidBody; life:number }
type Round = Projectile & Body & {damage:number}
type Tracer = Projectile & {target:Projectile; life:number; slot:number; radius:number}
type Flight = { body:R.RigidBody; destination:Surface; landing:Vector3; start:Vector3; previous:Vector3; time:number; duration:number }

export class Physics {
  readonly foot = new Vector3()
  readonly worldFoot = new Vector3()
  // Fixed-step displacement after collisions, in the deck's local frame.
  readonly motion = new Vector3()
  private readonly previousFoot = new Vector3()
  bound = ''
  private flight?: Flight
  private readonly surfaces = new Map<string, Surface>()
  private readonly world = new R.World({x:0,y:-gravity,z:0})
  private readonly rounds: Round[] = []
  private readonly bursts: Tracer[] = []
  private readonly temp = new Vector3()
  private readonly anchor = new Vector3()
  private readonly speed = new Vector3()
  private readonly end = new Vector3()
  private readonly start = new Vector3()
  private readonly direction = new Vector3()
  private readonly ray = new R.Ray(this.start,this.direction)
  private readonly pieces: (Fragment & Body)[] = []
  private readonly velocity = new Vector3()
  private grounded = false
  private pendingJump = false
  private remainder = 0
  private indoorRemainder = 0
  private elapsed = 0

  get flying() { return !!this.flight }
  get airborne() { return !this.grounded && !this.flying }
  get shots(): readonly Projectile[] { return this.rounds }
  get tracers(): readonly Projectile[] { return this.bursts }
  get debris(): readonly Fragment[] { return this.pieces }

  covered(origin:Vector3,foot:Vector3){
    const direction=this.direction.copy(foot).sub(origin)
    direction.y+=.85
    return !!this.surfaces.get(this.bound)!.world.castRay(new R.Ray(origin,direction),1,true,undefined,solid)
  }

  followCamera(shoulder:Vector3,eye:Vector3){
    const segment=eye.clone().sub(shoulder)
    const hit=this.surfaces.get(this.bound)!.world.castRay(new R.Ray(shoulder,segment),1,true,undefined,solid)
    if(hit)eye.lerpVectors(shoulder,eye,Math.max(0,hit.timeOfImpact-.06))
  }

  private constructor() { this.world.timestep = h }
  static create() { return new Physics() }

  add(frame: Frame) {
    this.remove(frame.id)
    this.surfaces.set(frame.id,new Surface(frame))
  }

  remove(id: string) {
    if (this.flight?.destination.frame.id === id) {
      this.world.removeRigidBody(this.flight.body)
      this.flight = undefined
    }
    this.surfaces.get(id)?.world.free()
    this.surfaces.delete(id)
  }

  blocks(id:string, structures:readonly (Block|null)[]) {
    this.surfaces.get(id)!.blocks(structures)
    if (this.bound === id && this.foot.y > .01) this.grounded = false
  }

  destroy(id:string,slot:number){
    const s=this.surfaces.get(id)!
    for(const [handle,index] of s.slots)if(index===slot){
      s.world.removeCollider(s.world.getCollider(handle),false)
      s.slots.delete(handle)
      if(this.bound===id)this.grounded=false
      break
    }
  }

  enter(id:string, foot:Vector3) {
    if (this.flight) this.world.removeRigidBody(this.flight.body)
    this.flight = undefined
    this.bound = id
    this.foot.copy(foot)
    this.previousFoot.copy(foot)
    this.motion.setScalar(0)
    this.worldFoot.copy(foot).applyMatrix4(this.surfaces.get(id)!.frame.matrix)
    this.velocity.set(0,0,0)
    this.grounded = true
    this.pendingJump = false
  }

  private dynamic(p:Vector3, v:Vector3) {
    return this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x,p.y,p.z)
      .setLinvel(v.x,v.y,v.z).setAdditionalMass(1))
  }

  zip(to:string, landing:Vector3) {
    if (this.flight) return
    const source = this.surfaces.get(this.bound)!
    const destination = this.surfaces.get(to)!
    const start = this.foot.clone().applyMatrix4(source.frame.matrix)
    const distance = start.distanceTo(landing.clone().applyMatrix4(destination.frame.matrix))
    const v = this.velocity.clone().applyQuaternion(new Quaternion().setFromRotationMatrix(source.frame.matrix))
    v.add(source.velocity(this.foot))
    this.worldFoot.copy(start)
    this.flight = {body:this.dynamic(start,v),destination,landing:landing.clone(),start,previous:start.clone(),time:0,
      duration:Math.min(3.6,Math.max(2,distance/55))}
  }

  // A motorized trolley runs along the span. Its suspended mass trails it on a
  // damped elastic line; the vertical offset balances weight at rest.
  private pull(f:Flight, fraction:number) {
    f.time += h
    const t = Math.min(1,f.time/f.duration)
    const d = f.destination
    const end = this.speed.copy(f.landing).applyMatrix4(d.previous).lerp(this.temp.copy(f.landing).applyMatrix4(d.frame.matrix),fraction)
    const anchor = this.anchor.copy(f.start).lerp(end,t*t*(3-2*t))
    anchor.y += 12*Math.sin(Math.PI*t)**2 + gravity/400
    const speed = end.sub(f.start).multiplyScalar(6*t*(1-t)/f.duration).addScaledVector(d.velocity(f.landing,this.temp),t*t*(3-2*t))
    speed.y += 12*Math.PI*Math.sin(2*Math.PI*t)/f.duration
    f.previous.copy(f.body.translation())
    const force = anchor.sub(f.previous).multiplyScalar(400)
      .addScaledVector(speed.sub(f.body.linvel()),36)
    f.body.applyImpulse(force.multiplyScalar(h),true)
  }

  private land(f:Flight, fraction:number) {
    const d = f.destination
    const local = d.local(vec(f.body.translation()),fraction)
    const relative = vec(f.body.linvel()).sub(d.velocity(local))
      .applyQuaternion(new Quaternion().setFromRotationMatrix(d.inverse))
    local.y = f.landing.y
    this.enter(d.frame.id,local)
    this.velocity.copy(relative)
    this.velocity.y = 0
  }

  private walk(s:Surface, input:Vector3) {
    const v = this.velocity
    this.previousFoot.copy(this.foot)
    this.motion.setScalar(0)
    if (this.pendingJump && this.grounded) v.y = 7
    this.pendingJump = false
    if (this.grounded && v.y === 0 && !input.x && !input.z && !v.x && !v.z) return
    const rate=this.grounded?(input.x||input.z?11:17):4.8
    const alpha=1-Math.exp(-rate*h)
    v.x += (input.x-v.x)*alpha
    v.z += (input.z-v.z)*alpha
    if (!input.x && Math.abs(v.x)<.001) v.x = 0
    if (!input.z && Math.abs(v.z)<.001) v.z = 0
    v.y -= gravity*h
    const p = this.foot
    s.rider.setTranslation(this.temp.set(p.x,p.y+.895,p.z))
    s.controller.computeColliderMovement(s.rider,this.temp.copy(v).multiplyScalar(h),undefined,crew)
    const move = s.controller.computedMovement()
    p.add(move)
    this.grounded = s.controller.computedGrounded() && v.y <= 0
    const space = s.frame.space
    // Grazing sweeps against the large hull can swallow an entire horizontal
    // step. Only its flat top is analytic; Rapier still resolves every obstacle.
    if(space==='deck' && p.y<=0 && v.y<=0){p.y=0;this.grounded=true}
    if (this.grounded || (v.y>0 && move.y<=0)) v.y = 0
    if (space !== 'deck' && space !== 'hold') {
      const scale = Math.min(1,(radii[space]-.65)/Math.hypot(p.x,p.z))
      p.x *= scale
      p.z *= scale
    }
    this.motion.subVectors(p,this.previousFoot).divideScalar(h)
  }

  // The static chamber uses its own collision queries. Its clock must not
  // consume any fraction of an outdoor projectile or moving-deck timestep.
  stepHold(dt:number,move:Vector3,jump:boolean){
    const s=this.surfaces.get('hold')!
    this.pendingJump ||= jump
    this.indoorRemainder+=dt
    while(this.indoorRemainder>=h){
      this.walk(s,move)
      this.indoorRemainder-=h
    }
    this.worldFoot.lerpVectors(this.previousFoot,this.foot,this.indoorRemainder/h)
  }

  private discard(list:Body[], i:number) {
    this.world.removeRigidBody(list[i].body)
    list.splice(i,1)
  }

  fire(owner:string, pivot:Vector3, target:Vector3,gun:Salvo,damage:number) {
    if (this.rounds.length === 64) this.discard(this.rounds,0)
    const time = flightSeconds(gun,pivot.distanceTo(target))
    // The barrel and launch velocity share a direction toward the gravity-corrected aim.
    const velocity = target.clone().sub(pivot)
    velocity.y += gravity*time*time/2
    const source=pivot.clone().addScaledVector(velocity,barrelLength/velocity.length())
    velocity.add(pivot).sub(source).divideScalar(time)
    this.rounds.push({owner,damage,position:source.clone(),velocity,body:this.dynamic(source,velocity),life:time+2})
    return source
  }

  defend(owner:string,slot:number,pivot:Vector3,aim:Vector3,gun:Defense,locked?:Projectile){
    const {speed,range}=gun
    for(const target of this.rounds){
      if(locked?target!==locked:this.bursts.some(t=>t.target===target))continue
      if(target.owner===owner||pivot.distanceToSquared(target.position)>range*range)continue
      if(this.temp.subVectors(target.position,pivot).dot(target.velocity)>=0)continue
      // Solve for the crossing time against a falling shell, then fire unguided.
      let lo=0,hi=range/speed
      for(let i=0;i<12;i++){
        const t=(lo+hi)/2
        this.temp.copy(target.position).addScaledVector(target.velocity,t)
        this.temp.y-=gravity*t*t/2
        if(pivot.distanceToSquared(this.temp)>(barrelLength+speed*t)**2)lo=t
        else hi=t
      }
      const distance=pivot.distanceTo(this.temp)
      if(distance<=barrelLength||distance>range||this.temp.y-pivot.y<gun.minSlope*distance)continue
      aim.copy(this.temp)
      const velocity=aim.clone().sub(pivot).setLength(speed)
      const point=pivot.clone().addScaledVector(velocity,barrelLength/speed)
      this.bursts.push({owner,slot,target,position:point.clone(),velocity,life:range/speed,radius:gun.radius})
      return {target,point}
    }
  }

  explode(point:Vector3) {
    for (let i=0;i<10;i++) {
      if (this.pieces.length === 80) this.discard(this.pieces,0)
      const dir = new Vector3().randomDirection()
      const position = point.clone().addScaledVector(dir,.65)
      const v = dir.multiplyScalar(5+Math.random()*9)
      v.y += 8
      const body = this.dynamic(position,v)
      this.world.createCollider(R.ColliderDesc.cuboid(.16,.12,.27).setRestitution(.4),body)
      body.setAngvel(new Vector3().randomDirection().multiplyScalar(5+Math.random()*12),true)
      this.pieces.push({body,position,angle:0,life:1})
    }
  }

  private trace(shot:Round, end:Vector3, a:number, b:number,dt:number) {
    let closest = Math.min(1,shot.life/dt)
    let impact:Impact|undefined
    for (const [target,s] of this.surfaces) {
      if (target === shot.owner || s.frame.space === 'hold') continue
      s.local(shot.position,a,this.start)
      s.local(end,b,this.direction).sub(this.start)
      const hit = s.world.castRay(this.ray,closest,true,undefined,solid)
      if (!hit) continue
      closest = hit.timeOfImpact
      const handle = hit.collider.handle
      impact = {owner:shot.owner,target,damage:shot.damage,point:shot.position.clone().lerp(end,closest),
        slot:s.slots.get(handle) ?? -1,joint:s.joints.has(handle)}
    }
    // Sweep the combined projectile radius in relative space, before the first solid hit.
    let interceptor=-1
    for(let i=this.bursts.length-1;i>=0;i--){
      const t=this.bursts[i]
      if(t.target!==shot)continue
      const r=this.start.subVectors(shot.position,t.position)
      const v=this.direction.subVectors(end,shot.position).addScaledVector(t.velocity,-dt)
      const vv=v.lengthSq(),rv=r.dot(v),c=r.lengthSq()-t.radius**2
      const disc=rv*rv-vv*c
      if(disc<0||!vv)continue
      const entry=c<=0?0:(-rv-Math.sqrt(disc))/vv
      if(entry<0||entry>=closest||dt*entry>t.life)continue
      closest=entry
      interceptor=i
    }
    if(interceptor>=0){
      const [t]=this.bursts.splice(interceptor,1)
      return {owner:t.owner,target:shot.owner,damage:0,point:shot.position.clone().lerp(end,closest),slot:t.slot,joint:false,intercept:true}
    }
    return impact
  }

  private frames(dt:number){
    for (const s of this.surfaces.values()) {
      s.span = dt
      s.previous.copy(s.inverse).invert()
      s.oldInverse.copy(s.inverse)
      s.inverse.copy(s.frame.matrix).invert()
    }
    this.elapsed=0
  }

  private advance(dt:number,a:number,b:number,impacts:Impact[],indoor:boolean){
    for(let i=this.rounds.length-1;i>=0;i--){
      const shot=this.rounds[i],end=this.end
      if(indoor){
        end.copy(shot.position).addScaledVector(shot.velocity,dt)
        end.y-=gravity*dt*dt/2
        shot.velocity.y-=gravity*dt
      }else{
        end.copy(shot.body.translation())
        shot.velocity.copy(shot.body.linvel())
      }
      const impact=this.trace(shot,end,a,b,dt)
      if(impact)impacts.push(impact)
      if(impact||(shot.life-=dt)<=0)this.discard(this.rounds,i)
      else{
        shot.position.copy(end)
        if(indoor){
          shot.body.setTranslation(end,true)
          shot.body.setLinvel(shot.velocity,true)
        }
      }
    }
    for(let i=this.bursts.length-1;i>=0;i--){
      const t=this.bursts[i]
      if((t.life-=dt)<=0)this.bursts.splice(i,1)
      else t.position.addScaledVector(t.velocity,dt)
    }
  }

  stepBattle(dt:number){
    const impacts:Impact[]=[]
    this.frames(this.elapsed+dt)
    this.advance(dt,0,1,impacts,true)
    for(let i=this.pieces.length-1;i>=0;i--)this.discard(this.pieces,i)
    return impacts
  }

  step(dt:number, localVelocity:Vector3, jump:boolean):Impact[] {
    const impacts:Impact[] = []
    this.pendingJump ||= jump && !this.flight
    this.remainder += dt
    this.elapsed += dt
    const count = Math.floor(this.remainder/h)
    this.remainder -= count*h
    if(count)this.frames(this.elapsed)
    for (let n=0;n<count;n++) {
      const fraction = (n+1)/count
      const f = this.flight
      const s = this.surfaces.get(this.bound)
      if (f) this.pull(f,fraction)
      else if (s) this.walk(s,localVelocity)
      this.world.step()
      if (f && f.time >= f.duration+.18) this.land(f,fraction)
      this.advance(h,n/count,fraction,impacts,false)
      for (let i=this.pieces.length-1;i>=0;i--) {
        const piece = this.pieces[i]
        piece.life -= h/2
        if (piece.life<=0) this.discard(this.pieces,i)
        else {
          piece.position.copy(piece.body.translation())
          piece.angle += h*this.temp.copy(piece.body.angvel()).length()
        }
      }
    }
    const surface = this.surfaces.get(this.bound)
    if (this.flight) this.worldFoot.copy(this.flight.previous).lerp(this.temp.copy(this.flight.body.translation()),this.remainder/h)
    else if (surface) this.worldFoot.lerpVectors(this.previousFoot,this.foot,this.remainder/h).applyMatrix4(surface.frame.matrix)
    return impacts
  }

  dispose() {
    for (const s of this.surfaces.values()) s.world.free()
    this.surfaces.clear()
    this.world.free()
  }
}
