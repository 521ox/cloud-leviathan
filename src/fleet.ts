import * as T from 'three/webgpu'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { angleDelta, homeId, socket } from './space.ts'
import { flightSeconds, type Salvo, type Defense } from './data/weapons.ts'
import { weapon } from './data/modules.ts'
import { sentry } from './data/raid.ts'
import type { GameView, VesselView, Tier } from './sim/view.ts'
import { Mist } from './fleet/mist.ts'
import { Wisps } from './fleet/wisps.ts'
import { banners, pennants, type DeckLibrary } from './fleet/deck.ts'
export { Effects } from './fleet/effects.ts'

const { sin, cos, abs } = Math
const raider:Record<string,[number,number,number]> = {
  leviathan:[2.35,.32,.21], harness:[1.17,.47,.36], Tidefire:[1,.14,.04],
  study_navy:[1,.59,.45], study_oak:[.85,.62,.58], study_enamel:[1,.59,.45],
  study_standard:[1,.46,.32], study_pennant:[1,.46,.32], study_cast:[1,.78,.7],
}

// The shell or backing casts the silhouette. Don't resubmit thin overlays
// and enclosed fittings to every shadow cascade for every mounted part.
const inlays=new Set(['study_pane','study_trim','study_lamp','study_cabin','study_jewel'])

function shadow(mesh:T.Mesh<T.BufferGeometry,T.Material>, enabled:boolean) {
  mesh.receiveShadow=enabled
  mesh.castShadow=enabled&&!inlays.has(mesh.material.name)
}

function cloth(mesh:T.Mesh, flag:T.Object3D, paint:Paint, weather:T.Vector2, previous?:T.MeshStandardNodeMaterial) {
  mesh.userData.wind=weather
  if(paint instanceof T.MeshStandardNodeMaterial){
    if(previous?.colorNode===paint.colorNode)return previous
    previous?.dispose()
    return paint.clone()
  }
  if(previous) {
    // Wind uniforms refer to this leaf's live TRS. Rebinding only the KTX2
    // samplers avoids recompiling each flag's wind and shadow programs on zoom.
    previous.map=paint.map;previous.normalMap=paint.normalMap;previous.aoMap=paint.aoMap
    previous.roughnessMap=paint.roughnessMap;previous.metalnessMap=paint.metalnessMap
    return previous
  }
  const mat=new T.MeshStandardNodeMaterial()
  T.MeshStandardMaterial.prototype.copy.call(mat,paint)
  mat.flatShading=true // derive normals from the displaced surface in the fragment shader
  mat.positionNode=flag.name.startsWith('flag_house')?banners:pennants
  return mat
}

function disposeCloth(o:T.Object3D) {
  if(o instanceof T.Mesh&&o.parent?.name.startsWith('flag_'))o.material.dispose()
}

type Paint=T.MeshStandardMaterial|T.MeshStandardNodeMaterial
type Palette=Map<Paint,Paint>
function release(palette:Palette) {
  for(const paint of palette.values())paint.dispose()
  palette.clear()
}

type Gun={slot:number; mount:T.Object3D; yaw:T.Object3D; barrel:T.Object3D; gun:Salvo|Defense}

export class ShipView {
  readonly root=new T.Group()
  private readonly ship:VesselView
  private creature:T.Group
  private fortress:T.Group
  private readonly body:T.Object3D
  private readonly deck:T.Object3D
  private readonly hatch:T.Object3D
  private readonly enemy:boolean
  private shadows:boolean
  private readonly mixer:T.AnimationMixer
  private readonly walk:T.AnimationAction
  private readonly roar:T.AnimationAction
  private readonly hit:T.AnimationAction
  private readonly recoil:T.Object3D
  private readonly restY:number
  private readonly lid:T.Object3D
  private readonly wheel:T.Object3D
  private readonly bodyPaint:Palette=new Map()
  private readonly kitPaint:Palette=new Map()
  private library?:DeckLibrary
  private readonly fittings=new T.Group()
  private readonly weather=new T.Vector2()
  private readonly direction=new T.Vector3()
  private readonly rotors:T.Object3D[]=[]
  private readonly guns:Gun[]=[]
  private readonly guard?:{yaw:T.Object3D;barrel:T.Object3D}
  private hasFlak=false
  private readonly stacks:T.Vector3[]=[]
  private readonly burns:T.Vector3[]=[]
  private readonly smoke:Mist
  private readonly wisps?:Wisps
  private puffs:number
  private revision=-1
  private lastHit=-10
  private heading:number
  private nextRoar:number

