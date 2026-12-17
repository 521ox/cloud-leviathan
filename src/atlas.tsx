import { useEffect, useRef, useState } from 'react'
import { chartRadius, poison, seaRadius, skills, storm, type Skill } from './data/voyage'
import type { Info, Pilot } from './hud'
import './atlas.css'

// Leave room for the outermost markers inside the compass ticks.
const scale=248/chartRadius
const ticks=Array.from({length:72},(_,i)=>i*5)
const rhumb=Array.from({length:8},(_,i)=>i*22.5)
const rings=[500,1000,1500,2000]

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
  const star=(cx:number,cy:number,r:number)=>`M${cx} ${cy-r} L${cx+r*.28} ${cy-r*.28} L${cx+r} ${cy} L${cx+r*.28} ${cy+r*.28} L${cx} ${cy+r} L${cx-r*.28} ${cy+r*.28} L${cx-r} ${cy} L${cx-r*.28} ${cy-r*.28} Z`
  return <dialog className="guide panel atlas" ref={ref} aria-label="全域航海图" onCancel={e=>{e.preventDefault();close()}}>
    <svg viewBox="-308 -308 616 616" tabIndex={0} role="application" aria-label="航海图，方向键移动，回车设置或取消航标"
      onKeyDown={e=>{
        const {x,z}=cursor??mark??home.pos
        if(e.key==='Enter'){plot(x,z);return}
        if(!e.key.startsWith('Arrow'))return
        e.preventDefault()
        const dx=Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft'),dz=Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp')
        if(Math.hypot(x+dx*50,z+dz*50)<=chartRadius)move({x:x+dx*50,z:z+dz*50})
      }} onClick={e=>{
        const box=e.currentTarget.getBoundingClientRect()
        move(null);plot((e.clientX-box.left-box.width/2)*616/box.width/scale,(e.clientY-box.top-box.height/2)*616/box.height/scale)
      }}>
      <defs>
        <clipPath id="waters"><circle r="268"/></clipPath>
        <radialGradient id="abyss" cx="46%" cy="42%" r="62%">
          <stop offset="0%" stopColor="#163b47"/><stop offset="58%" stopColor="#0a2230"/><stop offset="100%" stopColor="#04121b"/>
        </radialGradient>
        <pattern id="storm-hatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
          <path d="M0 6h12" stroke="#b9b0f2" strokeWidth="1" strokeOpacity=".42"/>
          <path d="M0 12h12" stroke="#b9b0f2" strokeWidth=".6" strokeDasharray="3 3" strokeOpacity=".26"/>
        </pattern>
        <pattern id="poison-hatch" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)">
          <circle cx="4" cy="4" r="1.2" fill="#bedf7a" fillOpacity=".36"/>
          <path d="M0 11q7-3 14 0" fill="none" stroke="#bedf7a" strokeWidth=".8" strokeOpacity=".34"/>
        </pattern>
      </defs>
      {/* Outer engraved astrolabe bezel */}
      <circle r="283" fill="none" stroke="#ecd19c38" strokeWidth="1"/>
      <circle r="277" fill="none" stroke="#ecd19c26" strokeWidth="1" strokeDasharray="2 5"/>
      <circle r="269" fill="url(#abyss)" stroke="#ecd19cb8" strokeWidth="1.3"/>
      <g clipPath="url(#waters)">
        {/* Faint maritime rhumb rays & range rings */}
        <g fill="none" stroke="#ecd19c17" strokeWidth=".8">
          {rhumb.map(a=><line key={a} y1="-268" y2="268" transform={`rotate(${a})`}/>)}
        </g>
        <g fill="none" stroke="#9fdcd929" strokeWidth=".85">
          {rings.map(n=><circle key={n} r={n*scale} strokeDasharray="3 6"/>)}
        </g>
        {/* Subtle engraved distance labels along the N axis */}
        <g fill="#ecd19c59" fontSize="9.5" fontFamily="Georgia,serif" textAnchor="start">
          {[500,1000,1500].map(n=><text key={n} x="5" y={-n*scale+3}>{n}m</text>)}
        </g>
        {/* Weather zones with cartographic isobar patterns */}
        {[storm,poison].map(zone=>{
          const isStorm=zone===storm, cx=zone.x*scale, cy=zone.z*scale, r=zone.radius*scale
          return <g key={cx}>
            <circle cx={cx} cy={cy} r={r} fill={isStorm?'url(#storm-hatch)':'url(#poison-hatch)'} stroke={isStorm?'#c2b7f7b0':'#c7e582a8'} strokeWidth="1.2" strokeDasharray={isStorm?'6 3':'3 4'}/>
            <circle cx={cx} cy={cy} r={r*.68} fill="none" stroke={isStorm?'#c2b7f740':'#c7e58240'} strokeWidth=".8" strokeDasharray="2 5"/>
          </g>
        })}
        {/* Sea boundary ring */}
        <circle r={seaRadius*scale} fill="none" stroke="#ecd19c70" strokeWidth="1" strokeDasharray="8 5"/>
        {/* Islands: subtle chart pips for common rocks, engraved compass star for landmarks/outer rim */}
        {run.islands.filter(i=>i.pos.length()<=chartRadius).map(i=>{
          const ix=i.pos.x*scale, iy=i.pos.z*scale
          const landmark=i.id==='iris'||i.pos.length()>seaRadius
          if(landmark){
            return <g key={i.id}>
              <path d={star(ix,iy,i.id==='iris'?8.5:6)} fill={i.searched?'#08212e':'#f2d8a3'} stroke={i.searched?'#8fd6d0':'#fff5db'} strokeWidth="1">
                <title>{`${i.name} · ${i.searched?'已探':'未探'} · ${i.mined?'已采':'可采'}`}</title>
              </path>
            </g>
          }
          return <circle key={i.id} cx={ix} cy={iy} r={i.searched?2.1:2.9}
            fill={i.searched?'#08202d':'#ecd19cd4'} stroke={i.searched?'#8fd6d085':'#051621'} strokeWidth={i.searched?'1.1':'.8'}>
            <title>{`${i.name} · ${i.searched?'已探':'未探'} · ${i.mined?'已采':'可采'}`}</title>
          </circle>
        })}
      </g>
      {/* Graduated brass compass bezel ticks */}
      {ticks.map(n=><path key={n} transform={`rotate(${n})`} stroke={n%45?'#ecd19c66':'#ecd19ce0'} strokeWidth={n%45?'.8':'1.4'} d={`M0 -269v${n%45?n%15?4:7:12}`}/>)}
      <g fill="#ecd19ce6" fontSize="15" fontFamily="Dawn,serif" textAnchor="middle">
        <text y="-287">北</text><text y="301">南</text><text x="294" y="5">东</text><text x="-294" y="5">西</text>
      </g>
      {/* Enemy raiders */}
      {run.foes.filter(f=>!f.looted).map(f=>{
        const fx=f.pos.x*scale, fy=f.pos.z*scale
        return <g key={f.id} transform={`translate(${fx} ${fy})`}>
          <circle r="11" fill="none" stroke="#f5947d42" strokeWidth="1" strokeDasharray="2 3"/>
          <path d="M0 -8 L7 6 L0 2.5 L-7 6 Z" fill="#f5947d" stroke="#2d0e11" strokeWidth="1.4"><title>{f.name}</title></path>
        </g>
      })}
      {/* Home leviathan */}
      <g transform={`translate(${home.pos.x*scale} ${home.pos.z*scale}) rotate(${home.heading*180/Math.PI})`}>
        <line y1="-12" y2="-38" stroke="#8fd6d055" strokeWidth="1" strokeDasharray="2 3"/>
        <circle r="13" fill="none" stroke="#8fd6d04d" strokeWidth=".9"/>
        <path d="M0 -11 L7.5 7.5 L0 3.8 L-7.5 7.5 Z" fill="#a8ebe4" stroke="#041521" strokeWidth="1.5"/>
      </g>
      {/* Waypoint & bearing line */}
      {mark&&<g stroke="#fff5db" fill="none">
        <line x1={home.pos.x*scale} y1={home.pos.z*scale} x2={mark.x*scale} y2={mark.z*scale} strokeWidth="1.1" strokeDasharray="4 5" strokeOpacity=".75"/>
        <path transform={`translate(${mark.x*scale} ${mark.z*scale})`} d="M0 -10 L10 0 L0 10 L-10 0 Z" strokeWidth="1.4"/>
        <circle cx={mark.x*scale} cy={mark.z*scale} r="2.2" fill="#ecd19c" stroke="none"/>
      </g>}
      {cursor&&<path transform={`translate(${cursor.x*scale} ${cursor.z*scale})`} stroke="#fff5db" strokeWidth="1.1" d="M-10 0h20M0 -10v20"/>}
    </svg>
    <section>
      <div className="section-title">
        <div><h2>全域航海仪</h2><small>ASTROLABE CHART</small></div>
        <button aria-label="关闭航海图" onClick={close}>×</button>
      </div>
      <div className="legend">
        <span><b>➤</b>破晓号</span><span><b>▲</b>敌舰</span>
        <span><b>✦</b>要地 / 外域</span><span><b>•</b>浮空岛</span>
        <span><b>◌</b>雷暴区</span><span><b>◉</b>毒雾区</span>
      </div>
      <p>每环 500 米 · 虚线外为可滑索登临的外域遗迹。点选星盘任意处标定航标，再点取消。</p>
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
    return <button data-active={active} onClick={()=>p.command(id)} title={skill.name}>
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
