import { CanvasTexture, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, type Scene } from 'three/webgpu'
import { slots } from './space'
import type { GameView } from './sim/view'

// Distance outside the octagonal foundation and its four mounting shoes.
// Bake once in deck metres; moving or removing a fitting moves its footprint.
function footprint(surface:PlaneGeometry,castle:boolean){
  const size=castle?7.1:4.3
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256
  const ctx=canvas.getContext('2d')!,image=ctx.createImageData(256,256)
  const corner=castle?2.06:1.24, radius=castle?3.06:1.76
  for(let j=0;j<256;j++)for(let i=0;i<256;i++){
    const x=Math.abs((i-127.5)*size/256),z=(j-127.5)*size/256
    const base=Math.max(x,Math.abs(z),(x+Math.abs(z))*Math.SQRT1_2)-radius*Math.cos(Math.PI/8)
    const shoe=Math.hypot(x-corner,Math.abs(z)-corner)-(castle?.88:.37)
    const step=castle?Math.max(x-1.27,Math.abs(z+2.89)-.275):Infinity
    const d=Math.max(0,Math.min(base,shoe,step))
    image.data[4*(j*256+i)+3]=Math.round(143*Math.exp(-d*16)+28*Math.exp(-d*8))
  }
  ctx.putImageData(image,0,0)
  const material=new MeshBasicMaterial({map:new CanvasTexture(canvas),transparent:true,depthWrite:false})
  const batch=new InstancedMesh(surface,material,castle?8:96)
  batch.frustumCulled=false
  return {size,batch}
}

// Sub-pixel contacts disappear from half-resolution depth. A short-range soft
// occlusion footprint remains under the boots, machinery beds and pipe collars.
export class Contact {
  private readonly surface=new PlaneGeometry(1,1).rotateX(-Math.PI/2)
  private readonly bed=footprint(this.surface,false)
  private readonly castle=footprint(this.surface,true)
  private readonly map:CanvasTexture
  private readonly material:MeshBasicMaterial
  private readonly decals:InstancedMesh
  private readonly m=new Matrix4()
  private count=0
  constructor(){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=128
    const context=canvas.getContext('2d')!
    const radial=context.createRadialGradient(64,64,0,64,64,64)
    radial.addColorStop(0,'rgba(0,0,0,.94)');radial.addColorStop(.33,'rgba(0,0,0,.84)')
    radial.addColorStop(.56,'rgba(0,0,0,.58)');radial.addColorStop(.81,'rgba(0,0,0,.13)');radial.addColorStop(1,'rgba(0,0,0,0)')
    context.fillStyle=radial;context.fillRect(0,0,128,128)
    this.map=new CanvasTexture(canvas)
    this.material=new MeshBasicMaterial({map:this.map,transparent:true,depthWrite:false,opacity:.86,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
    this.decals=new InstancedMesh(this.surface,this.material,96);this.decals.frustumCulled=false
  }
  private press(frame:Matrix4,x:number,y:number,z:number,w:number,d:number){
    this.m.makeScale(w,1,d).setPosition(x,y,z).premultiply(frame)
    this.decals.setMatrixAt(this.count++,this.m)
  }
  update(scene:Scene,g:GameView){
    if(this.decals.parent!==scene)scene.add(this.decals)
    this.count=0
    this.bed.batch.count=this.castle.batch.count=0
    if(g.inHold){
      const frame=g.world.matrix
      this.press(frame,0,.055,-6,10.5,10.5)
      for(const side of [-1,1]){
        this.press(frame,side*8.72,.06,-6.36,5.1,5.5)
        this.press(frame,side*7,.06,-3,3.8,3.4)
        this.press(frame,side*6,4.05,9,4.8,4)
      }
    }else{
      for(const {batch} of [this.bed,this.castle])if(batch.parent!==scene)scene.add(batch)
      for(const ship of g.run.ships){
        if(ship.looted||ship.pos.distanceTo(g.run.home.pos)>350)continue
        ship.loadout.forEach((part,i)=>{
          if(!part)return
          const slot=slots[i]
          const {batch,size}=this.bed
          this.m.makeScale(size,1,size).setPosition(slot.x,.022,slot.z).premultiply(ship.matrix)
          batch.setMatrixAt(batch.count++,this.m)
        })
        this.press(ship.matrix,0,.016,-16,2.52,2.52)
        const {batch,size}=this.castle
        this.m.makeScale(size,1,size).setPosition(0,.022,17).premultiply(ship.matrix)
        batch.setMatrixAt(batch.count++,this.m)
        for(const side of [-1,1]){
          this.press(ship.matrix,side*1.47,.015,0,.32,3.34)
          this.press(ship.matrix,0,.015,side*1.47,3.34,.32)
        }
      }
      if(!g.physics.flying&&!g.ui.study){
        const f=g.world,b=g.physics.foot
        if(b.y<.18){
          const y=f.space==='deck'?.014:.042
          for(const s of [-1,1])this.press(f.matrix,b.x+s*.105,y,b.z-.027,.178,.322)
        }
      }
    }
    this.decals.count=this.count;this.decals.instanceMatrix.needsUpdate=true
    this.bed.batch.instanceMatrix.needsUpdate=this.castle.batch.instanceMatrix.needsUpdate=true
  }
  dispose(){
    for(const {batch} of [this.bed,this.castle]){
      batch.removeFromParent();batch.dispose();batch.material.map!.dispose();batch.material.dispose()
    }
    this.decals.removeFromParent();this.decals.dispose();this.surface.dispose();this.material.dispose();this.map.dispose()
  }
}
