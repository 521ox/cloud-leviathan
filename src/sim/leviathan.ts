import { Vector2 } from 'three'
import { seaRadius, skills, type Skill } from '../data/voyage.ts'
import type { Voyage } from './voyage.ts'
import type { Vessel } from './vessel.ts'

export function activate(g:Voyage,id:Skill){
  const r=g.run,s=skills[id]
  if(id==='overdrive'?!g.inHold||g.raid:!g.aboard||!['sail','gun'].includes(g.mode))return
  if(r.cooldown(id))return g.toast(`${s.name}冷却中 · ${Math.ceil(r.cooldown(id))} 秒`)
  if(r.endurance<s.cost)return g.toast(`体力不足 · ${s.name}需要 ${s.cost} 点`)
  if(id!=='overdrive'&&(r.diving||r.charging))return g.toast('等待巨兽完成当前动作')
  r.used[id]=r.clock;r.endurance-=s.cost
  if(id==='ram')r.ramSpent=false
  g.emit({kind:id,owner:r.home.id,target:r.home.id,point:r.home.pos})
  g.toast(id==='overdrive'?'心脏超频 · 航速与装填加倍，注意泄压':id==='dive'?'潜入云海 · 敌舰失去锁定':'巨兽冲撞 · 正前方突进')
}

function strike(g:Voyage,b:Vessel,forward:Vector2){
  const a=g.run.home
  g.run.ramSpent=true;a.speed=0
  b.hull=Math.max(0,b.hull-48);b.hitAt=g.run.clock;b.stun=4;b.speed=0;b.awake=true
  const point=a.pos.clone()
  point.x+=forward.x*bow;point.z+=forward.y*bow
  g.emit({kind:'impact',owner:a.id,target:b.id,point})
  g.toast('冲撞破甲 · 伤害 48，敌舰僵直 4 秒')
}

// Animated tusks reach 45 m forward; the recoiling tail reaches 69.5 m
// aft and swings 32 m sideways. Allow for deck pitch and roll as well.
const bow=47,stern=72,beam=34,halfLength=(bow+stern)/2
function footprint(ship:Vessel){
  const forward=new Vector2(Math.sin(ship.heading),-Math.cos(ship.heading))
  const right=new Vector2(-forward.y,forward.x)
  const center=new Vector2(ship.pos.x,ship.pos.z).addScaledVector(forward,bow-halfLength)
  return {ship,forward,right,center}
}
type Hull=ReturnType<typeof footprint>
function extent(h:Hull,axis:Vector2){
  return halfLength*Math.abs(axis.dot(h.forward))+beam*Math.abs(axis.dot(h.right))
}

// Separating axis test: the shallowest overlap gives the push direction.
function contact(a:Hull,b:Hull){
  const delta=b.center.clone().sub(a.center)
  let depth=Infinity,normal=a.forward,sign=1
  for(const axis of [a.forward,a.right,b.forward,b.right]){
    const distance=delta.dot(axis),overlap=extent(a,axis)+extent(b,axis)-Math.abs(distance)
    if(overlap<=0)return
    if(overlap<depth){depth=overlap;normal=axis;sign=distance<0?-1:1}
  }
  return {depth,normal:normal.clone().multiplyScalar(sign)}
}

function push(h:Hull,normal:Vector2,distance:number){
  const p=h.ship.pos,x=p.x,z=p.z
  p.x+=normal.x*distance;p.z+=normal.y*distance
  if(p.length()>seaRadius)p.setLength(seaRadius)
  h.center.x+=p.x-x;h.center.y+=p.z-z
}

export function separate(g:Voyage){
  const {ships,home}=g.run
  const hulls=ships.filter(s=>!s.looted).map(footprint)
  // A third hull or the sea boundary can displace an earlier contact.
  for(let pass=0;pass<32;pass++){
    let moved=false
    for(let i=0;i<hulls.length;i++)for(let j=i+1;j<hulls.length;j++){
      const a=hulls[i],b=hulls[j],hit=contact(a,b)
      if(!hit)continue
      const distance=(hit.depth+.01)/2
      push(a,hit.normal,-distance);push(b,hit.normal,distance)
      moved=true
      if(a.ship===home&&g.run.charging&&b.ship.hull>0&&hit.normal.dot(a.forward)>.5)strike(g,b.ship,a.forward)
    }
    if(!moved)break
  }
}
