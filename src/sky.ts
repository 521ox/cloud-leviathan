import * as T from 'three/webgpu'
import { attribute, cameraPosition, cameraWorldMatrix, color, mix, positionLocal, positionWorld, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl'

import { sequence, thunderhead } from './sky-images'
import type { SkyImages } from './sky.worker'
import type { RenderBudget } from './render-budget'

function cloudTexture(data:SkyImages['noise'],size:number) {
  const tex=new T.DataTexture(data,size,size)
  tex.generateMipmaps=true
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}

export class Sky {
  private root=new T.Group()
  private time=uniform(0)
  private storm=uniform(0)
  private poison=uniform(0)
  private flash=uniform(0)
  private lastThunder=-1
  private banks=new T.Group()
  private sea=new T.Group()
  private bolt=new T.Group()
  private dust=new T.Group()
  private textures:T.Texture[]=[]

  static async create(scene:T.Scene,budget:RenderBudget):Promise<Sky> {
    const worker=new Worker(new URL('./sky.worker.ts',import.meta.url),{type:'module'})
    try {
      const images=await new Promise<SkyImages>((resolve,reject)=>{
        worker.onmessage=({data}:MessageEvent<SkyImages>)=>resolve(data)
        worker.onerror=e=>reject(new Error(e.message || 'Cloud generation failed'))
        worker.onmessageerror=()=>reject(new Error('Cloud image transfer failed'))
        worker.postMessage(budget.tier==='high'?512:256)
      })
      return new Sky(scene,budget,images)
    } finally {
      worker.terminate()
    }
  }

  private constructor(scene:T.Scene,budget:RenderBudget,images:SkyImages) {
    const {slices,cells,cards:count}=budget.clouds
    const {size,noise,pixels}=images
    const map=cloudTexture(noise,size), random=sequence(42)
    map.wrapS=map.wrapT=T.RepeatWrapping
    this.textures.push(map)
    const {time,storm,poison,flash}=this
    const ray=positionWorld.sub(cameraPosition).normalize()
    const sun=vec3(-.94,.074,.79).normalize()
    const alignment=ray.dot(sun).clamp(0,1)
    const morning=alignment.pow(9)
    const horizon=mix(color(0x94cbdd),vec3(1.48,.79,.36),morning)
    const dusk=mix(horizon,color(0x47597b),storm).add(flash.mul(.49))
    // Project the fan into a tangent frame centred on the solar disk.
    const across=ray.dot(vec3(-.643,0,-.766))
    const below=ray.dot(vec3(-.046,-.998,.039))
    const fan=across.div(below.max(.018)).add(time.mul(.09).sin().mul(.024))
    const lanes=fan.sub(.58).mul(29).sin().mul(.5).add(.5).pow(6)
    const shafts=fan.sub(.82).mul(7.9).cos().mul(.5).add(.5).pow(5)
    const beams=shafts.mul(.55).add(lanes.mul(.24)).add(.035)
      .mul(smoothstep(-.4,.5,fan)).mul(smoothstep(1,2.65,fan).oneMinus())
      .mul(smoothstep(.01,.08,below)).mul(alignment.pow(5)).mul(storm.oneMinus()).mul(vec3(1.32,.66,.17))
    const dome=new T.MeshBasicNodeMaterial({side:T.BackSide,depthWrite:false,fog:false})
    const uv=ray.xz.div(ray.y.max(.03).add(.12)).mul(vec2(.15,.4))
    const wisps=texture(map,uv.add(vec2(time.mul(.001),0))).b.mul(texture(map,uv.mul(2)).b)
    const blue=mix(color(0x087aa1),color(0x06284e),smoothstep(.05,.5,ray.y))
    const sky=mix(horizon,blue,smoothstep(-.035,.114,ray.y))
      .add(wisps.pow(3).mul(.57)).add(alignment.pow(26).mul(vec3(.52,.22,.05)))
      .add(alignment.pow(295).mul(vec3(1.5,.65,.12))).add(smoothstep(.99959,.99967,alignment).mul(vec3(9,7,4)))
    dome.colorNode=mix(sky,mix(color(0x192939),color(0x69768c),wisps),storm)
      .add(beams).add(flash)
    const shell=new T.Mesh(new T.SphereGeometry(2800,48,24),dome)
    shell.renderOrder=-100
    this.root.add(shell,this.banks,this.dust,this.bolt)

    // Back-to-front slices integrate extinction up to the opaque scene depth.
    // A single indexed draw keeps the sampling order stable as the camera turns.
    const ocean=new T.MeshBasicNodeMaterial({fog:false,transparent:true,depthWrite:false})
    const grid=new T.BufferGeometry(), points=[],indices=[]
    for(let i=0;i<slices;i++) {
      const y=-51+i*38/(slices-1),k=i*4
      points.push(-1240,y,-1240,-1240,y,1240,1240,y,1240,1240,y,-1240)
      indices.push(k,k+1,k+2,k,k+2,k+3)
    }
    grid.setAttribute('position',new T.Float32BufferAttribute(points,3))
    grid.setIndex(indices)
    const wind=vec2(time.mul(.0036),time.mul(.00084))
    const at=positionWorld.xz.div(302).add(wind)
    const height=positionWorld.y.add(33).div(30)
    const broad=texture(map,at.mul(.39).sub(wind.mul(.23)))
    const swirls=texture(map,at.mul(3.28).sub(wind.mul(.8)).add(height.mul(.083)))
    const detail=texture(map,at.add(swirls.ba.sub(.5).mul(.029)))
    const density=detail.r.mul(.58).add(broad.r.mul(.42)).add(swirls.r.mul(.18)).sub(.56).sub(height)
    const distance=positionWorld.distance(cameraPosition)
    const haze=smoothstep(156,656,distance)
    const light=detail.g.mul(.3).add(broad.g.mul(.23)).add(swirls.g.mul(.14)).add(height.mul(.17)).add(.16)
    const lit=smoothstep(.27,1.04,light)
    const shade=mix(color(0x143f61),color(0x73b4ce),lit)
    const normal=mix(shade,color(0xffedd1),lit.pow(3))
    const tempest=mix(color(0x182339),color(0x75849e),lit).add(flash.mul(lit))
    const toxic=mix(color(0x114250),color(0x9fe266),lit)
    ocean.colorNode=mix(mix(mix(normal,tempest,storm),toxic,poison),dusk,haze).add(beams)
    ocean.opacityNode=smoothstep(-.35,.38,density).mul(Math.min(1,4.8/slices)).mul(smoothstep(800,1220,distance).oneMinus())
    const sea=new T.Mesh(grid,ocean)
    sea.renderOrder=-10
    this.sea.add(sea)
    this.root.add(this.sea)

    const puff=cloudTexture(pixels,size)
    this.textures.push(puff)
    const volume=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,fog:false})
    const plume=new T.BufferGeometry(), centers=[],offsets=[],uvs=[],faces=[]
    // Both seeded masks fit inside these UVs with padding for mip filtering.
    const corners=[[.1,.1],[1,.1],[1,.84],[.1,.84]]
    for(let layer=1;layer>=0;layer--) for(let x=-cells;x<cells;x++) for(let z=-cells;z<cells;z++) {
      // Thin the grid without inflating each billboard to fill the gap.
      const span=layer?440:123,pitch=span/cells,sizePitch=span/Math.max(13,cells)
      const i=centers.length/3, radius=sizePitch*(.74+random()*1.1), aspect=.49+random()*.37
      const cx=(x+random())*pitch,cz=(z+random())*pitch,cy=(random()-.54)*sizePitch*.94-32-layer*9
      for(const [u,v] of corners) {
        centers.push(cx,cy,cz)
        offsets.push((u*2-1)*radius,(v*2-1)*radius*aspect,span)
        uvs.push(u,v)
      }
      faces.push(i,i+1,i+2,i,i+2,i+3)
    }
    plume.setAttribute('position',new T.Float32BufferAttribute(centers,3))
    plume.setAttribute('cloudOffset',new T.Float32BufferAttribute(offsets,3))
    plume.setAttribute('uv',new T.Float32BufferAttribute(uvs,2))
    plume.setIndex(faces)
    const shift=attribute('cloudOffset','vec3')
    const center=positionLocal.sub(vec3(cameraPosition.x,0,cameraPosition.z))
    const drift=vec3(time.mul(1.24),0,time.mul(.28))
    const edge=shift.z
    const anchor=center.sub(drift).div(edge.mul(2)).add(.5).fract().sub(.5).mul(edge.mul(2))
    volume.positionNode=vec3(anchor.x,positionLocal.y,anchor.z).add(cameraWorldMatrix.mul(vec4(shift.xy,0,0)).xyz)
    const cloud=texture(puff)
    const brightness=cloud.r.mul(.76).add(smoothstep(-48,-16,positionWorld.y).mul(.27))
    const scatter=mix(color(0x194866),color(0x8fc9dd),brightness)
    const silver=mix(scatter,mix(color(0xf1ffff),color(0xffd49c),morning),brightness.pow(4))
    const tint=mix(mix(silver,silver.mul(.21).add(flash),storm),mix(color(0x124849),color(0xabe882),brightness),poison)
    volume.colorNode=mix(tint,dusk,smoothstep(98,492,distance)).add(beams)
    volume.opacityNode=cloud.a.mul(.74).mul(smoothstep(-52,-27,positionWorld.y))
      .mul(smoothstep(-23,-9,positionWorld.y).oneMinus()).mul(smoothstep(edge.mul(.6),edge,positionWorld.xz.distance(cameraPosition.xz)).oneMinus())
    const plumes=new T.Mesh(plume,volume)
    plumes.frustumCulled=false
    plumes.renderOrder=-9
    this.sea.add(plumes)

    const cards=images.cards.map(({seed,image})=>{
      const canvas=document.createElement('canvas')
      canvas.width=size
      canvas.height=size/2
      const ctx=canvas.getContext('2d')!
      // Older mobile browsers lack worker-side 2D canvas support.
      ctx.putImageData(image ?? thunderhead(ctx,noise,seed),0,0)
      const tex=new T.CanvasTexture(canvas)
      tex.colorSpace=T.SRGBColorSpace
      return tex
    })
    this.textures.push(...cards)
    for(let i=0;i<count;i++) {
      const angle=i/count*Math.PI*2, distance=720+random()*480
      const mat=new T.SpriteMaterial({map:cards[i%2],fog:false,depthWrite:false,transparent:true})
      const cloud=new T.Sprite(mat), width=distance*(.38+random()*.74)
      cloud.scale.set(width,width*.46,1)
      cloud.position.set(Math.cos(angle)*distance,random()**3*170-53,Math.sin(angle)*distance)
      cloud.renderOrder=-20
      this.banks.add(cloud)
    }
    const sparks=new T.BufferGeometry(), locations=[]
    for(let i=0;i<(budget.tier==='high'?880:320);i++) locations.push(random()*180-90,random()*98-49,random()*180-90)
    sparks.setAttribute('position',new T.Float32BufferAttribute(locations,3))
    this.dust.add(new T.Points(sparks,new T.PointsMaterial({color:0xffdc87,size:.135,transparent:true,
      opacity:.68,depthWrite:false,blending:T.AdditiveBlending})))
    const arcs:number[]=[]
    function strike(x:number,y:number,z:number,length:number) {
      for(let i=0;i<length;i++) {
        const dx=random()*16-9, dz=random()*9-4.5
        arcs.push(x,y,z,x+dx,y-8,z+dz)
        x+=dx;y-=8;z+=dz
        if(length>20&&random()<.13) strike(x,y,z,7)
      }
    }
    strike(0,240,0,36)
    const lines=new T.BufferGeometry()
    lines.setAttribute('position',new T.Float32BufferAttribute(arcs,3))
    this.bolt.add(new T.LineSegments(lines,new T.LineBasicMaterial({color:0xc3eeff,fog:false})))
    scene.add(this.root)
  }

  update(seconds:number,camera:T.PerspectiveCamera,storm:number,poison:number):boolean {
    this.root.position.copy(camera.position)
    this.sea.position.y=-camera.position.y
    this.time.value=seconds
    this.storm.value=storm
    this.poison.value=poison
    this.banks.position.y=-camera.position.y*.64
    this.banks.rotation.y=seconds*.0017
    const cos=Math.cos(this.banks.rotation.y),sin=Math.sin(this.banks.rotation.y)
    for(const bank of this.banks.children) {
      const mat=(bank as T.Sprite).material
      mat.color.setRGB(.8-.68*storm,.87-.65*storm,1-.61*storm)
      const {x,z}=bank.position
      const sunward=(-.766*(x*cos+z*sin)+.643*(z*cos-x*sin))/Math.hypot(x,z)
      mat.opacity=.66*(1-.94*T.MathUtils.smoothstep(sunward,.91,.994))
    }
    const t=seconds%6.7, angle=Math.floor(seconds/6.7)*2.4-2.6
    this.flash.value=storm*Math.max(0,1-t*7,.54-Math.abs(t-.24)*9)*.52
    this.bolt.visible=this.flash.value>.115
    this.bolt.position.set(Math.cos(angle)*370,-camera.position.y,Math.sin(angle)*370)
    this.dust.rotation.y=seconds*.033
    this.dust.position.y=4*Math.sin(seconds*.38)-camera.position.y*.55
    const strike=Math.floor(seconds/6.7)
    if(!this.bolt.visible||this.lastThunder===strike)return false
    this.lastThunder=strike
    return true
  }

  dispose():void {
    this.root.removeFromParent()
    this.root.traverse(o=>{
      if(o instanceof T.Mesh || o instanceof T.Line || o instanceof T.Points) o.geometry.dispose()
      if('material' in o) (o.material as T.Material).dispose()
    })
    this.textures.forEach(t=>t.dispose())
  }
}
