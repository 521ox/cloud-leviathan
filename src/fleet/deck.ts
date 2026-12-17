import * as T from 'three/webgpu'
import { cameraPosition, materialColor, mix, normalMap, normalWorld, positionLocal, positionView, positionWorld, smoothstep, texture, uniform, uv, vec3, vertexColor } from 'three/tsl'
import type { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import type { Tier } from '../sim/view.ts'
import { assetUrl } from '../assetUrl.ts'

const finishes = {
  oak:    {metal:0, edge:0xd6a875},
  navy:   {metal:.37, edge:0xa9a697},
  brass:  {metal:.84, edge:0xffdf95},
  cast:   {metal:.76, edge:0x969893},
  enamel: {metal:.09, edge:0xcebf9d},
  trim:   {metal:.74, edge:0xf4cf8c},
}
type Finish = keyof typeof finishes

// The preview and streamed cloth share the same two wind graphs. Decode the
// Meshopt leaf transform before applying the bend in bind metres.
function windGraph(hanging:boolean){
  const phase=uniform(0).onObjectUpdate(({object})=>{
    const p=object!.parent!.position
    return p.z*.39+p.y*1.3+p.x
  })
  const flow=uniform(new T.Vector2()).onObjectUpdate(({object})=>object!.userData.wind)
  const scale=uniform(new T.Vector3()).onObjectUpdate(({object})=>object!.scale)
  const offset=uniform(new T.Vector3()).onObjectUpdate(({object})=>object!.position)
  const p=positionLocal.mul(scale).add(offset)
  const wind=flow.x.mul(4.4).add(phase).add(flow.x.mul(2).add(phase).sin().mul(.42))
  const gust=phase.add(flow.x).cos().mul(.2).add(.8).add(flow.y.mul(.026))
  const d=hanging?p.y.negate():p.x
  const a=wind.sub(d.mul(2.8)).add(hanging?p.x.mul(.75):p.y.mul(.38))
  const lift=d.mul(gust).mul(hanging?.095:.16)
  const wave=vec3(hanging?a.mul(.5).sin().mul(.42):0,a.cos().mul(.39),a.sin().add(a.mul(2.1).sin().mul(.24)))
  return positionLocal.add(wave.mul(lift).div(scale))
}
export const banners=windGraph(true),pennants=windGraph(false)

function paint(name:Finish, albedo:T.Texture, relief:T.Texture, masks:T.Texture, detail:boolean) {
  const m = new T.MeshStandardNodeMaterial({vertexColors:true})
  const {metal,edge} = finishes[name]
  const mask = texture(masks,uv(1)), base = texture(albedo,uv()).rgb, response = texture(relief,uv())
  // Keep the shader identical across finishes with the same sampling path.
  const wear = mask.g.mul(uniform(name==='enamel' ? .09 : .29)), soil = mask.b.mul(mask.r.oneMinus().mul(.36).add(.19)).mul(uniform(name==='enamel'?.32:1))
  const burnished = mix(base,uniform(new T.Color(edge)),wear)
  m.colorNode = burnished.mul(materialColor.rgb).mul(soil.oneMinus()).mul(mask.r.mul(.45).add(.55))
  m.aoNode = mask.r
  m.metalnessNode = wear.mul(.12).add(uniform(metal)).mul(soil.oneMinus())
  m.roughnessNode = response.b.add(soil.mul(.34)).sub(wear.mul(.21)).clamp(.24,.9)
  let xy = response.rg.mul(2).sub(1)
  if (detail && name!=='trim' && name!=='enamel') {
    const fine = texture(relief,uv().mul(3.73)).rg.mul(2).sub(1)
    const close = smoothstep(3,9,positionView.length()).oneMinus()
    xy = xy.add(fine.mul(close).mul(.32))
  }
  const z = xy.dot(xy).oneMinus().max(.05).sqrt()
  m.normalNode = normalMap(vec3(xy,z).mul(.5).add(.5))
  return m
}

function glazing() {
  // The cabin behind the pane is real geometry. Keep the straight-on view
  // clear and let the scene environment and sky take over at grazing angles.
  const m = new T.MeshStandardNodeMaterial({transparent:true,depthWrite:false,roughness:.16,metalness:.7,color:0x76c8d9})
  const eye = cameraPosition.sub(positionWorld).normalize()
  const grazing = normalWorld.dot(eye).abs().oneMinus().pow(2)
  const reflected = eye.negate().reflect(normalWorld)
  const sky = mix(vec3(.075,.18,.23),vec3(.55,.86,1),smoothstep(-.3,.5,reflected.y))
  m.opacityNode = grazing.mul(.91).add(.15).min(.92)
  m.emissiveNode = sky.mul(grazing.mul(.63).add(.22))
  return m
}

// Owned once by the outdoor shelf, independently of disposable GLB levels.
export class DeckLibrary {
  private readonly maps = new Map<string,T.Texture>()
  readonly paints = new Map<string,T.MeshStandardNodeMaterial>()
  private disposed = false

  // The borrower owns the material and its GLB owns the unique UV1 mask.
  masked(source:T.MeshStandardMaterial) {
    const key=source.name.split('@')[1] as Finish
    const base=this.maps.get(key)
    if(!base)return
    const material=paint(key,base,this.maps.get(`${key}-relief`)!,source.aoMap!,false)
    material.name=source.name
    return material
  }

  async load(loader:KTX2Loader, tier:Tier) {
    const load = async (name:string) => {
      const map = await loader.loadAsync(assetUrl(`deck/${name}.ktx2`))
      if (this.disposed) { map.dispose(); return }
      this.maps.set(name,map)
      if (name!=='joinery') map.wrapS=map.wrapT=T.RepeatWrapping
      map.anisotropy=tier==='low'?2:4
    }
    const layers = Object.keys(finishes) as Finish[]
    await Promise.all([load('joinery'),...layers.flatMap(k=>[load(k),load(`${k}-relief`)])])
    if (this.disposed) return
    const mask=this.maps.get('joinery')!
    for(const key of layers){
      const albedo=this.maps.get(key)!, relief=this.maps.get(`${key}-relief`)!
      this.paints.set(`study_${key}`,paint(key,albedo,relief,mask,tier!=='low'))
    }
    this.paints.set('study_pane',glazing())
    const cabin = new T.MeshStandardNodeMaterial({vertexColors:true,roughness:.62})
    const timber = texture(this.maps.get('oak')!,uv()).rgb
    cabin.colorNode=timber
    cabin.emissiveNode=timber.mul(vertexColor().rgb).mul(vec3(.72,.63,.56))
    this.paints.set('study_cabin',cabin)
    const lamp = new T.MeshStandardNodeMaterial({color:0xc46b27,roughness:.46})
    lamp.emissiveNode=vertexColor().rgb.mul(vec3(2.6,1.06,.24))
    this.paints.set('study_lamp',lamp)
    const jewel=lamp.clone()
    jewel.emissiveNode=vertexColor().rgb.mul(vec3(.98,.91,1.24))
    this.paints.set('study_jewel',jewel)
    const lacquer=new T.MeshStandardNodeMaterial({vertexColors:true,roughness:.39,metalness:.23})
    // The coloured enamel and canvas use the neutral intensity of the brushed
    // sheet. Their pigment is authored per piece, not a second set of tiles.
    const grain=texture(this.maps.get('brass')!,uv()).r.mul(1.5)
    lacquer.colorNode=materialColor.rgb.mul(grain).mul(texture(mask,uv(1)).r.mul(.4).add(.6))
    this.paints.set('study_lacquer',lacquer)
    for(const [name,wind] of [['study_standard',banners],['study_pennant',pennants]] as const){
      const flag=lacquer.clone()
      flag.positionNode=wind;flag.flatShading=true;flag.metalness=0;flag.roughness=.82
      this.paints.set(name,flag)
    }
    for (const [name,m] of this.paints) m.name=name
  }

  // Compile against real UV and vertex layouts even if the camera culls the
  // fittings. Distant ships use the same paints without receiving CSM shadows.
  programs(kit:T.Object3D,tier:Tier) {
    const samples=new T.Group(), seen=new Set<string>()
    kit.traverse(o=>{
      if(!(o instanceof T.Mesh)||seen.has(o.material.name))return
      const paint=this.paints.get(o.material.name)
      if(!paint)return
      seen.add(paint.name)
      for(const receiveShadow of tier==='low'?[false]:[true,false]){
        const sample=new T.Mesh(o.geometry,paint)
        if(paint.positionNode)sample.userData.wind=new T.Vector2()
        sample.receiveShadow=receiveShadow;sample.frustumCulled=false
        samples.add(sample)
      }
    })
    return samples
  }

  dispose() {
    this.disposed=true
    for (const t of this.maps.values()) t.dispose()
    for (const m of this.paints.values()) m.dispose()
    this.maps.clear();this.paints.clear()
  }
}
