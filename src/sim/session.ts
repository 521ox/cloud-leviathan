import type { Part } from '../data/modules.ts'
import type { SimEvent } from '../feedback.ts'

export class Session {
  study=false
  shot=0
  cleanFrame=false
  part:Part='turbine'
  selected=-1
  aim=0
  offset={x:0,y:0}
  notice=''
  private noticeLeft=0

  receive(event:SimEvent){
    if(event.kind==='notice'){
      this.notice=event.text;this.noticeLeft=event.seconds
    }else if(event.kind==='mode'){
      this.selected=-1;this.offset={x:0,y:0}
    }
  }
  tick(dt:number){if(this.notice&&(this.noticeLeft-=dt)<=0)this.notice=''}
}
