import { useEffect, useRef, type PointerEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { Crest, Icon } from './artwork'
import { BlueprintSchematic } from './blueprints'
import { aims, catalogue, parts, stations } from './data/modules'
import type { Command } from './sim/voyage'
import { gunLabel, hud, repairBar, speedReadout, useHud, type Info, type Pilot } from './hud'
import './style.css'
import { VoyageTools } from './atlas'
import { escapeTime } from './data/raid'
import { RaidHud } from './raid-hud'
import { Departure, SoundButton, Title } from './departure'
import './voyage.css'
import { Guidance, highlight } from './guidance'

function Identity(){return <div className="identity"><Crest/><div><h1>云海巨兽</h1><span>LEVIATHAN</span></div></div>}
const chapters=['初航','筑垒','脉动','接舷','追猎','归航']
const tiers={high:'极致',medium:'均衡',low:'流畅'}
const tileNames={turbine:'涡轮',boiler:'锅炉',forge:'炼钢',hook:'钩索',watch:'瞭望',cannon:'重炮',flak:'防空',wall:'护墙'}
const tileRoles={turbine:'动力',boiler:'供能',forge:'工业',hook:'采集',watch:'侦察',cannon:'主炮',flak:'防空',wall:'防护'}

function Readout({s,p}:{s:Info;p:Pilot}){
  return <>
    <header>
      <div className="resources">
        <div title="原矿"><Icon name="ore"/>{s.ore}</div><div title="钢材"><Icon name="steel"/>{s.steel}</div><div title="古代图纸"><Icon name="plan"/>{s.plans}</div>
        <SoundButton/>
        <button title="设置与航行手册" aria-label="设置与航行手册" onClick={()=>p.command('pause')}><Icon name="settings"/></button>
      </div>
    </header>
    {s.raid?<RaidHud s={s}/>:s.mode!=='build'&&<section className="objective">
      <div className="objective-title"><i className="diamond"/>{s.mode==='hold'?'动力舱检修':s.docked?`航程 ${['Ⅰ','Ⅱ','Ⅲ','Ⅳ','Ⅴ','Ⅵ'][s.quest]} · ${chapters[s.quest]}`:s.place}</div>
      {s.mode==='hold'?<div className="faults">
        <strong>故障程度 · 越低越好</strong>
        {stations.map((station,i)=><div key={station.name} aria-current={s.station===i} className={s.faultLevels[i]>=75?'bad':''}>
          {station.name}<span>{s.faultLevels[i]}%</span>
          {s.station===i&&<i className="work" ref={repairBar}/>}
        </div>)}
      </div>:<p>{s.docked?s.objective:s.action==='返回母舰'?'携战利品返回破晓号':'靠近宝箱，搜刮战利品'}</p>}
    </section>}
    {s.docked&&!s.flying&&s.engaged&&s.enemy&&s.mode!=='build'&&s.mode!=='hold'&&<div className="foe"><b>{s.enemy}</b> <span>{s.enemyDist} m</span>
      <div><i style={{width:`${s.enemyHp}%`}}/></div><small>{s.boardReady?'防线已破 · 可接舷':s.weak?`防线已破 · 靠近至 ${s.boardRange} 米`:s.inRange?'已进入射程':'超出主炮射程'}</small>
    </div>}
  </>
}

function Status({s,p}:{s:Info;p:Pilot}){
  return <div className="vitals">
    <div className="ship-name"><strong>破晓号</strong><span><Icon name={s.weather==='晴空'?'sun':'wind'}/>{s.weather}</span></div>
    {([['hull','甲壳',s.hp],['heart','体力',s.stamina],['bolt','动力',s.energy]] as const).map(([icon,label,val])=>
      <div className={`meter ${icon}`} key={icon} title={`${label} ${val}%`}><Icon name={icon}/><span><i style={{transform:`scaleX(${val/100})`}}/></span><b>{val}</b></div>)}
    <div className="speed"><Icon name="wind"/><strong ref={speedReadout}/> m/s <span>{s.weight} t</span>
      <button title="降低步速" onClick={()=>p.speed(-1)}>−</button><div className="gears" aria-label={`${s.gear} 档`}>{[1,2,3].map(n=><i key={n} className={s.gear>=n?'on':''}/>)}</div><button title="提高步速" onClick={()=>p.speed(1)}>+</button>
    </div>
  </div>
}

function Builder({s,p}:{s:Info;p:Pilot}){
  const key=s.slot??s.part,cfg=catalogue[key]
  const needOre=s.ore<cfg.ore,needSteel=s.steel<cfg.steel,needPlans=s.plans<cfg.plans
  const possible=!needOre&&!needSteel&&!needPlans
  return <section className="blueprints panel">
    <div className="section-title">
      <div><h2>要塞蓝图</h2><small>FORTRESS ENGINEERING</small></div>
      <button aria-label="退出建造" onClick={()=>p.command('build')}><Icon name="close"/></button>
    </div>
    <div className="catalogue">{parts.map(k=>{
      const item=catalogue[k],can=s.ore>=item.ore&&s.steel>=item.steel&&s.plans>=item.plans
      return <button key={k} aria-label={item.name} aria-pressed={s.part===k} data-short={!can} onClick={()=>p.module(k)}>
        <Icon name={k}/>
        <span className="tile-text"><b>{item.name}</b><i className="tile-role">{tileRoles[k]}</i></span>
        <span className="short">{tileNames[k]}</span>
      </button>
    })}</div>
    <div className="blueprint-stage">
      <BlueprintSchematic part={key}/>
      <div className="spec-head">
        <b>{s.slot?`已建 · ${cfg.name}`:cfg.name}</b>
        <span className="mass-tag">载重 {cfg.mass} t</span>
      </div>
      <p>{cfg.effect}</p>
      {!s.slot&&<div className="cost">
        <span className={needOre?'lack':''}><Icon name="ore"/>原矿 <b>{cfg.ore}</b></span>
        <span className={needSteel?'lack':''}><Icon name="steel"/>钢材 <b>{cfg.steel}</b></span>
        {cfg.plans>0&&<span className={needPlans?'lack':''}><Icon name="plan"/>图纸 <b>{cfg.plans}</b></span>}
      </div>}
    </div>
    {s.selected<0?<div className="blueprint-prompt"><i className="diamond"/><span>在甲板点选 <b>+</b> 锚点落位，或点编号拆除</span></div>
      :<button className={`primary ${s.slot?'remove':''}`} disabled={!s.slot&&!possible} onClick={()=>p.command(s.slot?'remove':'act')}>
        {s.slot?`拆除 ${cfg.name}（返还 65%）`:!possible?'材料或图纸不足':<><kbd>E</kbd>建造于 {s.selected+1} 号锚点</>}
      </button>}
  </section>
}

function Joystick({p}:{p:Pilot}){
  function send(e:PointerEvent<HTMLDivElement>){
    const el=e.currentTarget
    if(e.type==='pointerdown')el.setPointerCapture(e.pointerId)
    if(!el.hasPointerCapture(e.pointerId))return
    const box=el.getBoundingClientRect(),dx=e.clientX-box.x-box.width/2,dz=e.clientY-box.y-box.height/2
    const scale=Math.max(Math.hypot(dx,dz),box.width*.33)
    el.style.setProperty('--x',`${dx/scale*31}%`);el.style.setProperty('--y',`${dz/scale*31}%`)
    p.stick(dx/scale,dz/scale)
  }
  return <div className="stick" onPointerDown={send} onPointerMove={send} onLostPointerCapture={e=>{e.currentTarget.style.cssText='';p.stick(0,0)}}><i/></div>
}

function Commands({s,p}:{s:Info;p:Pilot}){
  const {mode}=s,walk=mode==='walk',gun=mode==='gun',hold=mode==='hold'
  const hot=highlight(s)
  const button=(action:Command,icon:string,label:string,key:string,accent=false,extra='')=>{
    const interact=action==='act'
    return <button key={action} className={`command ${hot===action?'accent beacon ':!hot&&accent?'accent ':''}${extra}`} title={label} aria-label={label}
      onPointerDown={interact?e=>{e.currentTarget.setPointerCapture(e.pointerId);p.interact(true)}:undefined}
      onLostPointerCapture={interact?()=>p.interact(false):undefined}
      onKeyDown={interact?e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat){e.stopPropagation();p.interact(true)}}:undefined}
      onKeyUp={interact?e=>{if(e.key===' '||e.key==='Enter')p.interact(false)}:undefined}
      onClick={!interact?()=>p.command(action):undefined}>
      <div className="face"><Icon name={icon}/><kbd>{key}</kbd></div>{gun&&interact?<span ref={gunLabel}/>:<span>{label}</span>}
    </button>
  }
  return <>
    {!s.flying&&!gun&&<Joystick p={p}/>}
    {gun&&<div className="scope" aria-hidden="true"><i/><b/></div>}
    {!s.flying&&<nav className="actions" aria-label="舰长指令">
      {s.docked&&button('deck',walk?'helm':'deck',walk?'宏观掌舵':'甲板漫游','Tab')}
      {s.docked&&!gun&&button('build','build','要塞建造','B')}
      {gun&&button('aim','gun',aims[s.aim],'T')}
      {walk&&s.raid?.seconds?button('zip','zip',s.action,'Q',true):button('act',s.raid?'heart':gun?'cannon':hold?'tool':s.action==='进入动力舱'?'heart':s.action==='返回母舰'?'back':'hook',s.action,'E',true)}
      {s.docked&&button('gun',gun?'back':'gun',gun?'退出炮位':'操控主炮','F')}
      {!hold&&!s.raid?.seconds&&(!gun||s.boardReady)&&s.action!=='返回母舰'&&button('zip','zip',s.zipName,'Q',false,s.canZip?'ready':'')}
      {walk&&<button className="jump" title="跳跃" onClick={p.jump}><Icon name="jump"/></button>}
    </nav>}
    <Guidance s={s}/>
  </>
}

