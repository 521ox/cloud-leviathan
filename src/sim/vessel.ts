import { Euler, Matrix4, Quaternion, Vector3 } from 'three'
import { homeId, slots, type Frame } from '../space.ts'
import type { Physics } from '../physics.ts'
import { building, catalogue, salvo, type Part } from '../data/modules.ts'
import { cannon } from '../data/weapons.ts'

export class Vessel implements Frame {
  readonly id:string
  readonly name:string
  readonly space = 'deck'
  readonly matrix=new Matrix4()
  readonly pos: Vector3
  readonly velocity=new Vector3()
  readonly loadout:(Part|null)[]=slots.map(()=>null)
  readonly gunFiredAt=slots.map(()=>-20)
  readonly gunAim=slots.map(()=>new Vector3())
  readonly wrecks=new Set<number>()
  heading=0
  speed=0
  hull=100
  joint=0
  stun=0
  depth=0
  hitAt=-10
  firedAt=-10
  aimAt=new Vector3()
  awake=false
  looted=false
  revision=0
  constructor(id:string,name:string,x:number,z:number) {
    this.id=id; this.name=name; this.pos=new Vector3(x,0,z)
    if(id===homeId) {
      this.loadout[0]='cannon';this.loadout[3]='hook';this.loadout[8]='boiler';this.loadout[15]='forge'
      this.loadout[16]='watch';this.loadout[22]='turbine'
    } else {
      this.loadout[0]='wall';this.loadout[3]='wall';this.loadout[6]='cannon';this.loadout[12]='boiler'
      this.loadout[15]='turbine';this.loadout[20]='watch';this.loadout[23]='wall'
      this.heading=Math.PI
    }
    this.pose(0)
  }
  get cannon(){return this.loadout.findIndex(salvo)}
  get mainGun(){return salvo(this.loadout[this.cannon])??cannon}
  get boardable(){return this.hull<=55 || this.joint>0 || this.cannon<0}
  count(part:Part){return this.loadout.filter(p=>p===part).length}
  get weight(){return this.loadout.reduce((s,p)=>s+(p?catalogue[p].mass:0),0)}
  pose(t:number){
    const k=t*1.22+this.id.length
    const stride=Math.min(1,Math.abs(this.speed)/6)
    this.pos.y=.34*Math.sin(k)+stride*.25*Math.sin(2.2*k)-this.depth
    this.matrix.compose(this.pos,new Quaternion().setFromEuler(new Euler(.012*Math.sin(k),-this.heading,.018*Math.cos(.79*k),'YXZ')),new Vector3(1,1,1))
  }
  sync(physics:Physics){
    if(this.looted){physics.remove(this.id);return}
    this.revision++
    physics.blocks(this.id,this.loadout.map((p,i)=>p?{...slots[i],width:building.width,depth:building.depth,height:catalogue[p].h}:null))
  }
}
