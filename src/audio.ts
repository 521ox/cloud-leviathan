import { Vector3, type Vector3Like, type PerspectiveCamera } from 'three/webgpu'
import type { CombatCue } from './feedback.ts'
import { homeId } from './space.ts'
import type { GameView } from './sim/view'

const { sin, cos, PI, min, max, abs, random } = Math
const vary = () => .94 + random() * .12
const falloff = (distance:number) => 1 / (1 + (distance / 95) ** 1.55)

// The outdoor bus passes through the hull. Interior details and contacts stay dry.
class Mix {
  readonly master:GainNode
  readonly hull:BiquadFilterNode
  readonly noise:AudioBuffer
  private voices = 0

  constructor(readonly ctx:AudioContext) {
    this.master = ctx.createGain()
    this.master.gain.value = 0
    const compressor = ctx.createDynamicsCompressor()
    compressor.threshold.value = -13
    compressor.knee.value = 12
    compressor.ratio.value = 7
    compressor.attack.value = .003
    compressor.release.value = .26
    this.master.connect(compressor).connect(ctx.destination)
    this.hull = ctx.createBiquadFilter()
    this.hull.Q.value = -3
    this.hull.frequency.value = 16000
    this.hull.connect(this.master)
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate)
    const samples = this.noise.getChannelData(0)
    for(let i=0;i<samples.length;i++) samples[i] = random()*2-1
  }

  // A single mono reservoir feeds independent offsets, resonances and envelopes.
  private voice(type:'air'|'sine'|'triangle'|'sawtooth', hz:number, pan:number, dry:boolean) {
    const c = this.ctx, gain = c.createGain(), stereo = c.createStereoPanner()
    stereo.pan.value = pan
    gain.connect(stereo).connect(dry ? this.master : this.hull)
    if(type==='air') {
      const source = c.createBufferSource(), filter = c.createBiquadFilter()
      source.buffer = this.noise
      source.loop = true
      filter.type = 'bandpass'
      filter.Q.value = .84
      filter.frequency.value = hz
      source.connect(filter).connect(gain)
      return {source, pitch:filter.frequency, gain:gain.gain, pan:stereo.pan}
    }
    const source = c.createOscillator()
    source.type = type
    source.frequency.value = hz
    source.connect(gain)
    return {source, pitch:source.frequency, gain:gain.gain, pan:stereo.pan}
  }

  layer(hz:number, pan:number, type:'air'|'sine'|'triangle'='air', dry=false) {
    const v = this.voice(type,hz,pan,dry)
    v.gain.value = 0
    v.source.start(0,random()*5)
    return (level:number, frequency=hz, balance=pan, lag=.12) => {
      const t = this.ctx.currentTime
      v.gain.setTargetAtTime(level,t,lag)
      v.pitch.setTargetAtTime(frequency,t,lag)
      v.pan.setTargetAtTime(balance,t,lag)
    }
  }

  hit(type:'air'|'sine'|'triangle'|'sawtooth', from:number, to:number, level:number,
      length:number, pan=0, delay=0, attack=.005, dry=false, sustain=0) {
    if(this.voices>=48 || level<.001) return
    const t = this.ctx.currentTime+delay
    const {source,pitch,gain} = this.voice(type,from,pan,dry)
    pitch.setValueAtTime(from,t)
    pitch.exponentialRampToValueAtTime(to,t+length*.82)
    gain.setValueAtTime(0,t)
    gain.linearRampToValueAtTime(level,t+attack)
    if(sustain) gain.linearRampToValueAtTime(level*.65,t+attack+sustain)
    gain.exponentialRampToValueAtTime(.0001,t+length)
    this.voices++
    source.onended = () => { this.voices-- }
    source.start(t,random()*5)
    source.stop(t+length)
  }
}

