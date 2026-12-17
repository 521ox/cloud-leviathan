import { cannon, flak } from './weapons.ts'

export const catalogue = {
  turbine:{ name:'风力涡轮', ore:12, steel:2, plans:0, mass:3, h:9, effect:'从云层气流中回收动力' },
  boiler:{ name:'蒸汽锅炉', ore:16, steel:4, plans:0, mass:6, h:5, effect:'持续供能，同时缓慢增压' },
  forge:{ name:'炼钢炉', ore:18, steel:4, plans:0, mass:8, h:5, effect:'每 12 秒将 3 原矿熔成 1 钢材' },
  hook:{ name:'钩索塔', ore:14, steel:3, plans:0, mass:4, h:7, effect:'增加采集距离与每次采收量' },
  watch:{ name:'瞭望台', ore:20, steel:3, plans:1, mass:5, h:10, effect:'延伸主炮锁定范围 80 米' },
  cannon:{ weapon:cannon, name:'蒸汽重炮', ore:20, steel:6, plans:0, mass:9, h:4, effect:'每增加一门，齐射时多发射一枚炮弹' },
  flak:{ weapon:flak, name:'防空机枪', ore:24, steel:6, plans:1, mass:6, h:4, effect:'近防火力自动拦截敌方炮弹' },
  wall:{ name:'装甲护墙', ore:8, steel:2, plans:0, mass:4, h:3.5, effect:'每段减少 8% 来袭伤害，最高 48%' },
} as const
export type Part = keyof typeof catalogue
export const parts = Object.keys(catalogue) as Part[]

export function weapon(part:Part|null){
  if(!part)return
  const spec=catalogue[part]
  if('weapon' in spec)return spec.weapon
}
export function salvo(part:Part|null){
  const gun=weapon(part)
  return gun?.kind==='salvo'?gun:undefined
}
export const building={width:3.28,depth:3.28,clearance:2.1,refund:.65}
export const stations = [
  {initial:52,respawn:25,x:-6,y:4,z:9, name:'泄压阀',verb:'拧阀泄压', reason:'锅炉过压'},
  {initial:18,respawn:0,x:6,y:4,z:9,name:'滤芯',verb:'清理滤芯',reason:'滤芯堵塞'},
  {initial:29,respawn:0,x:-7,y:0,z:-3,name:'传动齿轮',verb:'给齿轮上油',reason:'齿轮干涩',restoreJoint:true},
  {initial:12,respawn:0,x:7,y:0,z:-3,name:'装甲裂口',verb:'焊接裂纹',reason:'甲壳开裂',repairHull:42},
]
export const service={radius:3.25,duration:.98,energy:15,warning:76}
export const aims = ['舰体','主炮','关节']
