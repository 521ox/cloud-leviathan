import { AnimationMixer, LoopOnce, Mesh, Quaternion, SkinnedMesh, Vector3, type Object3D } from 'three/webgpu'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import type { GameView } from './sim/view'
import { cableHeight } from './space'

const up=new Vector3(0,1,0)
type Pose='Idle'|'Walk'|'Run'|'Jump'|'Ride'

/** The rig animates in place; only applied local Rapier motion advances the gait. */
export class Captain {
  readonly root:Object3D
  private readonly trolley:Object3D
  private readonly mixer:AnimationMixer
  private readonly actions
  private readonly facing=new Quaternion()
  private readonly target=new Quaternion()
  private readonly travel=new Vector3()
  private pose:Pose='Idle'

  constructor(kit:GLTF){
    this.root=clone(kit.scene.getObjectByName('captain')!)
    this.trolley=kit.scene.getObjectByName('trolley')!.clone()
    this.trolley.position.y=cableHeight
    this.root.add(this.trolley)
    this.root.traverse(o=>{if(o instanceof Mesh)o.castShadow=o.receiveShadow=true})
    this.mixer=new AnimationMixer(this.root)
    const action=(name:Pose)=>this.mixer.clipAction(kit.animations.find(a=>a.name===name)!)
    this.actions={Idle:action('Idle'),Walk:action('Walk'),Run:action('Run'),Jump:action('Jump'),Ride:action('Ride')}
    this.actions.Jump.setLoop(LoopOnce,1).clampWhenFinished=true
    this.actions[this.pose].play()
  }

  rebind(kit:GLTF){
    // Keep the live skeleton and mixer. Meshopt's position decode is folded
    // into inverse binds on skinned meshes, and the leaf TRS on rigid parts.
    this.root.traverse(o=>{
      if(!(o instanceof Mesh))return
      const source=kit.scene.getObjectByName(o.name) as Mesh
      o.geometry=source.geometry;o.material=source.material
      if(o instanceof SkinnedMesh){
        const skin=source as SkinnedMesh
        o.skeleton.boneInverses=skin.skeleton.boneInverses
        o.bindMatrix.copy(skin.bindMatrix);o.bindMatrixInverse.copy(skin.bindMatrixInverse)
      }else{
        o.position.copy(source.position);o.scale.copy(source.scale);o.quaternion.copy(source.quaternion)
      }
    })
  }

  private transition(next:Pose){
    if(next===this.pose)return
    const last=this.actions[this.pose],nextAction=this.actions[next].reset()
    if((this.pose==='Walk'&&next==='Run')||(this.pose==='Run'&&next==='Walk')){
      nextAction.time=last.time/last.getClip().duration*nextAction.getClip().duration
    }
    nextAction.play()
    last.crossFadeTo(nextAction,0.2)
    this.pose=next
  }

  update(game:GameView,dt:number){
    const p=game.physics
    this.root.visible=!game.ui.study&&(game.mode==='walk'||game.mode==='sail')
    if(!this.root.visible)return
    this.root.position.copy(p.worldFoot)
    this.trolley.visible=p.flying
    const velocity=p.motion,speed=Math.hypot(velocity.x,velocity.z)
    if(p.flying){
      const rope=game.rope!
      this.travel.setFromMatrixPosition(rope.to.matrix).sub(this.root.position)
      this.target.setFromAxisAngle(up,Math.atan2(-this.travel.x,-this.travel.z))
      this.root.quaternion.slerp(this.target,1-Math.exp(-18*dt))
      this.transition('Ride')
    }else{
      if(speed>.06){
        this.target.setFromAxisAngle(up,Math.atan2(-velocity.x,-velocity.z))
        this.facing.slerp(this.target,1-Math.exp(-16*dt))
      }
      this.root.quaternion.setFromRotationMatrix(game.world.matrix).multiply(this.facing)
      const running=speed>(this.pose==='Run'?3.1:3.7)
      this.transition(p.airborne?'Jump':speed<.06?'Idle':running?'Run':'Walk')
      this.actions.Walk.timeScale=speed/2.8
      this.actions.Run.timeScale=speed/5.7
    }
    this.mixer.update(dt)
  }

  dispose(){
    this.mixer.stopAllAction();this.mixer.uncacheRoot(this.root)
    this.root.traverse(o=>{if(o instanceof SkinnedMesh)o.skeleton.dispose()})
    this.root.removeFromParent()
  }
}
