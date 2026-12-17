import { PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu'
import { Sky } from './sky'
import { Cinema } from './cinema'
import { Physics } from './physics'
import { Stream } from './stream'
import { Voyage } from './sim/voyage'
import type { Tier, GameView } from './sim/view'
import { CameraRig } from './camera'
import { Controls } from './pilot'
import { Plotter } from './plotter'
import { Effects } from './fleet'
import { hud, instruments, snapshot } from './hud'
import { Contact } from './contact'
import { performancePanel } from './performance'
import { Soundscape } from './audio'
import type { CombatCue } from './feedback'
import { autosave, loadCampaign } from './autosave'

// Measure the full game, including uploads, combat, animation and all passes.
// Resist single-frame stalls and leave the HUD and canvas DPR at native scale.
function loadProbe(cinema:Cinema){
  let start=0,frames=0,slow=0,fast=0,scale=1
  return (now:number,paused:boolean)=>{
    if(paused||!start){start=paused?0:now;frames=slow=fast=0;return}
    frames++
    if(now-start<1000)return
    const fps=1000*frames/(now-start)
    start=now;frames=0
    slow=fps<54?slow+1:0
    fast=fps>68?fast+1:0
    if((slow>=2&&scale>.75)||(fast>=4&&scale<1)){
      scale+=slow?-.125:.125;slow=fast=0
      cinema.setScale(scale)
    }
  }
}

export async function boot(canvas:HTMLCanvasElement){
  const renderer=new WebGPURenderer({canvas,alpha:false,forceWebGL:!navigator.gpu||location.hash==='#webgl2'})
  await renderer.init()
  const backend='isWebGPUBackend' in renderer.backend?'WebGPU':'WebGL 2'
  const scene=new Scene(),camera=new PerspectiveCamera(42,1,.25,3300)
  const study=new URLSearchParams(location.search).get('study')==='starfall'
  const restored=study?undefined:loadCampaign()
  const sim=new Voyage(Physics.create(),restored),game:GameView=sim
  if(study)sim.inspect()
  const plot=new Plotter(game,camera)
  const rig=new CameraRig(game,camera)
  const pilot=new Controls(game,sim,rig,canvas,plot)
  let combat:((cue:CombatCue)=>void)|undefined
  sim.onEvent=cue=>{
    if(cue.kind==='mode'){rig.enter();pilot.enter()}
    else if(cue.kind!=='notice')combat?.(cue)
  }
  let width=canvas.clientWidth,height=canvas.clientHeight
  function resize(){
    width=canvas.clientWidth;height=canvas.clientHeight
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5))
    renderer.setSize(width,height,false);plot.resize(width,height)
    rig.view(.05,width,height)
  }
  resize();hud({status:'测绘风场与云层'})
  const tier:Tier=location.hash==='#eco'?'low':backend==='WebGPU'?'high':'medium'
  const cinema=await Cinema.create(renderer,scene,camera,tier)
  const probe=loadProbe(cinema)
  const sound=new Soundscape()
  const stream=new Stream(renderer,scene,tier,cinema,sound,(inside,outside)=>sim.ready(inside,outside))
  const effects=new Effects(scene,tier)
  combat=cue=>{
    sound.combat(cue);rig.combat(cue);plot.combat(cue)
    if(!game.inHold)effects.combat(cue)
  }
  const contact=new Contact()
  hud({status:game.ui.study?'载入星陨遗迹 · 烘焙材质':'装载破晓号与背甲要塞'})
  const [sky]=await Promise.all([Sky.create(scene,tier==='high'),stream.initial(game.ui.study)]).catch(error=>{
    sound.dispose();pilot.dispose();stream.dispose();contact.dispose();effects.dispose();cinema.dispose();sim.physics.dispose();void renderer.dispose()
    throw error
  })
  let muted=false
  function toggleSound(){muted=!muted;sound.setMuted(muted);hud({muted})}
  function audioKey(e:KeyboardEvent){if(e.code==='KeyM'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey)toggleSound()}
  window.addEventListener('keydown',audioKey)
  const meter=performancePanel(canvas,renderer)
  let raf=0,last=performance.now(),dead=false,dirty=true
  const refresh=()=>hud({stats:snapshot(game)})
  const observer=new ResizeObserver(()=>{resize();dirty=true})
  const interval=window.setInterval(refresh,125)
  const stop=(e:unknown)=>{
    if(dead)return
    console.error('Flight interrupted',e);dead=true;clearInterval(interval);cancelAnimationFrame(raf);meter.dispose()
    window.removeEventListener('keydown',audioKey);sound.dispose()
    hud({failure:true,status:'渲染中断，请尝试兼容模式'})
  }
  renderer.onDeviceLost=stop
  function render(dt:number){
    renderer.info.reset()
    dirty=false;pilot.tick(dt);rig.view(dt,width,height)
    sound.update(game,camera,dt)
    stream.update(game,dt,rig.near)
    contact.update(game.inHold?stream.hold!.scene:scene,game)
    if(game.inHold)cinema.draw(stream.hold!.scene,0,0)
    else {
      effects.update(game,stream.kit)
      if(sky.update(game.run.clock,camera,game.region.storm,game.region.poison))sound.thunder()
      cinema.draw(scene,game.region.storm,game.region.poison,game.region.active.get('iris')?.pos)
    }
  }
  function tick(now:number){
    if(dead)return
    const dt=Math.min(.08,Math.max(0,(now-last)/1000));last=now
    try{
      if(!game.stopped||dirty){
        render(dt)
        if(!game.ui.study){plot.draw(game.run.clock);instruments(game)}
        meter.sample(now,game.mode)
      }else{meter.pause();sound.update(game,camera,0)}
      probe(now,game.stopped)
      raf=requestAnimationFrame(tick)
    }catch(e){stop(e)}
  }
  hud({status:'启动生物机械心脏'})
  // Wait once, not on subsequent frames: WebGPU can return from its first
  // draw long before the initial shaders are compiled and playable.
  if('device' in renderer.backend){
    const device=renderer.backend.device as {queue:{onSubmittedWorkDone:()=>Promise<void>}}|undefined
    try{
      render(0)
      await device?.queue.onSubmittedWorkDone()
    }catch(error){stop(error)}
  }
  last=performance.now();tick(last)
  if(!dead){
    if(!study)pilot.campaign=autosave(sim,!!restored)
    observer.observe(canvas)
    hud({status:'',stats:snapshot(game),pilot,tier,backend,muted,toggleSound})
  }
  return ()=>{
    dead=true;clearInterval(interval);cancelAnimationFrame(raf);observer.disconnect();pilot.dispose();meter.dispose()
    window.removeEventListener('keydown',audioKey);sound.dispose()
    sim.physics.dispose();contact.dispose();stream.dispose();effects.dispose();sky.dispose();cinema.dispose();void renderer.dispose()
  }
}
