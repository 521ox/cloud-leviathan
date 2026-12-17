// Periodic bind-space relief. Keep conventional XYZ normals in the GLB so
// even the first frame uses the same skin, before optional deck streaming.
import sharp from 'sharp'
import { join } from 'node:path'
import { TextureInfo } from '@gltf-transform/core'
import { Triangle, Vector3 } from 'three'

const { abs, sin, cos, exp, round, hypot, PI } = Math
const tau = 2*PI
const cycle = x => x-round(x)
const clamp = x => Math.min(1,Math.max(0,x))
const ridge = x => exp(-x*x)

// Reapply patina.py's metre projection to the surviving triangle. UV1 can
// borrow one incident chart, but its span says nothing about UV0's scale.
export function projectHide(name, pos, original, indices, tile) {
  const layer=name.split('@')[1]
  if(layer!=='scales' && layer!=='bone')return
  const repeat=layer==='scales'?6.8:2
  const face=new Triangle(), corners=[face.a,face.b,face.c], normal=new Vector3()
  const snap=x=>round(x*8192)/8192
  for(let i=0;i<indices.length;i+=3){
    for(let k=0;k<3;k++)corners[k].fromArray(pos,3*indices[i+k])
    // Royal antlers alone use longitudinal U instead of either box axis.
    // Keep their original growth rings and unwrap V across the two-tile seam.
    if(layer==='bone' && corners.every(({x,z},k)=>{
      const u=original[2*indices[i+k]]
      return abs(u-x/repeat)>.0001 && abs(u+z/repeat)>.0001
    })){
      const start=original[2*indices[i]+1]
      for(let k=0;k<3;k++){
        const j=2*indices[i+k], v=original[j+1]
        tile[2*(i+k)]=original[j]
        tile[2*(i+k)+1]=v-2*round((v-start)/2)
      }
      continue
    }
    face.getNormal(normal)
    const x=abs(normal.x), y=abs(normal.y), z=abs(normal.z)
    const side=x>=y && x>=z, top=!side && y>z
    for(let k=0;k<3;k++){
      const p=corners[k]
      tile[2*(i+k)]=snap((side?-p.z:p.x)/repeat)
      tile[2*(i+k)+1]=snap(1+(top?p.z:-p.y)/repeat)
    }
  }
}

function sample(layer,u,v) {
  const warp = sin(tau*(u*3+v*2))*.52+sin(tau*(u*7-v*5))*.19
  const pore = sin(tau*(u*85+v*31)+warp*8)*cos(tau*(v*103-u*16)+warp*4)
  const grain = sin(tau*(u*37+v*53)+warp*6)*sin(tau*(u*64-v*71))
  if (layer==='scales') {
    // Overlapping rows of scutes, a dark occlusion line under the raised
    // enamel lip and a fan of fine striations running down each plate.
    const y = v*6+warp*.13, x = u*5+.09*sin(tau*v*3)
    const row = Math.floor(y), dx = cycle(x+row*.5)
    const d = cycle(y-.64+1.6*dx*dx)
    const line = ridge(d*11), lip = ridge((d+.13)*11)
    const fan = cos(44*dx+sin(tau*2*y+warp))*.034
    const glint = .14*sin(tau*(u*2-v)+warp)+.08*cos(tau*(v*4+u))
    const tone = 1+glint+fan+.05*pore-.66*line+.42*lip
    return [53*tone,111*tone,127*tone,1.8*lip-2.8*line+.09*grain+.13*pore+fan*4]
  }
  if (layer==='bone') {
    const x = u*3+.12*sin(tau*u)+.074*sin(tau*v*3)+warp*.065+.01*grain
    const y = v+.009*sin(tau*u*2)+.004*warp
    const age = .72+.25*cos(tau*(u+v*3))+.11*grain
    const ring = ridge(cycle(x)*13)*age, rim = ridge(cycle(x+.07)*18)*age
    const flute = sin(tau*y*15+warp)+.67*cos(tau*y*29)+.54*sin(tau*y*73+warp*2)
    const split = cycle(y*47+.24*sin(tau*17*v)+.025*grain)
    const check = ridge(14*split)*clamp(2*cos(tau*(u*2+v*5))+warp-.55+sin(tau*v*41))
    const tone = .91+.06*flute-.27*ring+.19*rim-.32*check+.055*pore+.045*grain+.044*warp
    return [229*tone,199*tone-18*ring,154*tone-29*ring,.18*flute-.58*ring+.29*rim-.42*check+.08*pore]
  }
  if (layer==='muscle') {
    const x = u+.036*warp+.027*sin(tau*v*2)
    const cord = ridge(cycle(7*x)*6), fibre = cos(tau*52*x+warp*3)
    const vein = ridge(cycle(v*3+u+warp*.35)*23)
    const tone = .88+.18*warp+.14*fibre+.09*pore+.3*cord-.48*vein
    return [188*tone,43*tone+17*cord,64*tone+23*vein,.56*cord+.16*fibre+.37*vein+.09*pore]
  }
  if (layer==='dial') {
    const radius=hypot(u-.5,v-.5), lip=ridge(230*(radius-.465))
    const tone=.98+.024*pore+.026*grain-.65*lip
    return [242*tone,221*tone,172*tone,.034*grain+.08*lip]
  }
  const brush = cos(tau*v*94+warp*7)*sin(tau*(u*11+v*4))
  const value = 226+15*grain+23*brush+11*pore+11*warp
  return [value,value,value,.08*grain+.13*brush+.07*pore]
}

