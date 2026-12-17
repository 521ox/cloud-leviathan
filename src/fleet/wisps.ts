import * as T from 'three/webgpu'
import { attribute, cameraViewMatrix, mix, positionView, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js'
import type { Tier, GameView } from '../sim/view.ts'

const {sin,cos,PI}=Math

// Wrap the noise around a circle so the rolling field has no longitudinal seam.
// R: folded filaments, G: light on their upper edges, B: vertical displacement.
function windField() {
  const w=256,h=96, data=new Uint8Array(w*h*4), noise=new ImprovedNoise()
  const byte=(x:number)=>Math.round(T.MathUtils.clamp(x,0,1)*255)
  for(let i=0;i<w;i++) {
    const a=i*2*PI/w, x=cos(a),z=sin(a)
    let last=0
    for(let j=0;j<h;j++) {
      const y=j/h, curl=noise.noise(x+8,y*1.7,z)
      const v=4*y+curl*.85+.24*sin(3*a+5*y)
      const f=noise.noise(x*1.25,v,z*1.25)+.46*noise.noise(x*3,v*2.7,z*3)+.22*noise.noise(x*7,v*6,z*7)
      const k=4*(j*w+i)
      data[k]=byte(.44+f*.86); data[k+1]=byte(.14+.6*y+(last-f)*2.4)
      data[k+2]=byte(.5+curl*.79); data[k+3]=255
      last=f
    }
  }
  const map=new T.DataTexture(data,w,h)
  map.wrapS=T.RepeatWrapping; map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter; map.magFilter=T.LinearFilter; map.needsUpdate=true
  return map
}

export class Wisps {
  readonly mesh:T.InstancedMesh<T.PlaneGeometry,T.SpriteNodeMaterial>
  private readonly field=windField()
  private readonly center:T.InstancedBufferAttribute
  private readonly shape:T.InstancedBufferAttribute
  private readonly hero=uniform(new T.Vector3())
  private readonly shadow=uniform(new T.Color())
  private readonly light=uniform(new T.Color())
  private readonly banks:number
  private travel=0

  constructor(tier:Tier) {
    this.banks=tier==='high'?12:tier==='medium'?8:5
    const count=this.banks*6, geo=new T.PlaneGeometry()
    this.center=new T.InstancedBufferAttribute(new Float32Array(count*4),4)
    this.shape=new T.InstancedBufferAttribute(new Float32Array(count*4),4)
    geo.setAttribute('gustCenter',this.center); geo.setAttribute('gustShape',this.shape)
    const at=attribute('gustCenter','vec4'), shape=attribute('gustShape','vec4')
    const mat=new T.SpriteNodeMaterial({depthWrite:false,transparent:true})
    mat.positionNode=at.xyz; mat.scaleNode=shape.xy; mat.rotationNode=shape.z
    const field=texture(this.field,vec2(uv().x.mul(.71).add(shape.w),uv().y))
    const x=uv().x.mul(2).sub(1), y=uv().y.mul(2).sub(1)
    const fold=y.add(field.b.sub(.5).mul(.86)).abs()
    const veil=smoothstep(.06,.86,fold).oneMinus().mul(smoothstep(.52,1,y.abs()).oneMinus())
      .mul(smoothstep(.25,1,x.abs()).oneMinus()).mul(field.r)
    // Measure the distance to the captain in metres at their view depth.
    // A camera pan or off-centre projection must move the clear patch with them.
    const heroView=cameraViewMatrix.mul(vec4(this.hero,1)).xyz
    const depth=positionView.z.negate().max(.01)
    const clearance=positionView.xy.mul(heroView.z.negate().div(depth)).sub(heroView.xy).length()
    const keepClear=smoothstep(1.12,2.65,clearance).mul(smoothstep(2.8,8,depth))
    mat.colorNode=mix(this.shadow,this.light,field.g).add(vec3(.18,.14,.08).mul(field.r))
    mat.opacityNode=veil.mul(at.w).mul(keepClear)
    this.mesh=new T.InstancedMesh(geo,mat,count)
    this.mesh.name='deck_wind'; this.mesh.frustumCulled=false; this.mesh.visible=false
  }

  update(v:GameView,dt:number) {
    this.mesh.visible=!v.inHold
    if(v.inHold)return
    const t=v.run.clock, speed=Math.abs(v.run.home.speed), weather=Math.max(v.region.storm,v.region.poison)
    this.travel+=dt*(5.4+speed*.93+weather*5.5+1.2*sin(.81*t))
    this.hero.value.copy(v.physics.worldFoot); this.hero.value.y+=.96
    this.shadow.value.setRGB(.46-.25*weather,.62-.27*v.region.storm,.77-.29*v.region.poison-.18*v.region.storm)
    this.light.value.setRGB(1.72-.64*weather,1.43-.46*v.region.storm,1.13-.36*v.region.poison)
    const wide=v.mode==='sail', scale=wide?1.35:1
    const density=(wide?.15:v.mode==='walk'?.25:.12)*(1+1.8*weather)*Math.sqrt(8/this.banks)
    let n=0
    for(let i=0;i<this.banks*2;i++) {
      const side=i%2?1:-1, phase=i*2.39996
      const u=(this.travel*(1+.14*cos(phase))/66+(i>>1)/this.banks+(i%2)*.31)%1
      const z=66*u-33, roll=t*1.22+phase+u*5
      const gust=.5+.5*sin(t*.73+phase+sin(t*.42))
      const envelope=T.MathUtils.smoothstep(u,0,.21)*(1-T.MathUtils.smoothstep(u,.76,1))
      // Co-moving sheets wrap the rail, split into trailing curls, then thin
      // into a low filament that occasionally cuts across the planks.
      for(let j=0;j<3;j++) {
        const strand=j===2, a=roll+j*1.45
        const sweep=T.MathUtils.smoothstep(gust,.53,.99)
        const x=strand?11.6-sweep*(10+4*sin(phase)):15.1+j*3+2.45*cos(a)
        const y=strand?1.02+.6*sin(a):.4-j*2.1+2.12*sin(a)+weather
        const h=strand?1.48+gust:4.2+2.7*gust+j*1.5
        const alpha=density*envelope*(strand?.12+.36*sweep:.49+.51*gust)
        this.center.setXYZW(n,side*x,y,z+j*2.1+1.3*cos(a),alpha)
        this.shape.setXYZW(n++,scale*(10+4*gust+j*2+speed*.14),scale*h,
          side*(.16*cos(a)+.08*sin(phase)),phase+j*.37-t*(.062+j*.023))
      }
    }
    this.center.needsUpdate=this.shape.needsUpdate=true
  }

  dispose() {
    this.field.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose()
  }
}
