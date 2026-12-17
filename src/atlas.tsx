import { useEffect, useRef, useState } from 'react'
import { chartRadius, poison, seaRadius, skills, storm, type Skill } from './data/voyage'
import type { Info, Pilot } from './hud'
import './atlas.css'

// Leave room for the outermost markers inside the compass ticks.
const scale=254/chartRadius
const ticks=Array.from({length:72},(_,i)=>i*5)
const grid=Array.from({length:9},(_,i)=>(i-4)*500*scale)

function Atlas({run,p}:{run:NonNullable<Info['chart']>;p:Pilot}){
  const ref=useRef<HTMLDialogElement>(null)
  const {home,waypoint:mark}=run
  const [cursor,move]=useState<{x:number;z:number}|null>(null)
  const close=()=>p.command('chart')
  useEffect(()=>{const d=ref.current!;d.showModal();return()=>d.close()},[])
  function plot(x:number,z:number){
    const nearby=mark&&Math.hypot(mark.x-x,mark.z-z)*scale<13
    p.mark(nearby?null:{x,z})
  }
  return <dialog className="guide panel atlas" ref={ref} aria-label="全域航海图" onCancel={e=>{e.preventDefault();close()}}>
    <svg viewBox="-300 -300 600 600" tabIndex={0} role="application" aria-label="航海图，方向键移动，回车设置或取消航标"
      onKeyDown={e=>{
        const {x,z}=cursor??mark??home.pos
        if(e.key==='Enter'){plot(x,z);return}
        if(!e.key.startsWith('Arrow'))return
        e.preventDefault()
        const dx=Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft'),dz=Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp')
        if(Math.hypot(x+dx*50,z+dz*50)<=chartRadius)move({x:x+dx*50,z:z+dz*50})
      }} onClick={e=>{
        const box=e.currentTarget.getBoundingClientRect()
        move(null);plot((e.clientX-box.left-box.width/2)*600/box.width/scale,(e.clientY-box.top-box.height/2)*600/box.height/scale)
      }}>
      <defs>
        <clipPath id="waters"><circle r="270"/></clipPath>
        <radialGradient id="abyss"><stop stopColor="#1b4d55"/><stop offset="1" stopColor="#061c29"/></radialGradient>
      </defs>
      <circle r="273" fill="url(#abyss)" stroke="var(--gilt)"/>
      <g clipPath="url(#waters)">
        <g fill="none" stroke="#9fdcd944">
          {grid.map(n=><path key={n} d={`M${n} -270v540M-270 ${n}h540`}/>)}
          {[500,1000,1500,2000].map(n=><circle key={n} r={n*scale} strokeDasharray="4 5"/>)}
        </g>
        {[storm,poison].map(zone=><circle key={zone.x} cx={zone.x*scale} cy={zone.z*scale} r={zone.radius*scale} fillOpacity=".42" strokeWidth="2" strokeDasharray={zone===storm?'5 2':undefined} fill={zone===storm?'#b3a0ff':'#add764'} stroke={zone===storm?'#c7bdff':'#d1ed86'}/>)}
        <circle r={seaRadius*scale} fill="none" stroke="var(--gilt)" strokeDasharray="7 5"/>
        {run.islands.filter(i=>i.pos.length()<=chartRadius).map(i=><circle key={i.id} cx={i.pos.x*scale} cy={i.pos.z*scale} r={i.searched?3:5}
          fill={i.searched?'#061c29':'var(--gilt)'} stroke={i.searched?'var(--fresh)':'#372815'} strokeWidth="1.6">
          <title>{`${i.name} · ${i.searched?'已探':'未探'} · ${i.mined?'已采':'可采'}`}</title>
        </circle>)}
      </g>
      {ticks.map(n=><path key={n} transform={`rotate(${n})`} stroke="var(--gilt)" d={`M0 -273v${n%45?5:11}`}/>)}
      <g fill="var(--gilt)" fontSize="20" textAnchor="middle"><text y="-278">北</text><text y="295">南</text><text x="287" y="7">东</text><text x="-287" y="7">西</text></g>
      {run.foes.filter(f=>!f.looted).map(f=><path key={f.id} transform={`translate(${f.pos.x*scale} ${f.pos.z*scale})`} d="M0 -9L8 6H-8Z" fill="var(--danger)" stroke="#451813" strokeWidth="2"><title>{f.name}</title></path>)}
      <path transform={`translate(${home.pos.x*scale} ${home.pos.z*scale}) rotate(${home.heading*180/Math.PI})`} d="M0 -13L9 9L0 5L-9 9Z" fill="var(--fresh)" stroke="#011521" strokeWidth="2"/>
      {mark&&<g stroke="white" fill="none" strokeWidth="2">
        <line x1={home.pos.x*scale} y1={home.pos.z*scale} x2={mark.x*scale} y2={mark.z*scale} strokeDasharray="5 5"/>
        <path transform={`translate(${mark.x*scale} ${mark.z*scale})`} d="M0 -13L11 0L0 13L-11 0Z"/>
      </g>}
      {cursor&&<path transform={`translate(${cursor.x*scale} ${cursor.z*scale})`} stroke="white" d="M-12 0h24M0 -12v24"/>}
    </svg>
    <section>
      <div className="section-title"><h2>全域航海图</h2><button aria-label="关闭航海图" onClick={close}>×</button></div>
      <div className="legend">
        <span><b>➤</b>破晓号</span><span><b>▲</b>敌舰</span><span><b>●</b>未探岛</span><span><b>○</b>已探岛</span>
        <span><b>◌</b>雷暴区</span><span><b>◉</b>毒雾区</span>
      </div>
      <p>每格 500 米 · 金色虚线为航界，线外岛屿可滑索登岛。点选设置航标，再点取消。</p>
      {mark&&<button className="subtle" onClick={()=>p.mark(null)}>清除航标 · {Math.round(Math.hypot(mark.x-home.pos.x,mark.z-home.pos.z))} 米</button>}
      <button className="primary" onClick={close}>返回航程</button>
    </section>
  </dialog>
}

export function VoyageTools({s,p}:{s:Info;p:Pilot}){
  const action=(id:Skill)=>{
    const skill=skills[id],age=s.clock-s.used[id]
    const active=id==='ram'?s.charging:age<skill.duration
    const wait=Math.ceil((active?skill.duration:skill.cooldown)-age)
    return <button data-active={active} onClick={()=>p.command(id)} title={`${skill.name} [${skill.key}]`}>
      <kbd>{skill.key}</kbd>{skill.name}<small>{wait>0?`${active?'剩余':'冷却'} ${wait}s`:skill.cost?`${skill.cost} 体力`:'拉闸'}</small>
    </button>
  }
  return <>
    {s.chart&&<Atlas run={s.chart} p={p}/>}
    {s.depth>0&&<div className="dive-mist" style={{opacity:s.depth/15}}/>}
    {!s.transition&&!s.flying&&<div className="instincts">
      {s.boosted&&s.mode!=='hold'&&s.mode!=='build'&&<strong>超频 · {Math.ceil(skills.overdrive.duration-s.clock+s.used.overdrive)}s</strong>}
      {s.mode==='hold'&&!s.raid?action('overdrive'):s.docked&&(s.mode==='sail'||s.mode==='gun')&&<>{action('dive')}{action('ram')}</>}
    </div>}
  </>
}