function ambience(m:Mix) {
  const wind = m.layer(960,-.48), gust = m.layer(1900,.55), surf = m.layer(185,.1)
  const breath = m.layer(290,0), chest = m.layer(62,0,'triangle')
  const drone = m.layer(73.42,-.18,'sine'), fifth = m.layer(110,.26,'triangle')
  const engine = m.layer(103,0,'air',true), steam = m.layer(2400,0,'air',true)
  const whistle = m.layer(550,0,'sine'), rush = m.layer(950,0)
  const delta = new Vector3()
  return (g:GameView, ear:Vector3, right:Vector3, time:number) => {
    const speed = abs(g.run.home.speed), swell = .5+.32*sin(time*.68)+.18*sin(time*1.13)
    const weather = (1+g.region.storm*.68+speed*.023)*(g.inHold?.24:1)
    wind((.078+.068*swell)*weather,740+450*swell)
    gust((.022+.013*cos(time*.91))*weather,2100+620*sin(time*.33))
    surf((.26+.22*swell)*weather,150+105*swell)
    const lung = (.5-.5*cos(time*2*PI/5))**1.6
    const near = g.ui.study?0:falloff(ear.distanceTo(g.run.home.pos))
    breath(.45*near*lung,180+210*lung)
    chest(.043*near*lung,63-13*lung)
    drone(.012+.006*cos(time*.23),73.42+.2*sin(time*.32))
    fifth(.012*(.5+.5*sin(time*.19))**2,110+.28*cos(time*.48))
    const valve = g.task===0 ? sin(g.progress*PI) : 0
    engine(g.inHold?.34:0,92+g.run.faults[0]*.32)
    steam(g.inHold?.023+.012*sin(g.holdClock*11)+.16*valve:0,2100+1300*valve,-.46,.055)

    // One moving pair follows the closest round, even during a full salvo.
    let closest:GameView['physics']['shots'][number]|undefined, distance=115
    if(!g.inHold) for(const shot of g.physics.shots) {
      const d = shot.position.distanceTo(ear)
      if(d<distance) { closest=shot; distance=d }
    }
    let pan=0, radial=0
    if(closest) {
      delta.subVectors(closest.position,ear).normalize()
      pan = .86*delta.dot(right)
      radial = max(-180,min(180,delta.dot(closest.velocity)))
    }
    const proximity = (1-distance/115)**1.4
    whistle(.034*proximity,580-radial*1.45,pan,.033)
    rush(.38*proximity,920-radial*2,pan,.035)
  }
}

export class Soundscape {
  private readonly listeners = new AbortController()
  private mix?:Mix
  private beds?:ReturnType<typeof ambience>
  private muted = false
  private paused = true
  private active = false
  private sleep?:number
  private game?:GameView
  private ear = new Vector3()
  private right = new Vector3(1,0,0)
  private direction = new Vector3()
  private time = 0
  private nextNote = 7
  private note = 0
  private gait = 0
  private stride = 0
  private side = 1
  private airborne = false
  private flying = false
  private indoor = false
  private opening = false
  private mined = 0
  private built = 0
  private plans = 0
  private services = 0
  private cycle = 0
  private nextMix = 0
  private cutoff = 0

  constructor() {
    const signal = this.listeners.signal
    window.addEventListener('pointerdown',this.unlock,{capture:true,signal})
    window.addEventListener('click',this.unlock,{capture:true,signal})
    window.addEventListener('keydown',this.unlock,{capture:true,signal})
    document.addEventListener('visibilitychange',this.gate,{signal})
  }

  private unlock = (event:Event) => {
    if(!event.isTrusted || document.hidden || typeof AudioContext==='undefined') return
    if(!this.mix) {
      let ctx:AudioContext|undefined
      try {
        ctx = new AudioContext()
        const mix = new Mix(ctx)
        this.beds = ambience(mix)
        this.mix = mix
      } catch {
        void ctx?.close().catch(()=>{})
        this.listeners.abort()
        return
      }
      this.gate()
    } else if(this.active && this.mix.ctx.state!=='running') {
      void this.mix.ctx.resume().catch(()=>{})
    }
  }

  private gate = () => {
    const m = this.mix
    if(!m) return
    this.active = !this.muted && !this.paused && !document.hidden
    window.clearTimeout(this.sleep)
    const c = m.ctx
    m.master.gain.setTargetAtTime(this.active?.79:0,c.currentTime,this.active?.055:.012)
    if(this.active) void c.resume().catch(()=>{})
    else this.sleep = window.setTimeout(()=>{ void c.suspend().catch(()=>{}) },90)
  }

  setMuted(muted:boolean) {
    this.muted = muted
    this.gate()
  }

  private get audible() {
    return this.active && this.mix?.ctx.state==='running' ? this.mix : undefined
  }

  private pan(position:Vector3Like) {
    return .82*this.direction.subVectors(position,this.ear).normalize().dot(this.right)
  }

