import type { Tier } from './sim/view.ts'

// A mouse can be primary on a tablet. Desktop-mode iPadOS reports Macintosh.
export function renderBudget(backend:'WebGPU'|'WebGL 2',eco:boolean,device:Pick<Navigator,'userAgent'|'maxTouchPoints'>,primaryCoarse:boolean){
  const {userAgent,maxTouchPoints}=device
  const mobile=primaryCoarse || (maxTouchPoints>0 && /Android|iPhone|iPad|iPod/i.test(userAgent))
    || (maxTouchPoints>1 && /Macintosh/i.test(userAgent))
  const tier:Tier=eco?'low':mobile||backend==='WebGL 2'?'medium':'high'
  const high=tier==='high'
  return {
    tier, mobile,
    islandDetail:mobile||eco?1:0,
    shadowSize:mobile?(eco?512:768):high?1536:eco?512:1024,
    cascades:mobile?1:high?3:2,
    clouds:mobile
      ?eco?{slices:3,cells:7,cards:10}:{slices:4,cells:10,cards:14}
      :high?{slices:9,cells:19,cards:32}:{slices:6,cells:13,cards:20},
    pixelRatio(dpr:number,width:number,height:number){
      if(!mobile)return Math.min(dpr,1.5)
      return Math.min(dpr,eco?1:1.25,Math.sqrt((eco?500_000:800_000)/(width*height)))
    },
  }
}

export type RenderBudget=ReturnType<typeof renderBudget>