function Help({s,p}:{s:Info;p:Pilot}){
  const ref=useRef<HTMLDialogElement>(null),tier=useHud(u=>u.tier),backend=useHud(u=>u.backend)
  const muted=useHud(u=>u.muted),toggleSound=useHud(u=>u.toggleSound)
  const close=()=>p.command(s.ended?'respawn':'continue')
  useEffect(()=>{const d=ref.current!;d.showModal();return()=>d.close()},[])
  return <dialog ref={ref} className="panel guide" onCancel={e=>{e.preventDefault();close()}}>
    <div className="section-title"><h2>{s.ended?'巨兽失去动力':s.victory?'航路已打通':'航行手册'}</h2>{!s.ended&&<button aria-label="关闭" onClick={close}><Icon name="close"/></button>}</div>
    {s.ended?<p>救援队将把巨兽拖回曙光群岛，已收集的材料和蓝图会保留。</p>:s.victory?<p>两座掠夺者要塞均已攻破，古代图纸已入库。你可以继续探索浮空群岛。</p>:<>
      <h3>航行与采集</h3><p><span className="desktop">W / S 加减档，A / D 转向，空格停船。单击画面锁定鼠标环视，Esc 释放，滚轮缩放，R 复位。靠近岛屿按 E 采矿，145 米内按 Q 登岛。</span><span className="gesture">左侧摇杆上下调档、左右转向。拖动环视，双指缩放。靠近岛屿点按采集矿石，145 米内可滑索登岛。</span></p>
      <h3>建造与维护</h3><p><span className="desktop">B 打开建造，选模块后点甲板锚点。Tab 切换甲板与掌舵视角。WASD 行走，Shift 奔跑，空格跳跃。在中央舱门按 E 进舱，靠近设备长按 E 检修。</span><span className="gesture">点要塞建造，选模块后点甲板锚点。切到甲板漫游，用摇杆走到中央舱门，点按进舱。靠近设备长按扳手检修。</span>进舱后战斗仍在继续，留意来袭警报。</p>
      <h3>猎杀与接舷</h3><p><span className="desktop">F 操炮，T 切换舰体、主炮与关节，点击或按 E 发射。</span><span className="gesture">点操控主炮，点部位名称切换弱点，拖动瞄准，点按画面发射。</span>多门重炮依次齐射，防空机枪自动拦截。击伤关节、摧毁主炮或将舰体打到 55% 以下后，在 165 米内<span className="desktop">按 Q </span>接舷夺宝。</p>
      <p>避开警戒炮红圈，<span className="desktop">在敌舰中央舱门按 E 潜入，沿斜坡下行，靠近心脏按 E 过载。{escapeTime} 秒内原路上楼，按 E 返回甲板，冲到舰尾按 Q 撤离。</span><span className="gesture">到中央舱门点「潜入敌舱」，沿斜坡下行，靠近后点「过载心脏」。{escapeTime} 秒内原路上楼，点「返回甲板」，冲到舰尾点「返回母舰」。</span>落地后获得战利品。</p>
      <h3>航海图与巨兽</h3><p><span className="desktop">按 N 或</span>点雷达打开航海图。<span className="desktop">按 C </span>潜云避炮，<span className="desktop">按 V </span>向前冲撞破甲。仅在破晓号动力舱可<span className="desktop">按 G </span>拉闸超频，航速和装填效率加倍，锅炉与齿轮故障加剧。</p>
      <div className="spec">{backend}　·　{tier&&tiers[tier]}画质　·　单机航程</div>
      <button className="subtle" aria-pressed={!muted} onClick={toggleSound}>游戏声音：{muted?'已关闭':'已开启'}<span className="desktop">（M）</span></button>
      <button className="subtle" onClick={p.quality}>{location.hash==='#eco'?'恢复自适应画质':'切换流畅画质'}（重新加载）</button>
      {p.campaign&&<button className="subtle" onClick={p.campaign.restart}>重新开始航程</button>}
    </>}
    <button className="primary" onClick={close}>{s.ended?'返回出发港':'继续航行'}</button>
  </dialog>
}