  update(g:GameView, camera:PerspectiveCamera, dt:number) {
    const fresh = this.game!==g
    this.game = g
    if(this.paused!==g.stopped) { this.paused=g.stopped; this.gate() }
    if(this.paused) return
    if(g.inHold) {
      this.ear.copy(g.run.home.pos)
      this.right.set(1,0,0)
    } else {
      camera.getWorldPosition(this.ear)
      this.right.set(1,0,0).applyQuaternion(camera.quaternion)
    }
    const m = this.audible
    this.time += dt
    if(m && this.time>=this.nextMix) {
      this.nextMix = this.time+.032
      this.beds!(g,this.ear,this.right,this.time)
    }
    const cutoff = g.inHold?390:g.transition?1500:16000
    if(m && this.cutoff!==cutoff) {
      m.hull.frequency.setTargetAtTime(cutoff,m.ctx.currentTime,.12)
      this.cutoff = cutoff
    }
    if(m && !fresh) this.interactions(g,m)
    this.indoor=g.inHold; this.opening=g.transition>0; this.flying=g.physics.flying
    this.mined=g.run.mined; this.built=g.run.built; this.plans=g.run.plans; this.services=g.run.services
    this.walk(g,dt,m)
    if(this.time>=this.nextNote) {
      const hz = [220,293.66,329.63,196,146.83,220,392,293.66][this.note++%8]
      m?.hit('sine',hz,hz*.999,.027,6,.32*sin(this.note),0,1.25)
      m?.hit('sine',hz*2.003,hz*2,.007,4,-.32*sin(this.note),.21,.91)
      this.nextNote=this.time+5+random()*8
    }
  }

  private interactions(g:GameView,m:Mix) {
    if(g.transition && !this.opening) {
      m.hit('air',3200,560,.32,.45,0,0,.012,true)
      m.hit('triangle',275,109,.07,.7,0,.08,.024,true)
    }
    if(g.inHold!==this.indoor || g.run.built>this.built || g.run.services>this.services) {
      m.hit('air',1240,280,.52,.23,0,0,.003,true)
      m.hit('triangle',174,123,.11,.46,0,0,.003,true)
      m.hit('sine',718,713,.031,.52,0,.046,.002,true)
    }
    if(g.physics.flying && !this.flying) {
      m.hit('triangle',780,240,.053,.46)
      m.hit('air',450,2300,.38,1.35,0,.02,.23)
    }
    if(g.run.mined>this.mined || g.run.plans>this.plans) {
      m.hit('air',1700,470,.21,.21)
      m.hit('sine',440,440,.04,.65,0,.04)
      m.hit('sine',659,659,.031,.96,0,.14)
      if(g.run.plans>this.plans) m.hit('sine',880,880,.024,1.2,0,.28)
    }
  }

  private walk(g:GameView,dt:number,m?:Mix) {
    const speed = abs(g.run.home.speed)
    // Rig: 3.2 s walk, opposing feet a half cycle apart, rear pair offset by .78π.
    const prev = this.gait
    this.gait += dt*(.19+speed*.099)/1.6
    if(m && !g.ui.study && speed>.25) for(const offset of [0,.11]) {
      if(Math.floor(prev-offset)===Math.floor(this.gait-offset)) continue
      const weight = min(1,speed/6)*falloff(this.ear.distanceTo(g.run.home.pos))*(offset?.54:1)
      const pan = Math.floor(this.gait)%2?.25:-.25
      m.hit('sine',83,34,.14*weight,.78,pan)
      m.hit('air',290,85,.68*weight,.97,pan,0,.036)
    }
    const p = g.physics, airborne = p.airborne || p.flying
    const landed = !airborne && this.airborne
    this.airborne = airborne
    const pace = Math.hypot(p.motion.x,p.motion.z)
    if(airborne || g.ui.study || (!landed && pace<.45)) { this.stride=0; return }
    // One foot contact per half of the authored walk/run stride.
    this.stride += dt*min(4.5,pace/(pace>3.5?1.425:2.8/3))
    if(!landed && this.stride<1) return
    this.stride = landed?0:this.stride%1
    if(!m) return
    const pan = .13*(this.side*=-1), force = landed?1.38:.68+min(.32,pace*.045)
    const wood = g.run.ships.some(ship=>ship.id===p.bound)
    const pitch = (g.inHold?317:wood?155:103)*vary()
    m.hit('triangle',pitch,pitch*.63,.076*force,.19,pan,0,.004,true)
    m.hit('air',(wood?770:2030)*vary(),380,.29*force,.15,pan,0,.003,true)
    if(g.inHold) m.hit('sine',1010*vary(),960,.032*force,.28,pan,.015,.002,true)
    else m.hit('air',wood?340:3400,wood?180:1200,.14*force,.18,pan,.052)
  }

  heartbeat() {
    const m = this.audible, g = this.game
    if(!m || !g) return
    const period = 1/(.72+g.run.faults[0]*.0066)
    const second = period*1.38/(2*PI)
    m.hit('sine',91,42,.151,.36,0,0,.022,true)
    m.hit('air',175,73,.48,.29,0,0,.016,true)
    m.hit('sine',104,53,.088,.26,0,second,.014,true)
    m.hit('air',220,90,.27,.21,0,second,.012,true)
    const side = this.cycle++%2?1:-1
    const pan = .46*side
    const weight = 1/(1+g.physics.worldFoot.distanceTo(this.direction.set(side*7,4,-6))*.058)
    m.hit('air',2100,540,.26*weight,.13,pan,period*.43,.002,true)
    m.hit('triangle',417,350,.045*weight,.22,pan,period*.43,.003,true)
    m.hit('air',1050,360,.22*weight,.14,pan,period*.54,.003,true)
    m.hit('air',2800,970,.12*weight,period*.65,pan,period*.31,.095,true)
  }