  constructor(ship:VesselView, creature:GLTF, fortress:GLTF, tier:Tier,private readonly onRoar:(position:T.Vector3)=>void) {
    this.ship=ship; this.creature=creature.scene; this.fortress=fortress.scene; this.enemy=ship.id!==homeId
    this.shadows=tier==='high'||(!this.enemy&&tier==='medium')
    this.heading=ship.heading; this.nextRoar=this.enemy?11+ship.id.charCodeAt(2)%8:6
    this.root.matrixAutoUpdate=false
    this.root.matrix.copy(ship.matrix)
    const body=this.body=clone(creature.scene)
    this.root.add(body,this.fittings)
    this.mixer=new T.AnimationMixer(body)
    const action=(name:string)=>this.mixer.clipAction(creature.animations.find(a=>a.name===name)!)
    this.walk=action('walk').play(); action('breathe').play()
    this.roar=action('roar').setLoop(T.LoopOnce,1)
    this.hit=action('hit').setLoop(T.LoopOnce,1)
    this.recoil=body.getObjectByName('Recoil')!; this.restY=this.recoil.position.y
    const deck=this.deck=this.part('deck'), helm=this.part('helm'), hatch=this.hatch=this.part('hatch')
    this.wheel=helm.getObjectByName('wheel')!; helm.position.set(0,0,-16)
    this.lid=hatch.getObjectByName('hatch_lid')!
    this.finish(body,this.bodyPaint)
    body.getObjectByName('hatch_interior_entry')!.add(hatch)
    deck.add(helm); this.root.add(deck)
    if(this.enemy){
      const mount=this.part('flak')
      mount.position.set(sentry.x,0,sentry.z);deck.add(mount)
      this.guard={yaw:mount.getObjectByName('flak_base')!,barrel:mount.getObjectByName('flak_barrel')!}
    }
    this.finish(hatch,this.kitPaint); this.finish(deck,this.kitPaint)
    this.puffs=tier==='high'?13:tier==='medium'?9:5
    this.smoke=new Mist(ship.loadout.length*13*2,false)
    this.root.add(this.smoke.mesh)
    if(!this.enemy) {
      this.wisps=new Wisps(tier)
      this.root.add(this.wisps.mesh)
    }
    this.refit()
    this.root.updateMatrixWorld(true)
  }

  private part(name:string){return this.fortress.getObjectByName(name)!.clone()}

  // WebGPU also distinguishes the glow's shared UV buffer from the body’s
  // two independent charts. The title camera can cull the entire enemy.
  distantPrograms(){
    const samples=new T.Group(),seen=new Set<string>()
    this.root.traverse(o=>{
      if(!(o instanceof T.Mesh)||!(o.material instanceof T.MeshStandardMaterial||o.material instanceof T.MeshStandardNodeMaterial))return
      const path=o.material instanceof T.MeshStandardNodeMaterial&&o.material.positionNode
        ?o.material.positionNode===banners?'banner':'pennant'
        :o instanceof T.SkinnedMesh?(o.material.name==='Tidefire'?'glow':'skin'):'rigid'
      if(seen.has(path))return
      seen.add(path)
      const sample=o.clone(false)
      sample.userData=o.userData
      sample.castShadow=sample.receiveShadow=sample.frustumCulled=false
      samples.add(sample)
    })
    return samples
  }

  // The harness uses the single-sample trim graph with its own UV1 mask.
  // Warm both skin pipelines before switching from the embedded preview:
  // the no-shadow variant may first enter the frustum through the scope.
  warmHarness(samples:T.Group,library:DeckLibrary,tier:Tier){
    const strap=this.body.getObjectByProperty('isSkinnedMesh',true) as T.SkinnedMesh
    for(const receiveShadow of tier==='low'?[false]:[true,false]){
      const sample=strap.clone(false)
      sample.material=library.paints.get('study_trim')!
      sample.receiveShadow=receiveShadow
      sample.castShadow=sample.frustumCulled=false
      samples.add(sample)
    }
  }

  rebind(creature:GLTF, fortress:GLTF, tier:Tier):void {
    const shadows=tier==='high'||(!this.enemy&&tier==='medium')
    this.puffs=tier==='high'?13:tier==='medium'?9:5
    if(shadows!==this.shadows) {
      this.shadows=shadows
      this.root.traverse(o=>{
        if(o instanceof T.Mesh&&o!==this.smoke.mesh&&o!==this.wisps?.mesh)shadow(o,shadows)
      })
    }
    if(this.creature!==creature.scene) {
      this.creature=creature.scene
      this.rebindBody()
    }
    if(this.fortress!==fortress.scene) {
      this.fortress=fortress.scene
      release(this.kitPaint)
      for(const group of [this.deck,this.hatch,this.fittings])this.finish(group,this.kitPaint,this.fortress)
    }
  }

