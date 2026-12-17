import type { WebGPURenderer } from 'three/webgpu'

// The renderer uses a custom RAF loop. Reset once for the whole displayed
// frame so geometry passes, shadow cascades and post-processing all count.
export function performancePanel(canvas:HTMLCanvasElement,renderer:WebGPURenderer){
  const node=document.createElement('aside')
  node.id='perf'
  node.setAttribute('aria-label','渲染性能')
  node.hidden=new URLSearchParams(location.search).get('perf')!=='1'
  canvas.parentElement!.append(node)
  renderer.info.autoReset=false
  const number=new Intl.NumberFormat('en-US')
  let start=0,frames=0,scene=''
  function toggle(e:KeyboardEvent){
    if(e.code!=='F3'||e.repeat)return
    e.preventDefault();node.hidden=!node.hidden;start=0
  }
  window.addEventListener('keydown',toggle)
  return {
    sample(now:number,mode:string){
      if(node.hidden)return
      if(!start||scene!==mode){
        scene=mode;start=now;frames=0;node.textContent='FPS —   Draw Calls —   Triangles —'
        return
      }
      frames++
      if(now-start<500)return
      const fps=frames*1000/(now-start)
      const {drawCalls,triangles}=renderer.info.render
      node.textContent=`FPS ${fps.toFixed(1)}   Draw Calls ${drawCalls}   Triangles ${number.format(triangles)}`
      console.info('[perf]',scene,node.textContent)
      start=now;frames=0
    },
    pause(){if(start){start=0;node.textContent='渲染已暂停'}},
    dispose(){window.removeEventListener('keydown',toggle);node.remove()},
  }
}
