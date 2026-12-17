import { aims, stations } from './data/modules'
import type { Info } from './hud'

export function highlight(s:Info){
  if(s.transition||s.flying||s.mining)return
  if(s.raid){
    if(s.mode==='walk'&&s.raid.seconds)return 'zip'
    if(s.action==='潜入敌舱'||s.action==='过载心脏'||s.raid.seconds&&s.action==='返回甲板')return 'act'
    return
  }
  if(s.mode==='hold'){
    const repair=s.station>=0&&s.faultLevels[s.station]>0
    const leave=!s.firstService&&!s.fault&&s.action==='返回甲板'
    return repair||leave?'act':undefined
  }
  if(!s.docked)return 'act'
  if(s.boardReady)return 'zip'
  if(s.mode==='gun')return s.weak?'gun':s.inRange?'act':undefined
  if(s.engaged&&s.inRange&&!s.weak&&s.firstRaid)return s.armed?'gun':'build'
  if(s.mode==='walk'&&s.action==='进入动力舱'&&(s.firstService||s.fault))return 'act'
  if(s.fault)return s.mode==='sail'?'deck':undefined
  if(s.quest===1)return 'build'
  if(s.quest===2)return s.mode==='sail'?'deck':undefined
  if(s.quest===3&&!s.weak&&s.inRange)return s.armed?'gun':'build'
  if(!s.engaged&&!s.weak&&s.canMine&&s.action==='采集矿石')return 'act'
}

export function Guidance({s}:{s:Info}){
  if(s.transition||s.paused||s.chart||s.ended||s.victory)return null
  if(s.flying)return <div className="hint">{s.tip}</div>
  const hot=highlight(s),gun=s.mode==='gun',sail=s.mode==='sail'
  const key=(code:string,touch:string)=><><kbd>{code}</kbd><span className="gesture">{touch}</span></>
  function focus(){
    if(s.raid){
      if(hot==='zip'&&s.action==='返回母舰')return <>{key('Q','点按')} 返回母舰 · {s.tip}</>
      if(hot==='act')return <>{key('E','点按')} {s.action}{s.action==='过载心脏'&&` · ${s.tip}`}</>
      return s.tip
    }
    if(s.mode==='hold'){
      if(s.station>=0)return hot?<>长按 {key('E','扳手')} 检修</>:'检修完成 · 返回上层中央'
      if(s.firstService||s.fault)return <>{stations[s.worst].name} · 走近长按 {key('E','扳手')} 检修</>
      return s.action==='返回甲板'?<>{key('E','点按')} 返回甲板</>:s.tip
    }
    if(!s.docked)return <>{key('E','点按')} {s.action}</>
    if(hot==='zip')return <>防线已破 · {key('Q','点按')} 滑索接舷</>
    if(gun){
      if(s.weak||!s.inRange)return <>{key('F','退出炮位')} 靠近至 {s.weak?s.boardRange+' 米':'射程内'}</>
      return <>{key('T',`点按${aims[s.aim]}`)} 切弱点 <i/> 拖动微调 <i/><span className="desktop">点击或</span>{key('E','点按准星')} 齐射</>
    }
    if(s.mining)return '钩索回收中'
    if(hot==='gun')return <>{key('F','点按')} 操控主炮</>
    if(hot==='build')return <>{key('B','点按要塞建造')} {s.armed?'建造模块':'建造重炮'}</>
    if(hot==='deck')return <>{key('Tab','点按')} 切甲板 · {s.fault||'找中央舱门'}</>
    if(hot==='act'){
      // Avoid repeating the exact action already shown on both the world beacon and glowing bottom bar
      if(s.docked)return null
      return <>{key('E','点按')} {s.action}</>
    }
    if(s.weak&&s.engaged)return `靠近至 ${s.boardRange} 米内接舷`
    if(!sail)return s.firstService||s.fault?'前往中央舱门':null
    if(s.quest===3&&!s.inRange)return '驶入主炮射程'
    return <>{key('空格','下拉摇杆')} 停船</>
  }
  const activeFocus=focus()
  const ftue=!!(s.firstBuild||s.firstService||s.quest===0)
  const priority=!!(s.raid||s.mode==='hold'||gun||hot==='zip'||hot==='build'||hot==='gun'||(hot==='act'&&!s.docked)||ftue)
  return <div className="hint" data-quiet={!priority}>
    {!gun&&<>{sail?<>{key('W/S','摇杆上下')} 调档 <i/>{key('A/D','左右')} 转向</>:<>{key('WASD','摇杆')} 移动</>}</>}
    {activeFocus&&<>{!gun&&<i/>}<strong key={hot??s.mode}>{activeFocus}</strong></>}
    {!gun&&<><i/><span className="desktop">{s.locked?<><kbd>Esc</kbd> 释放鼠标</>:'单击自由环视'}</span><span className="gesture">拖动环视</span></>}
  </div>
}
