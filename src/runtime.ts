import type { GameView } from './sim/view.ts'

// Keep the title's elapsed time as an offset when the campaign takes over.
export function advanceFrame(pilot:{tick(dt:number):void},preview:boolean,reduced:boolean,elapsed:number,dt:number){
  if(preview)return reduced?elapsed:elapsed+dt
  pilot.tick(dt)
  return elapsed
}

export function warmHatch(game:GameView,deckReady:boolean,warm:boolean){
  if(game.inHold||game.indoorRequest)return true
  if(game.mode!=='walk'||!game.aboard&&!game.raid)return false
  return warm?game.physics.foot.length()<12:deckReady&&game.nearHatch
}
