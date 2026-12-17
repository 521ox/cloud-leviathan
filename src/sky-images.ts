export function sequence(seed: number) {
  return () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0)/4294967296
}

// Multi-scale condensations: scatter small illuminated lobes along the edges
// of the larger updrafts, then refract their outlines through the noise field.
export function thunderhead(ctx:CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D, noise:Uint8Array, seed:number) {
  const {width:w,height:h}=ctx.canvas, random=sequence(seed)
  ctx.scale(w/512,w/512)
  function plume(x:number,y:number,r:number,depth:number) {
    const grad=ctx.createRadialGradient(x-r*.38,y-r*.63,0,x,y,r)
    const light=Math.max(.04,1-y/230)
    grad.addColorStop(0,`rgba(255,247,214,${light})`)
    grad.addColorStop(.61,`rgba(255,201,159,${light*.78})`)
    grad.addColorStop(.86,'rgba(150,135,161,.35)')
    grad.addColorStop(1,'rgba(120,130,164,0)')
    ctx.fillStyle=grad
    ctx.fillRect(x-r,y-r,r*2,r*2)
    if(depth) for(let i=0;i<5;i++) {
      const a=random()*Math.PI*1.35-3.7
      plume(x+Math.cos(a)*r*.57,y+Math.sin(a)*r*.54,r*(.26+random()*.29),depth-1)
    }
  }
  for(let i=0;i<27;i++) {
    const x=65+random()*382, r=21+random()*39
    plume(x,190-Math.sin((x-65)*.0082)*random()*101,r,3)
  }
  const src=ctx.getImageData(0,0,w,h).data, image=ctx.createImageData(w,h)
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const i=(x+y*w)*4, j=((x*3%w)+(y*3%w)*w)*4
    const a=x+Math.round((noise[i+2]+noise[j+2]*.34-171)*w/2700)
    const b=y+Math.round((noise[i+3]+noise[j+3]*.34-171)*w/2700)
    const p=(a+b*w)*4
    for(let c=0;c<4;c++) image.data[i+c]=src[p+c]
    image.data[i+3]*=Math.min(1,x*9/w,(w-x)*9/w,y*7/h,(h-y)*4/h)
  }
  return image
}
