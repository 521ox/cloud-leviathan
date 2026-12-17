import { restore, save, saveKey } from './sim/save.ts'
import type { Voyage } from './sim/voyage.ts'

export function loadCampaign(){
  try{return restore(localStorage)}catch{return undefined}
}

export function autosave(sim:Voyage,canContinue:boolean){
  const initial=sim.run.clock
  let restarting=false,warned=false
  const flush=()=>{
    if(restarting||sim.run.clock===initial)return true
    try{save(localStorage,sim.run);return true}
    catch{
      if(!warned)sim.toast('本地存档不可用 · 本次进度无法保存',5)
      warned=true;return false
    }
  }
  const hide=()=>{if(document.hidden)flush()}
  const timer=window.setInterval(()=>{if(!sim.stopped)flush()},5000)
  document.addEventListener('visibilitychange',hide)
  window.addEventListener('pagehide',flush)
  return {
    canContinue,flush,
    restart(){
      if((canContinue||sim.run.clock>initial)&&!confirm('重新开始航程？当前航程的探索、建造和战利品将全部清除。'))return
      try{localStorage.removeItem(saveKey)}catch{alert('无法清除本地存档，请检查浏览器存储权限。');return}
      restarting=true;location.reload()
    },
    dispose(){
      clearInterval(timer)
      document.removeEventListener('visibilitychange',hide)
      window.removeEventListener('pagehide',flush)
    },
  }
}
