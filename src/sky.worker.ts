import { sequence, thunderhead } from './sky-images'

// A periodic cloud relief. Bake the sunward horizon at several length scales,
// so illumination wraps around a billow but the next ridge can still eclipse it.
function relief(size: number) {
  const random=sequence(249), mask=size-1, area=size*size
  const field=new Float32Array(area), heights=new Float32Array(area)
  const wrap=(x:number,y:number)=>(x&mask)+(y&mask)*size
  const cubic=(x:number)=>x*x*(3-2*x)
  for(let n=4;n<=size/2;n*=2) {
    const lattice=Float32Array.from({length:n*n},()=>random()-.5)
    const at=(x:number,y:number)=>lattice[(x&(n-1))+(y&(n-1))*n]
    const amplitude=(4/n)**.73
    for(let j=0;j<size;j++) {
      const y=j*n/size, b=y|0, fy=cubic(y-b)
      for(let i=0;i<size;i++) {
        const x=i*n/size, a=x|0, fx=cubic(x-a)
        field[j*size+i]+=((at(a,b)*(1-fx)+at(a+1,b)*fx)*(1-fy)+
          (at(a,b+1)*(1-fx)+at(a+1,b+1)*fx)*fy)*amplitude
      }
    }
  }
  for(let k=0;k<850;k++) {
    const cx=random()*size, cy=random()*size, r=size*(.012+.084*random()**3)
    const peak=.16+.46*random()+r/size*3
    for(let j=Math.floor(cy-r);j<cy+r;j++) for(let i=Math.floor(cx-r);i<cx+r;i++) {
      const d=1-((i-cx)**2+(j-cy)**2)/(r*r)
      const ix=wrap(i,j)
      if(d>0) heights[ix]=Math.max(heights[ix],peak*(1.45*Math.sqrt(d)-.45))
    }
  }
  const data=new Uint8Array(area*4), surface=new Float32Array(area)
  const byte=(x:number)=>Math.min(255,Math.max(0,x*255))
  for(let j=0;j<size;j++) for(let i=0;i<size;i++) {
    const p=j*size+i, f=field[p], g=field[wrap(i+71,j-59)]
    const x=i+f*size*.069,y=j+g*size*.069,a=Math.floor(x),b=Math.floor(y)
    const h=(u:number)=>heights[wrap(a,u)]*(1-x+a)+heights[wrap(a+1,u)]*(x-a)
    surface[p]=.24+.57*(h(b)*(1-y+b)+h(b+1)*(y-b))+.39*f+.18*field[wrap(i*4,j*4)]
  }
  for(let j=0;j<size;j++) for(let i=0;i<size;i++) {
    const p=j*size+i,h=surface[p]
    let occlusion=0
    for(let s=1;s<size*.19;s=s*1.45+1) {
      const rise=surface[wrap(i-Math.round(s),j+Math.round(s))]-h
      occlusion=Math.max(occlusion,(rise-s*2.7/size)/(.13+2*s/size))
    }
    const slope=(surface[wrap(i+2,j-2)]-surface[wrap(i-2,j+2)])*size/70
    data[p*4]=byte(h)
    data[p*4+1]=byte(.24+h*.66+.21*Math.tanh(slope)-.54*occlusion)
    data[p*4+2]=byte(.5+field[p]*.82)
    data[p*4+3]=byte(.5+field[wrap(i+71,j-59)]*.82)
  }
  return data
}

function fade(value:number) {
  const t=Math.min(1,value/.14)
  return t*t*(3-2*t)
}

// Project a branching cluster of condensations into a depth field, then trace
// towards the light through that field. Keep coverage separate from lighting.
function cumulus(n:number,noise:Uint8Array) {
  const random=sequence(861)
  const depth=new Float32Array(n*n), pixels=new Uint8Array(n*n*4)
  function puff(x:number,y:number,z:number,r:number,level:number) {
    for(let j=Math.max(0,Math.floor(y-r));j<Math.min(n,y+r);j++) {
      for(let i=Math.max(0,Math.floor(x-r));i<Math.min(n,x+r);i++) {
        const d=r*r-(x-i)**2-(y-j)**2
        if(d>0) depth[i+j*n]=Math.max(depth[i+j*n],z+Math.sqrt(d))
      }
    }
    if(level) for(let i=0;i<8;i++) {
      const a=random()*6.28, b=random()*1.3
      puff(x+Math.cos(a)*r*Math.cos(b)*.81,y+Math.sin(a)*r*Math.cos(b)*.81,
        z+Math.sin(b)*r*.72,r*(.21+.29*random()),level-1)
    }
  }
  for(let i=0;i<9;i++) puff(n*(.25+random()*.5),n*(.32+random()*.31),0,n*(.11+random()*.115),3)
  const field=new Float32Array(n*n)
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const k=x+y*n, t=(x*4%n)+(y*4%n)*n
    const u=x+Math.round(n*(noise[4*k+2]+.25*noise[t*4+2]-160)*.00043)
    const v=y+Math.round(n*(noise[4*k+3]+.25*noise[t*4+3]-160)*.00043)
    field[k]=(depth[u+v*n]||0)/n
  }
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const k=x+y*n,h=field[k]
    if(h<=0) continue
    let shadow=0
    for(let d=2;d<n*.45;d=d*1.48+1) {
      const a=x-Math.round(d*.53),b=y+Math.round(d)
      if(a>=0&&b<n) shadow=Math.max(shadow,(field[a+b*n]-h+d*.13/n)/(.05+.26*d/n))
    }
    const light=Math.max(0,Math.min(1,.37+.79*y/n-.41*shadow+.12*noise[4*k+1]/255))
    pixels[4*k]=255*light
    pixels[4*k+3]=255*fade(h)*fade(Math.min(x,y,n-x,n-y)/n)
  }
  return pixels
}

function bake(size:number) {
  const noise=relief(size), pixels=cumulus(size,noise)
  const cards=[821,86].map(seed=>{
    const ctx=typeof OffscreenCanvas==='undefined'?null:new OffscreenCanvas(size,size/2).getContext('2d')
    return {seed,image:ctx?thunderhead(ctx,noise,seed):null}
  })
  return {size,noise,pixels,cards}
}

export type SkyImages=ReturnType<typeof bake>

self.onmessage=({data}:MessageEvent<number>)=>{
  const images=bake(data)
  const transfer:Transferable[]=[images.noise.buffer,images.pixels.buffer]
  for(const {image} of images.cards) if(image) transfer.push(image.data.buffer)
  self.postMessage(images,{transfer})
}
