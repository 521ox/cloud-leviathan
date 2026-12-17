import { Group, InstancedMesh, IntType, Matrix4, Mesh, Object3D, Scene, SkinnedMesh, Texture, type Material, type WebGPURenderer } from 'three/webgpu'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { ShipView } from './fleet'
import { assetUrl } from './assetUrl.ts'
import { DeckLibrary } from './fleet/deck'
import { Captain } from './captain'
import { warmHatch } from './runtime'
import type { RenderBudget } from './render-budget'
import type { Cinema } from './cinema'
import type { Soundscape } from './audio'
import { Hold } from './hold'
import type { IslandView, Tier, GameView } from './sim/view'
import { cacheSite, homeId, type Size } from './space'

type Domain = 'leviathan' | 'fortress' | 'captain' | 'islands' | 'core' | 'starfall'
type Model = { name:string; result?:GLTF; pending:Promise<GLTF>; touched:number; prepared?:boolean }

function free(gltf:GLTF){
  const materials=new Set<Material>(), textures=new Set<Texture>()
  gltf.scene.traverse(o=>{
    if(o instanceof SkinnedMesh)o.skeleton.dispose()
    if(!(o instanceof Mesh))return
    o.geometry.dispose()
    for(const m of [o.material].flat())materials.add(m)
  })
  for(const material of materials){
    for(const value of Object.values(material))if(value instanceof Texture)textures.add(value)
    material.dispose()
  }
  for(const texture of textures)texture.dispose()
}

// The shelf alone owns shared GLB buffers. Actors retain their old LOD until its replacement is ready.
class Shelf {
  readonly deck=new DeckLibrary()
  private readonly data=new Map<string,Model>()
  private readonly ktx=new KTX2Loader().setWorkerLimit(2).setTranscoderPath('./basis/')
  private readonly loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  readonly used=new Set<Model>()
  private readonly idleLimit:number
  private readonly webgl:boolean
  error:unknown
  constructor(renderer:WebGPURenderer,tier:Tier){
    this.webgl='isWebGLBackend' in renderer.backend
    MeshoptDecoder.useWorkers(tier==='high'?2:1)
    this.loader.setKTX2Loader(this.ktx.detectSupport(renderer))
    this.idleLimit=tier==='high'?3:tier==='medium'?2:1
  }
  streamDeck(tier:Tier){
    return this.deck.load(this.ktx,tier)
  }
  want(domain:Domain,level:number){
    const name=`${domain}-lod${level}`
    let model=this.data.get(name)
    if(!model){
      const item:Model={name,pending:this.loader.loadAsync(assetUrl(`models/${name}.glb`)),touched:0}
      this.data.set(name,item)
      item.pending.then(gltf=>{
        if(this.data.get(name)!==item){free(gltf);return}
        // Feed the packed joint bytes directly to the skin's uvec4 input.
        // ANGLE otherwise specializes the byte-to-float conversion on first
        // draw, after compileAsync has already warmed the distant programs.
        if(this.webgl&&domain==='leviathan')gltf.scene.traverse(o=>{
          if(o instanceof SkinnedMesh)o.geometry.attributes.skinIndex.gpuType=IntType
        })
        item.result=gltf
      },error=>{if(this.data.get(name)===item)this.error=error})
      model=item
    }
    this.used.add(model)
    return model
  }
  release(evictIdle=false){
    const now=performance.now(),idle:Model[]=[]
    for(const item of this.data.values()){
      if(this.used.has(item)||(!evictIdle&&item.prepared===false))item.touched=now
      else idle.push(item)
    }
    idle.sort((a,b)=>b.touched-a.touched)
    // Spare models are bounded separately from required assets. Keep a recently
    // used level warm across zoom reversals and short trips through the hatch.
    for(const [i,item] of idle.entries()){
      if(!evictIdle&&i<this.idleLimit&&now-item.touched<30_000)continue
      if(item.result)free(item.result)
      this.data.delete(item.name)
    }
    this.used.clear()
  }
  dispose(){this.used.clear();this.release(true);this.deck.dispose();this.ktx.dispose();MeshoptDecoder.useWorkers(0)}
}

class Islands {
  readonly nodes=new Group()
  readonly model:Model
  readonly ids:string
  readonly members:Set<string>
  constructor(items:IslandView[], model:Model, size:Size) {
    this.model=model;this.members=new Set(items.map(o=>o.id));this.ids=[...this.members].join(',')
    const source=model.result!.scene
    source.updateMatrixWorld(true)
    const prefab=source.getObjectByName('island_'+size)!
    prefab.traverse(o=>{
      if(!(o instanceof Mesh))return
      const batch=new InstancedMesh(o.geometry,o.material,items.length)
      batch.castShadow=!model.name.endsWith('2');batch.receiveShadow=batch.castShadow
      items.forEach((island,i)=>batch.setMatrixAt(i,new Matrix4().multiplyMatrices(island.matrix,o.matrixWorld)))
      this.nodes.add(batch)
    })
  }
  dispose(){this.nodes.removeFromParent();this.nodes.traverse(o=>{if(o instanceof InstancedMesh)o.dispose()})}
}