  roar(position:Vector3) {
    const m = this.audible
    if(!m) return
    const v = falloff(position.distanceTo(this.ear)), pan = this.pan(position)
    // The 2.4 s clip draws back first; jaw opens at 22%, full gape at 38%.
    m.hit('air',220,690,.36*v,.77,pan,0,.34)
    m.hit('air',680,127,.83*v,2.2,pan,.51,.38,false,.65)
    m.hit('triangle',96,42,.18*v,2.29,pan,.52,.37,false,.72)
    m.hit('sawtooth',79,39,.045*v,1.93,pan,.56,.34,false,.53)
    m.hit('triangle',165,89,.075*v,1.8,pan,.56,.42,false,.54)
    m.hit('air',370,95,.67*v,1.78,pan,1.05,.31)
    m.hit('sine',68,37,.11*v,1.6,pan,1.14,.23)
  }

  thunder() {
    const m = this.audible
    if(!m) return
    const pan = random()-.5
    m.hit('air',1730,170,.32,.48,pan,.13)
    m.hit('air',310,62,1.16,3.8,pan,.16,.06)
    m.hit('air',147,54,1.12,4.9,-pan,.48,.33)
    m.hit('air',110,47,.79,3.6,pan,1.26,.47)
  }

  combat(cue:CombatCue) {
    const m = this.audible
    if(!m) return
    const own = cue.owner===homeId
    const cockpit = own && this.game?.mode==='gun' && (cue.kind==='fire' || cue.kind==='loaded')
    const pan = cockpit?0:this.pan(cue.point)
    const v = cockpit?1:falloff(this.ear.distanceTo(cue.point))
    switch(cue.kind) {
      case 'dive':
        m.hit('air',2300,135,.72,1.8,0,0,.12)
        m.hit('sine',220,46,.16,1.55)
        break
      case 'ram':
        m.hit('triangle',58,160,.18,1.2)
        m.hit('air',145,1750,.55,1.45,0,0,.24)
        break
      case 'overdrive':
        m.hit('air',2200,300,.42,.28)
        m.hit('sine',70,165,.18,1.6,0,.12)
        break
      case 'lock':
        m.hit('sine',620,970,.12,.32,pan)
        m.hit('triangle',880,1320,.1,.32,pan,.29)
        break
      case 'alarm':
        m.hit('triangle',310,660,.095,.29,0)
        m.hit('sine',92,43,.2,.22,0,.13)
        break
      case 'detonate':
        m.hit('air',1850,65,1,2.4,pan)
        m.hit('sine',115,28,.32,2,pan)
        m.hit('air',250,52,1,2.8,-pan,.21)
        break
      case 'fire':
        m.hit('sine',136,34,.24*v,.89,pan)
        m.hit('air',1300,120,.89*v,.65,pan)
        m.hit('air',248,61,1.12*v,1.56,pan,.023,.046)
        if(cockpit) m.hit('triangle',195,78,.12,.36,0,.065)
        break
      case 'flak':
        m.hit('air',2250*vary(),510,.39*v,.15,pan)
        m.hit('triangle',236*vary(),87,.089*v,.17,pan)
        break
      case 'intercept':
        m.hit('air',3800,860,.65*v,.21,pan)
        m.hit('air',810,160,.72*v,.56,pan,.033)
        break
      case 'incoming':
        m.hit('air',480,1850,.28*v,.73,pan,0,.26)
        break
      case 'impact':
        m.hit('air',2100,290,.72*v,.46,pan)
        m.hit('air',345,67,1.43*v,1.84,pan,.026,.032)
        m.hit('sine',106,33,.2*v,1.17,pan)
        m.hit('air',760,128,.59*v,1.31,-pan,.15,.069)
        if(own && this.game?.run.foes.some(f=>f.id===cue.target)) {
          m.hit('sine',cue.joint?988:740,659,.046,.24,0,.062)
        }
        break
      case 'loaded':
        m.hit('air',1480,720,.22*v,.32,pan,0,.044)
        m.hit('triangle',345,210,.079*v,.18,pan,.143)
        m.hit('sine',1160,1140,.03*v,.31,pan,.154)
    }
  }

  dispose() {
    this.listeners.abort()
    window.clearTimeout(this.sleep)
    void this.mix?.ctx.close().catch(()=>{})
    this.mix=undefined; this.beds=undefined; this.game=undefined
  }
}
