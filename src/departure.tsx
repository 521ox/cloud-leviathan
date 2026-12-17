import { Crest } from './artwork'
import { useHud, type Pilot } from './hud'

export function SoundButton(){
  const {muted,toggleSound}=useHud()
  const label=muted?'开启声音':'静音'
  return <button className="sound" title={label} aria-label={label} onClick={toggleSound}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 9h4l5-4v14l-5-4H3Z"/>
      <path d={muted?'M16 10l5 5m0-5-5 5':'M16 9q3 3 0 6m3-9q6 6 0 12'}/>
    </svg>
  </button>
}

export function Departure(){
  const {progress,status,failure}=useHud()
  return <div className="departure" role="status">
    <img src="./crest.svg" alt=""/><strong>云海巨兽</strong><small>LEVIATHAN</small>
    {failure?<><span>{status}</span><button className="primary" onClick={()=>{location.hash='webgl2';location.reload()}}>以 WebGL 2 重新启动</button></>:
      <><div className="meter-meta">{status}<span>{progress}%</span></div><div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><i style={{width:`${progress}%`}}/></div></>}
  </div>
}

export function Title({p,launch}:{p:Pilot;launch:()=>void}){
  const campaign=p.campaign,eco=location.hash==='#eco'
  return <section className="title-sea" aria-label="破晓航线">
    <div className="title-tools">
      <button onClick={p.quality} title="切换画质并重新载入">画质 · {eco?'流畅':'自适应'}</button>
      <SoundButton/>
    </div>
    <div className="masthead"><Crest/><h1>云海巨兽</h1><span>LEVIATHAN</span></div>
    <div className="embark">
      <button className="primary" onClick={launch}>{campaign?.canContinue?'继续航程':'开始破晓航程'}</button>
      {campaign?.canContinue&&<button className="subtle" onClick={campaign.restart}>新航程</button>}
    </div>
  </section>
}
