import { PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu'
import { Sky } from './sky'
import { Cinema } from './cinema'
import { Physics } from './physics'
import { Stream } from './stream'
import { Voyage } from './sim/voyage'
import type { GameView } from './sim/view'
import { renderBudget } from './render-budget'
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
import { advanceFrame } from './runtime'

// Measure the full game, including uploads, combat, animation and all passes.
// Resist single-frame stalls and scale only the scene within the canvas budget.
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
  hud({progress:10,status:'初始化图形引擎'})
  const renderer=new WebGPURenderer({canvas,alpha:false,forceWebGL:!navigator.gpu||location.hash==='#webgl2'})
  await renderer.init()
  const backend='isWebGPUBackend' in renderer.backend?'WebGPU':'WebGL 2'
  const budget=renderBudget(backend,location.hash==='#eco',navigator.maxTouchPoints,matchMedia('(any-pointer: coarse)').matches)
  const {tier}=budget
  const scene=new Scene(),camera=new PerspectiveCamera(42,1,.25,3300)
  const study=new URLSearchParams(location.search).get('study')==='starfall'
  const restored=study?undefined:loadCampaign()
  const sim=new Voyage(Physics.create(),restored),game:GameView=sim
  if(study)sim.inspect()
  let preview=!study,previewTime=0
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
    renderer.setPixelRatio(budget.pixelRatio(window.devicePixelRatio,width,height))
    renderer.setSize(width,height,false);plot.resize(width,height)
    rig.view(.05,width,height,preview,previewTime)
  }
  resize();hud({progress:20,status:'准备光照与渲染管线'})
  const cinema=await Cinema.create(renderer,scene,camera,budget)
  const probe=loadProbe(cinema)
  const sound=new Soundscape()
  const stream=new Stream(renderer,scene,budget,cinema,sound,(inside,outside)=>sim.ready(inside,outside))
  const effects=new Effects(scene,tier)
  combat=cue=>{
    sound.combat(cue);rig.combat(cue);plot.combat(cue)
    if(!game.inHold)effects.combat(cue)
  }
  const contact=new Contact()
  let clouds=false,models=0,total=0
  function progress(){
    const tasks=[]
    if(!clouds)tasks.push('生成云海')
    if(models<total)tasks.push(`载入${game.ui.study?'遗迹':'舰队'}模型 ${models}/${total}`)
    hud({status:tasks.join(' · ')||'预热着色器',progress:Math.round(30+55*(models+Number(clouds))/(total+1))})
  }
  const [sky]=await Promise.all([
    Sky.create(scene,budget).then(s=>{clouds=true;progress();return s}),
    stream.initial(game.ui.study,(count,n)=>{models=count;total=n;progress()}),
  ]).catch(error=>{
    sound.dispose();pilot.dispose();stream.dispose();contact.dispose();effects.dispose();cinema.dispose();sim.physics.dispose();void renderer.dispose()
    throw error
  })
  let muted=false
  function toggleSound(){muted=!muted;sound.setMuted(muted);hud({muted})}
  function audioKey(e:KeyboardEvent){if(e.code==='KeyM'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey)toggleSound()}
  window.addEventListener('keydown',audioKey)
  const meter=performancePanel(canvas,renderer)
  let raf=0,last=performance.now(),dead=false,dirty=true
  const refresh=()=>{if(!preview)hud({stats:snapshot(game)})}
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
    dirty=false
    const reduced=rig.motion.matches
    previewTime=advanceFrame(pilot,preview,reduced,previewTime,dt)
    const environmentTime=previewTime+game.run.clock
    rig.view(dt,width,height,preview,previewTime)
    sound.update(game,camera,dt)
    stream.update(game,dt,rig.near,environmentTime,preview&&reduced)
    contact.update(game.inHold?stream.hold!.scene:scene,game)
    effects.update(game,stream.kit)
    if(game.inHold)cinema.draw(stream.hold!.scene,0,0)
    else {
      if(sky.update(environmentTime,camera,game.region.storm,game.region.poison)&&!preview)sound.thunder()
      cinema.draw(scene,game.region.storm,game.region.poison,game.region.active.get('iris')?.pos)
    }
  }
  function tick(now:number){
    if(dead)return
    const dt=Math.min(.08,Math.max(0,(now-last)/1000));last=now
    try{
      if(preview||!game.stopped||dirty){
        render(dt)
        if(!preview&&!game.ui.study){plot.draw(game.run.clock);instruments(game)}
        meter.sample(now,game.mode)
      }else{meter.pause();sound.update(game,camera,0)}
      probe(now,!preview&&game.stopped)
      raf=requestAnimationFrame(tick)
    }catch(e){stop(e)}
  }
  // Present the completed downloads before the synchronous first draw.
  await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
  // Wait once, not on subsequent frames: WebGPU can return from its first
  // draw long before the initial shaders are compiled and playable.
  try{
    render(0)
    hud({progress:95,status:'完成首帧渲染'})
    if('device' in renderer.backend){
      const device=renderer.backend.device as {queue:{onSubmittedWorkDone:()=>Promise<void>}}|undefined
      await device?.queue.onSubmittedWorkDone()
    }
  }catch(error){stop(error)}
  function launch(){
    pilot.connect();preview=false;dirty=true;last=performance.now()
    hud({launch:undefined,stats:snapshot(game)})
  }
  last=performance.now();tick(last)
  if(!dead){
    if(!study)pilot.campaign=autosave(sim,!!restored)
    observer.observe(canvas)
    if(!preview)pilot.connect()
    hud({status:'',progress:100,launch:preview?launch:undefined,stats:snapshot(game),pilot,tier,backend,muted,toggleSound})
    // Let the title paint before submitting the four distant-ship pipelines.
    // Keep them together so an immediate launch doesn't race a serial queue.
    if(preview)requestAnimationFrame(()=>requestAnimationFrame(()=>{if(!dead)stream.prepareGun(game)}))
  }
  return ()=>{
    dead=true;clearInterval(interval);cancelAnimationFrame(raf);observer.disconnect();pilot.dispose();meter.dispose()
    window.removeEventListener('keydown',audioKey);sound.dispose()
    sim.physics.dispose();contact.dispose();stream.dispose();effects.dispose();sky.dispose();cinema.dispose();void renderer.dispose()
  }
}