type Actor = { creature:Model; kit:Model; view:ShipView }
export class Stream {
  private readonly bank:Shelf
  private readonly actors=new Map<string,Actor>()
  private readonly rocks=new Map<string,Islands>()
  private readonly tier:Tier
  private readonly outside:Scene
  private preparing=false
  private captain?:Captain
  private treasure?:Object3D
  private props?:GLTF
  private captainKit?:Model
  get kit(){return this.props?.scene??this.actors.get(homeId)?.kit.result?.scene}
  private shrine?:Model
  private hatchWarm=false
  private get shrineDetail(){return this.tier==='high'?0:1}
  private prevBound=''
  hold?:Hold
  private refresh=0
  private deckState:'idle'|Model|'ready'|'failed'='idle'
  private releaseKit=false
  constructor(renderer:WebGPURenderer,scene:Scene,private readonly budget:RenderBudget,private readonly cinema:Cinema,private readonly sound:Soundscape,
    private readonly reportReady:(indoor:boolean,outdoor:boolean)=>void){
    this.bank=new Shelf(renderer,budget.tier);this.outside=scene;this.tier=budget.tier
  }
  async initial(study:boolean,loaded:(count:number,total:number)=>void){
    const first=[this.bank.want('leviathan',1),this.bank.want('fortress',1),this.bank.want('islands',2)]
    if(study)first.push(this.bank.want('starfall',this.shrineDetail))
    else first.push(this.bank.want('captain',2))
    let count=0
    loaded(count,first.length)
    await Promise.all(first.map(m=>m.pending.then(()=>loaded(++count,first.length))))
  }
  private prepare(model:Model,root:Object3D){
    model.prepared=false
    this.cinema.prepareExterior(root).then(()=>{model.prepared=true},error=>{this.bank.error=error})
  }
  prepareGun(game:GameView){
    const home=this.actors.get(homeId)
    if(home&&this.tier!=='low'&&game.target)this.prepare(home.creature,home.view.distantPrograms())
  }
  private starfall(game:GameView){
    const site=game.region.active.get('iris')
    const visiting=game.physics.bound==='iris'||game.physics.flying&&game.rope?.to.id==='iris'
    const d=site?.pos.distanceTo(game.run.home.pos)??Infinity
    if(!site||(!visiting&&d>240)){
      this.shrine?.result?.scene.removeFromParent();this.shrine=undefined;return
    }
    // Stream the unique landmark on approach; the common distant island impostor
    // stays in the chunk until a complete mesh and its baked maps are resident.
    if(!visiting&&!this.shrine&&d>100&&game.run.home.speed<.1)return
    const lod=visiting?this.shrineDetail:d<(this.shrine?.name==='starfall-lod1'?92:78)?1:2
    const desired=this.bank.want('starfall',lod)
    if(desired.result&&desired!==this.shrine){
      const root=desired.result.scene
      if(desired.prepared===undefined){
        root.position.copy(site.pos);root.quaternion.setFromRotationMatrix(site.matrix)
        root.traverse(o=>{if(o instanceof Mesh){o.castShadow=o.receiveShadow=lod<2}})
        desired.prepared=game.ui.study||this.tier!=='high'
        if(!desired.prepared)this.prepare(desired,root)
      }
      if(desired.prepared){
        this.shrine?.result?.scene.removeFromParent()
        this.shrine=desired;this.outside.add(root)
      }
    }
    if(this.shrine)this.bank.used.add(this.shrine)
  }
  private terrain(game:GameView){
    const sets=new Map<string,IslandView[]>()
    const far=this.bank.want('islands',2)
    this.starfall(game)
    for(const island of game.region.active.values()){
      if(island.id==='iris'&&this.shrine)continue
      const d=game.run.home.pos.distanceTo(island.pos)
      let lod=2
      if(island.id==='iris')lod=2
      else if(game.physics.bound===island.id||game.physics.flying&&game.rope?.to===island)lod=this.budget.islandDetail
      else if(d<(this.rocks.get(island.space+'1')?.members.has(island.id)?106:88)&&this.tier!=='low')lod=1
      const model=lod===2?far:this.bank.want('islands',lod)
      const key=island.space+(model.result?lod:2)
      if(!sets.has(key))sets.set(key,[])
      sets.get(key)!.push(island)
    }
    for(const [key,cluster] of this.rocks){
      if(sets.get(key)?.map(o=>o.id).join(',')!==cluster.ids){cluster.dispose();this.rocks.delete(key)}
    }
    for(const [key,items] of sets){
      if(this.rocks.has(key))continue
      const model=this.bank.want('islands',Number(key.slice(-1)))
      if(!model.result)continue
      const cluster=new Islands(items,model,items[0].space)
      this.outside.add(cluster.nodes);this.rocks.set(key,cluster)
    }
  }
  private async prepareDeck(kit:Model){
    // Keep the embedded preview visible until both near and distant programs
    // are ready. Borrow the current kit only for the duration of compilation.
    this.deckState=kit
    try{
      await this.bank.streamDeck(this.tier)
      if(this.deckState!==kit)return
      const samples=this.bank.deck.programs(kit.result!.scene,this.tier)
      this.actors.get(homeId)?.view.warmHarness(samples,this.bank.deck,this.tier)
      await this.cinema.prepareExterior(samples)
      this.deckState='ready'
      this.hold?.bindDeck(this.bank.deck)
    }catch(error){
      this.deckState='failed'
      this.bank.deck.dispose()
      console.warn('Deck finishes unavailable; retaining baked previews.',error)
    }finally{
      // The hatch can close while compilation still borrows the outdoor kit.
      if(!this.actors.has(homeId))this.releaseKit=true
    }
  }
  private fleet(game:GameView,near:boolean){
    const {run:{home},physics}=game
    const previousDeck=this.actors.get(homeId)?.kit
    const high=this.tier==='high'
    for(const s of game.run.ships){
      const distance=s.pos.distanceTo(home.pos), isHome=s===home
      const rider=physics.bound===s.id||game.rope?.to===s||game.raid?.foe===s
      const old=this.actors.get(s.id)
      if(s.looted||(!isHome && !rider && distance>1000)){old?.view.dispose();this.actors.delete(s.id);continue}
      // A moving hull fills the same number of pixels as a stationary one.
      // On foot only the deck needs close detail, not the creature beneath it.
      const zoomed=game.mode==='sail'&&near
      // The first raider already lies in cannon range. Reuse the resident
      // home LOD there instead of initializing its shadow materials mid-fight.
      const nearEnemy=old?.creature.name==='leviathan-lod1'
      const range=high?(nearEnemy?360:325):(nearEnemy?188:166)
      const remote=rider||distance<range?1:2
      const bodyLevel=isHome?(old&&zoomed&&high?0:1):remote
      const deckLevel=isHome?(old&&(zoomed||game.mode==='walk'&&!game.ui.study)&&high?0:1):rider&&high?0:remote
      const creature=this.bank.want('leviathan',bodyLevel),kit=this.bank.want('fortress',deckLevel)
      if(old?.kit===kit&&old.creature===creature)continue
      if(!creature.result||!kit.result){
        if(old){this.bank.used.add(old.kit);this.bank.used.add(old.creature)}
        continue
      }
      const quality=bodyLevel===2?'low':this.tier
      if(old){
        old.view.rebind(creature.result,kit.result,quality)
        old.creature=creature;old.kit=kit
      }else{
        const view=new ShipView(s,creature.result,kit.result,quality,p=>this.sound.roar(p))
        this.actors.set(s.id,{view,creature,kit});this.outside.add(view.root)
      }
    }
    const primary=this.actors.get(homeId)
    if(primary&&this.deckState==='idle'&&!game.ui.study)void this.prepareDeck(primary.kit)
    if(this.deckState==='ready')for(const actor of this.actors.values()){
      actor.view.bindDeck(this.bank.deck,this.tier==='medium'&&actor===primary)
    }
    if(primary&&(primary.kit!==previousDeck||(!this.props&&this.deckState==='ready'))){
      // The emissive wreck is absent from intact ships. Don't compile its
      // material synchronously on the frame a projectile destroys a module.
      if(high&&primary.kit.prepared===undefined){
        const wreck=primary.kit.result!.scene.getObjectByName('wreck')!
        wreck.traverse(o=>{if(o instanceof Mesh)o.castShadow=o.receiveShadow=true})
        this.prepare(primary.kit,wreck)
      }
      const kit=primary.kit.result!
      // Treasure, cable gear and cargo are cloned outside ShipView. Keep the
      // shelf's original materials intact so evicting a GLB cannot free shared maps.
      if(this.deckState==='ready'){
        const scene=new Group()
        for(const key of ['treasure','grapple','ore','trolley'])scene.add(kit.scene.getObjectByName(key)!.clone())
        scene.traverse(o=>{if(o instanceof Mesh)o.material=this.bank.deck.paints.get(o.material.name)??o.material})
        this.props={...kit,scene}
      }
      this.captain?.bindDeck(this.props??kit)
      this.treasure?.removeFromParent()
      this.treasure=(this.props??kit).scene.getObjectByName('treasure')!.clone()
      this.treasure.traverse(o=>{if(o instanceof Mesh)o.castShadow=o.receiveShadow=true})
      this.outside.add(this.treasure)
    }
    if(game.ui.study)return
    if(game.mode==='walk'||game.mode==='sail'||game.inHold){
      // The wide sailing view needs only a silhouette. Even on touch/eco,
      // walking uses the dedicated 1K maps rather than distant deck detail.
      const level=game.mode==='sail'?(near&&this.tier!=='low'?1:2):high?0:1
      const model=this.bank.want('captain',level)
      if(primary&&model.result&&model!==this.captainKit){
        if(this.captain)this.captain.rebind(model.result)
        else{this.captain=new Captain(model.result,this.props??primary.kit.result!);this.outside.add(this.captain.root)}
        this.captainKit=model
      }
    }
    if(this.captainKit)this.bank.used.add(this.captainKit)
  }
  private unloadOutdoor(){
    this.props=undefined
    this.treasure?.removeFromParent();this.treasure=undefined
    this.shrine?.result?.scene.removeFromParent();this.shrine=undefined
    this.captain?.dispose();this.captainKit=this.captain=undefined
    this.actors.forEach(a=>a.view.dispose());this.actors.clear()
    this.rocks.forEach(o=>o.dispose());this.rocks.clear()
  }
  private unloadHold(){
    if(this.hold){this.cinema.releaseInterior();this.hold.dispose();this.hold=undefined}
  }
  private refreshChunks(game:GameView,near:boolean){
    const indoors=game.inHold
    // Wait for the close deck to bind before competing for bandwidth at spawn.
    const deckReady=this.tier!=='high'||this.actors.get(homeId)?.kit.name==='fortress-lod0'
    this.hatchWarm=warmHatch(game,deckReady,this.hatchWarm)
    if(this.hatchWarm||this.preparing){
      const core=this.bank.want('core',this.tier==='high'?0:1)
      if(!this.hold&&core.result){
        this.hold=new Hold(core.result.scene,()=>this.sound.heartbeat(),this.budget.mobile?this.budget.shadowSize:1024)
        if(this.deckState==='ready')this.hold.bindDeck(this.bank.deck)
        this.preparing=true
        this.cinema.prepareInterior(this.hold.scene).then(()=>{this.preparing=false},error=>{this.bank.error=error})
      }
    }else this.unloadHold()
    if(!indoors||game.transition||game.raid?.remaining){
      this.fleet(game,near);this.terrain(game)
    }else this.unloadOutdoor()
    this.reportReady(!!this.hold&&!this.preparing,this.actors.has(homeId)&&this.rocks.size>0&&(game.ui.study||!!this.captain))
    this.releaseKit=false
    if(typeof this.deckState==='object')this.bank.used.add(this.deckState)
    this.bank.release(indoors&&!game.transition)
  }
  update(game:GameView,dt:number,near:boolean,environmentTime:number,still:boolean){
    if(this.bank.error)throw this.bank.error
    this.outside.visible=!game.inHold
    this.refresh-=dt
    const changed=game.physics.bound!==this.prevBound
    this.prevBound=game.physics.bound
    // PC keeps the exact outdoor snapshot resident. Smaller devices evict it
    // once on entry and reload on overload or while opening the return hatch.
    const escaping=!!game.raid?.remaining&&!game.outdoorReady
    const refresh=game.inHold?this.tier!=='high'&&(changed||game.transition>0||escaping||this.releaseKit):changed||this.refresh<=0||game.transition>0
    if(refresh){
      this.refreshChunks(game,near);this.refresh=.3
    }
    if(game.inHold){this.hold!.update(game.holdClock,dt,game.run.faults[0]/100,game.task,game.progress,game.station,game.raid?.remaining);return}
    for(const a of this.actors.values())a.view.update(game,still?0:dt,environmentTime)
    // The scope looks past our own horns and towers, even when firing astern.
    const home=this.actors.get(homeId)
    if(home)home.view.root.visible=game.mode!=='gun'
    if(this.treasure){
      const site=game.physics.flying?game.rope!.to:game.world
      this.treasure.visible=!game.ui.study&&site.space!=='deck'
      if(this.treasure.visible){
        this.treasure.position.set(cacheSite.x,.04,cacheSite.z).applyMatrix4(site.matrix)
        this.treasure.quaternion.setFromRotationMatrix(site.matrix)
        const lid=this.treasure.getObjectByName('chest_lid')!
        const angle=!game.physics.flying&&game.recovered?-1.92:0
        lid.rotation.x+=(angle-lid.rotation.x)*(1-Math.exp(-9*dt))
      }
    }
    this.captain?.update(game,dt)
  }
  dispose(){this.deckState='idle';this.unloadOutdoor();this.unloadHold();this.bank.dispose()}
}
