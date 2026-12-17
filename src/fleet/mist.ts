import * as T from 'three/webgpu'
import { attribute, uv } from 'three/tsl'

// One camera-facing batch per blend mode, in the parent frame.
export class Mist {
  readonly mesh:T.InstancedMesh<T.PlaneGeometry,T.SpriteNodeMaterial>
  private readonly centers:T.InstancedBufferAttribute
  private readonly tint:T.InstancedBufferAttribute

  constructor(count:number, luminous:boolean) {
    const geometry=new T.PlaneGeometry()
    this.centers=new T.InstancedBufferAttribute(new Float32Array(count*4),4)
    this.tint=new T.InstancedBufferAttribute(new Float32Array(count*4),4)
    geometry.setAttribute('puff',this.centers); geometry.setAttribute('shade',this.tint)
    const puff=attribute('puff','vec4'), shade=attribute('shade','vec4')
    const mat=new T.SpriteNodeMaterial({depthWrite:false,blending:luminous?T.AdditiveBlending:T.NormalBlending})
    mat.positionNode=puff.xyz; mat.scaleNode=puff.ww; mat.colorNode=shade.rgb
    mat.opacityNode=uv().sub(.5).length().mul(2).oneMinus().max(0).pow(luminous?2.6:1.35).mul(shade.a)
    this.mesh=new T.InstancedMesh(geometry,mat,count)
    this.mesh.frustumCulled=false; this.mesh.count=0
  }

  begin(){this.mesh.count=0}
  add(x:number,y:number,z:number,size:number,r:number,g:number,b:number,alpha:number) {
    const i=this.mesh.count
    if(i===this.centers.count)return
    this.centers.setXYZW(i,x,y,z,size); this.tint.setXYZW(i,r,g,b,alpha)
    this.mesh.count++
  }
  end(){
    this.mesh.visible=this.mesh.count>0
    this.centers.needsUpdate=this.tint.needsUpdate=true
  }
  dispose(){this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose()}
}