// Match the 25 raised calibration marks and the red sector of the physical
// instrument. Use hand-drawn paths so the bake needs no workstation fonts.
function dial(n) {
  const digits=['M0 -14 Q-10 -14 -10 0 T0 14 Q10 14 10 0 T0 -14','M-7 -8 L1 -14 V14 M-7 14 H9',
    'M-10 -7 C-7 -20 17 -15 7 -2 L-10 14 H10','M-10 -13 H9 L-3 -1 C16 -3 11 20 -10 12',
    'M5 14 V-14 L-11 6 H10','M9 -13 H-8 L-10 0 C8 -12 20 15 -2 14 L-10 11',
    'M6 -14 Q-11 -12 -9 6 C-8 19 12 17 9 4 Q6 -5 -9 2']
  let marks=''
  for(let i=0;i<7;i++){
    const a=i*2/3-2
    marks+=`<path transform="translate(${121*sin(a)} ${-121*cos(a)})" d="${digits[i]}"/>`
  }
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="-256 -256 512 512">
    <g fill="none" stroke="#262127" stroke-width="5" stroke-linejoin="round">${marks}
      <circle r="51" stroke-width="3"/><circle r="65" stroke-width="2"/>
      <path d="M-150 130 H-68 L0 182 68 130 H150 M-107 147 H-74 L0 202 74 147 H107 M-55 121 H55 M-42 103 H42"/>
      <path stroke="#a32516" stroke-width="11" d="M229 -16 A230 230 0 0 1 210 95"/>
    </g></svg>`)
}

function tile(layer,n) {
  const rgb=Buffer.alloc(n*n*3), normal=Buffer.alloc(n*n*3), h=new Float32Array(n*n)
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=y*n+x, p=sample(layer,(x+.5)/n,(y+.5)/n)
    for(let c=0;c<3;c++)rgb[3*i+c]=round(255*clamp(p[c]/255))
    h[i]=p[3]
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=y*n+x, dx=h[y*n+(x+n-1)%n]-h[y*n+(x+1)%n], dy=h[(y+1)%n*n+x]-h[(y+n-1)%n*n+x]
    const z=127.5/hypot(dx,dy,1)
    normal[3*i]=round(127.5+dx*z);normal[3*i+1]=round(127.5+dy*z);normal[3*i+2]=round(127.5+z)
  }
  const maps=[rgb,normal].map(data=>sharp(data,{raw:{width:n,height:n,channels:3}}))
  if(layer==='dial')maps[0].composite([{input:dial(n)}])
  return maps
}

const metals = {brass:[.92,.51,.16],cast:[.13,.15,.18],navy:[.042,.091,.14],trim:[.52,.34,.15]}

export function skinBinder(doc,rawDir,dir,lod,encode,packChannels) {
  const maps=new Map()
  async function map(name,image,slot,repeat=false){
    const bytes=await encode(dir,image,slot,false,repeat)
    maps.set(name,doc.createTexture(name).setImage(bytes).setMimeType('image/ktx2'))
  }
  return async material=>{
    const [atlas,finish]=material.getName().split('@')
    const metal=metals[finish], layer=metal?'grain':finish
    const mask=['core','machinery','bulkhead','harness'].includes(atlas)
    if(!maps.has(layer)){
      const size=lod===2?128:layer==='grain'?256:512
      const [color,normal]=tile(layer,size)
      await map(layer,color,'albedo',true)
      await map(layer+'-normal',normal,'normal',true)
    }
    if(!maps.has(atlas)){
      const channels=mask?['ao','wear','soil']:['ao','roughness','metallic']
      const image=await packChannels(k=>join(rawDir,`${atlas}_${k}.png`),[512,256,96][lod],channels)
      await map(atlas,image,'orm')
    }
    if(mask&&!maps.has('preview')){
      await map('preview',sharp({create:{width:4,height:4,channels:3,background:'#ffffff'}}),'orm')
    }
    material.setBaseColorTexture(maps.get(layer)).setNormalTexture(maps.get(layer+'-normal'))
      .setOcclusionTexture(maps.get(atlas)).setOcclusionStrength(.68)
      .setMetallicRoughnessTexture(maps.get(mask?'preview':atlas))
      .setBaseColorFactor(metal ? [...metal,1] : [1,1,1,1]).setMetallicFactor(metal ? .72 : mask ? .13 : 1)
      .setRoughnessFactor(metal ? .42 : mask ? .51 : layer==='muscle' ? .69 : .92)
    for(const info of [material.getOcclusionTextureInfo(),material.getMetallicRoughnessTextureInfo()]){
      info.setTexCoord(1).setWrapS(TextureInfo.WrapMode.CLAMP_TO_EDGE).setWrapT(TextureInfo.WrapMode.CLAMP_TO_EDGE)
    }
    if(layer==='muscle')material.setName(atlas)
  }
}