  private rebindBody() {
    release(this.bodyPaint)
    this.finish(this.body,this.bodyPaint,this.creature)
  }

  bindDeck(library:DeckLibrary, staggerHarness=false) {
    if(this.library===library)return
    this.library=library
    // compileAsync skips shadow passes. On WebGL avoid linking the skinned
    // caster on the same frame as the rigid deck and both wind casters.
    if(staggerHarness)requestAnimationFrame(()=>{if(this.root.parent)this.rebindBody()})
    else this.rebindBody()
    release(this.kitPaint)
    for(const group of [this.deck,this.hatch,this.fittings])this.finish(group,this.kitPaint,this.fortress)
  }

  private finish(group:T.Object3D,palette:Palette,source?:T.Group) {
    group.traverse(o=>{
      if(!(o instanceof T.Mesh))return
      // The hatch is attached inside the animated rig but belongs to the kit.
      if(group===this.body&&!(o instanceof T.SkinnedMesh))return
      const flag=o.parent?.name.startsWith('flag_')?o.parent:undefined
      const previous=source&&flag?o.material:undefined
      if(source) {
        const next=source.getObjectByName(o.name) as T.Mesh
        o.geometry=next.geometry; o.material=next.material
        o.position.copy(next.position); o.quaternion.copy(next.quaternion); o.scale.copy(next.scale)
      }
      const m:Paint=this.library?.paints.get(o.material.name)??o.material
      o.material=m
      shadow(o,this.shadows)
      const tint=raider[m.name.split('@')[0]]
      const harness=m.name.startsWith('harness@')
      if((this.enemy&&tint)||harness) {
        let paint=palette.get(m)
        if(!paint) {
          if(harness&&m instanceof T.MeshStandardMaterial)paint=this.library?.masked(m)
          if(this.enemy&&tint){
            paint??=m.clone()
            if(harness)paint.color.multiply(new T.Color(...tint))
            else paint.color.setRGB(...tint)
            if(m.name==='Tidefire')paint.emissive.setRGB(2.7,.12,.01)
          }
          if(!paint)return
          palette.set(m,paint)
        }
        o.material=paint
      }
      if(flag)o.material=cloth(o,flag,o.material,this.weather,previous)
    })
  }

  private refit() {
    this.revision=this.ship.revision
    this.fittings.traverse(disposeCloth)
    this.fittings.clear()
    this.rotors.length=this.guns.length=this.stacks.length=this.burns.length=0
    this.hasFlak=false
    const inverse=this.root.getWorldQuaternion(new T.Quaternion()).invert()
    this.ship.loadout.forEach((part,i)=>{
      if(!part&&!this.ship.wrecks.has(i))return
      const mount=this.part(part??'wreck'), marker=this.root.getObjectByName(socket(i))!
      this.root.worldToLocal(marker.getWorldPosition(mount.position))
      marker.getWorldQuaternion(mount.quaternion).premultiply(inverse)
      this.fittings.add(mount)
      if(!part){this.burns.push(mount.position.clone());return}
      if(part==='turbine')this.rotors.push(mount.getObjectByName('rotor')!)
      if(part==='forge'||part==='boiler') {
        mount.updateMatrix()
        const outlets=part==='forge'?[[0,4.28,.34]]:[[-.56,5.88,.38],[.56,4.96,.38]]
        for(const p of outlets)this.stacks.push(new T.Vector3(...p).applyMatrix4(mount.matrix))
      }
      const gun=weapon(part)
      if(gun) {
        const aa=gun.kind==='defense', key=aa?'flak':'turret'
        this.hasFlak||=aa
        this.guns.push({slot:i,mount,gun,yaw:mount.getObjectByName(key+'_base')!,barrel:mount.getObjectByName(key+'_barrel')!})
      }
    })
    this.finish(this.fittings,this.kitPaint)
  }

