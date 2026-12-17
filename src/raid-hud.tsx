import { Icon } from './artwork'
import type { Info } from './hud'
import './raid.css'

export function RaidHud({s}:{s:Info}){
  const raid=s.raid!
  const stage=raid.seconds?s.flying?'滑索撤离':'核心自毁':s.mode==='hold'?'敌方动力舱':'敌舰突袭'
  const alert=raid.covered?'掩体遮蔽':raid.locked?'警戒炮锁定':'警戒炮索敌'
  return <section className="objective raid">
    <div className="objective-title"><i className="diamond"/>{stage}
      {raid.seconds>0&&<strong role="timer">00:{String(raid.seconds).padStart(2,'0')}</strong>}
    </div>
    <div className="raid-health"><Icon name="heart"/>船长生命 <b>{raid.hp}</b>
      <span><i style={{width:`${raid.hp}%`}}/></span>
    </div>
    {s.mode==='walk'&&!s.flying&&!s.transition&&<b className={raid.locked&&!raid.covered?'threat':''}>{alert}</b>}
  </section>
}
