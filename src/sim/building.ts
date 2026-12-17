import type { Voyage } from './voyage.ts'
import { slots } from '../space.ts'
import { building, catalogue } from '../data/modules.ts'
import { cancelGun } from './combat.ts'

export function place(g:Voyage,remove=false){
  const i=g.ui.selected
  if(i<0){g.toast('先点选背甲上的建造锚点');return}
  const prev=g.run.home.loadout[i]
  if(remove){
    if(!prev)return
    g.run.ore+=Math.floor(catalogue[prev].ore*building.refund);g.run.steel+=Math.floor(catalogue[prev].steel*building.refund)
    g.run.home.loadout[i]=null;g.toast('已拆除 · 回收部分材料')
    cancelGun(g,i)
  }else{
    if(prev){g.toast('该锚点已有模块');return}
    const p=g.physics.foot,s=slots[i],cfg=catalogue[g.ui.part]
    if(Math.abs(p.x-s.x)<building.clearance&&Math.abs(p.z-s.z)<building.clearance){g.toast('舰长正站在这里，请先移开');return}
    if(g.run.plans<cfg.plans){g.toast('需要古代图纸 · 登岛或夺宝获取');return}
    if(g.run.ore<cfg.ore||g.run.steel<cfg.steel){g.toast('材料不足 · 采矿或登岛搜刮');return}
    g.run.ore-=cfg.ore;g.run.steel-=cfg.steel;g.run.home.loadout[i]=g.ui.part;g.run.built++
    g.run.home.wrecks.delete(i)
    g.toast(`${cfg.name}已上线 · 负重 +${cfg.mass} 吨`)
  }
  g.run.home.sync(g.physics);g.ui.selected=-1
}