  update(voyage:GameView,delta:number,environmentTime:number):void {
    const s=this.ship, t=voyage.run.clock, speed=abs(s.speed), dt=voyage.stopped?0:delta
    if(s.looted){this.root.visible=false;return}
    this.root.matrix.copy(s.matrix); this.root.matrixWorldNeedsUpdate=true
    if(s.revision!==this.revision)this.refit()
    this.walk.setEffectiveTimeScale(.19+speed*.099).setEffectiveWeight(.13+.87*Math.min(speed/6,1))
    if(t>=this.nextRoar){
      this.roar.reset().play();this.nextRoar=t+18+6*sin(t)
      this.onRoar(this.direction.set(0,-9,-33).applyMatrix4(s.matrix))
    }
    const age=t-s.hitAt
    if(s.hitAt!==this.lastHit&&age<this.hit.getClip().duration) {
      this.lastHit=s.hitAt; this.hit.reset().play(); this.hit.time=Math.max(0,age-dt)
    }
    this.mixer.update(dt)
    const shot=t-s.firedAt, kick=Math.exp(-shot*7)*sin(shot*17)
    this.recoil.position.y=this.restY+.19*sin(t*1.03)-.9*kick-1.2*Math.exp(-age*5)*sin(age*10)
    const raid=voyage.raid
    const open=this.enemy?Number(s.boardable||raid?.foe===s):raid?0:voyage.inHold?1-voyage.transition:voyage.transition
    this.lid.rotation.x=1.68*T.MathUtils.smoothstep(open,0,1)
    if(this.guard&&raid?.foe===s){
      const d=this.direction.copy(raid.lock??voyage.physics.foot).sub(sentry)
      this.guard.yaw.rotation.y=Math.atan2(-d.x,-d.z)
      this.guard.barrel.rotation.x=Math.atan2(d.y+.3,Math.hypot(d.x,d.z))
    }
    const turn=angleDelta(s.heading-this.heading); this.heading=s.heading
    this.wheel.rotation.z-=turn*3.6
    for(const rotor of this.rotors)rotor.rotation.z+=dt*(2.85+speed*.26+.4*sin(t))
    this.weather.set(environmentTime,speed)
    const target=this.enemy?voyage.run.home:voyage.target
    const aim=shot<.75?s.aimAt:this.enemy?voyage.run.home.pos:target&&voyage.aimPoint(target)
    let intercept:T.Vector3Like|undefined
    if(this.hasFlak)for(const p of voyage.physics.shots)if(p.owner!==s.id){intercept=p.position;break}
    for(const {slot,mount,yaw,barrel,gun} of this.guns) {
      const aa=gun.kind==='defense'
      const localShot=t-s.gunFiredAt[slot]
      const point=localShot<.55?s.gunAim[slot]:aa?intercept??aim:aim
      if(!point)continue
      const d=mount.worldToLocal(this.direction.copy(point)).sub(yaw.position)
      d.y-=barrel.position.y
      if(!aa)d.y+=10*flightSeconds(gun,d.length())**2
      yaw.rotation.y=Math.atan2(-d.x,-d.z)
      barrel.rotation.x=T.MathUtils.clamp(Math.atan2(d.y,Math.hypot(d.x,d.z)),aa?-.02:-.35,1.15)
      barrel.position.z=(aa?.12:.65)*Math.exp(-localShot*7)*sin(localShot*17)
    }
    this.smoke.begin()
    for(const p of this.burns)for(let i=0;i<this.puffs;i++){
      const u=(i/this.puffs+t*.32)%1
      this.smoke.add(p.x+.49*sin(i*9+t)+u*.46,p.y+.53+u*4,p.z+.24*cos(i*8)+u*2,
        .82+u*2.5,.09,.055,.046,.66*(1-u)**2)
    }
    for(const p of this.stacks)for(let i=0;i<this.puffs;i++) {
      const u=(t*.51+i/this.puffs+abs(p.x)*.17)%1
      this.smoke.add(p.x+u*(1.36+.57*sin(i+t)),p.y+u*5,p.z+u*(1+speed*.56)+u*cos(i),
        1.15+u*4,.28+.25*u,.26+.29*u,.25+.35*u,.52*(1-u)**2)
    }
    this.smoke.end()
    this.wisps?.update(voyage,dt,environmentTime)
    this.root.updateMatrixWorld()
  }

  dispose():void {
    this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.mixer.getRoot())
    this.root.traverse(o=>{if(o instanceof T.SkinnedMesh)o.skeleton.dispose()})
    this.deck.traverse(disposeCloth); this.fittings.traverse(disposeCloth)
    release(this.bodyPaint); release(this.kitPaint)
    this.wisps?.dispose(); this.smoke.dispose(); this.root.removeFromParent(); this.root.clear()
  }
}