function Interface(){
  const {stats:s,pilot:p,launch,failure}=useHud()
  if(!s||!p||failure)return <Departure/>
  if(launch)return <Title p={p} launch={launch}/>
  if(s.study)return s.cleanFrame?null:<section className="study"><header><Identity/><span>星陨遗迹</span></header>
    <nav>{['遗迹全景','古铜星仪','古树根系','石柱凿痕'].map((name,i)=><button key={name} aria-pressed={s.shot===i} onClick={()=>p.inspect(i)}>{name}</button>)}
      <button title="H 隐藏，点画面恢复" onClick={()=>p.inspect(-2)}>隐藏界面</button><button onClick={()=>p.inspect(-1)}>登岛探索</button></nav></section>
  return <div className={`overlay ${s.mode} ${s.transition?'transition':''}`}>
    <VoyageTools s={s} p={p}/>
    <Readout s={s} p={p}/>
    {s.mode==='build'?<Builder s={s} p={p}/>:<>{s.mode!=='hold'&&!s.raid&&<Status s={s} p={p}/>}<Commands s={s} p={p}/></>}
    {s.toast&&<div className="toast" role="status"><i className="diamond"/>{s.toast}</div>}
    {s.transition&&<div className="crossing" role="status">{s.mode==='hold'?'正在返回甲板':'正在进入动力舱'}<div className="loading"/></div>}
    {(s.paused||s.ended||s.victory)&&<Help s={s} p={p}/>}
  </div>
}
function Game(){
  const canvas=useRef<HTMLCanvasElement>(null)
  const mode=useHud(s=>s.launch?undefined:s.stats?.mode)
  const study=useHud(s=>s.stats?.study)
  useEffect(()=>{
    let dispose:(()=>void)|undefined
    import('./engine').then(m=>m.boot(canvas.current!)).then(fn=>{dispose=fn}).catch(error=>{
      console.error(error);hud({failure:true,status:'无法启动航程，请检查图形加速与资源连接'})
    })
    return()=>dispose?.()
  },[])
  return <main><canvas id="sea" ref={canvas} aria-label="云海巨兽三维航行场景"/>
    <div className="shade" hidden={study}/><canvas id="plot" aria-hidden="true"/>
    <div className="chart-case" hidden={!mode||mode==='build'||mode==='hold'||study}><canvas id="chart" aria-label="航海雷达"/><i/><button className="atlas-open" aria-label="打开航海图" onClick={()=>useHud.getState().pilot?.command('chart')}><span>海图 <kbd>N</kbd></span></button></div>
    <Interface/>
  </main>
}
createRoot(document.getElementById('root')!).render(<Game/>)
