// Periodic height fields in sheet space. Relief RG stores tangent XY; B is
// perceptual roughness. Derivatives wrap before KTX2's wrapping mip filter.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { encode, packChannels } from './surfaces.mjs'

const { sin, cos, abs, floor, imul, hypot, exp, PI } = Math
const tau = PI * 2
const clamp = x => Math.max(0, Math.min(1, x))
const smooth = x => x * x * (3 - 2 * x)
const pulse = (x, radius, width) => smooth(clamp((radius - abs(x)) / width))
const cycle = x => x - floor(x + .5)
const mix = (a, b, f) => a + (b - a) * f

function hash(x, y) {
  let h = imul(x, 1597334677) ^ imul(y, 3812015801)
  h = imul(h ^ h >>> 16, 2246822507)
  return ((h ^ h >>> 13) >>> 0) / 4294967296 - .5
}

function noise(u, v, nx, ny) {
  const x = (u - floor(u)) * nx, y = (v - floor(v)) * ny
  const i = floor(x), j = floor(y), k = (i + 1) % nx, l = (j + 1) % ny
  const f = smooth(x - i), g = smooth(y - j)
  return mix(mix(hash(i,j), hash(k,j), f), mix(hash(i,l), hash(k,l), f), g)
}

function oak(u, v) {
  const drift = noise(u,v,5,3) * .046 + noise(u,v,11,7) * .012
  let x = u + drift, knot = 0
  for (const [a,b] of [[.13,.28],[.78,.63],[.44,.91]]) {
    const dx = cycle(u-a), dy = cycle(v-b), r = hypot(dx, dy*1.6)
    x += dx * .9 * exp(-170*r*r)
    knot += exp(-1200*r*r) * (1 + .28*cos(r*410))
  }
  const ring = x*36 + noise(x,v,8,3)*2.4 + .12*noise(x,v,28,8)
  const late = pulse(cycle(ring),.19,.175)
  const fibre = noise(x,v,254,21), pore = noise(x,v,670,96)
  const check = pulse(cycle(x*87 + fibre*.11),.099,.075) * clamp(6*noise(x,v,73,14) - .73)
  const grain = .17*noise(x,v,49,4) + .14*fibre + .13*pore - .14*late - .36*check - .49*knot
  const sun = noise(x,v,15,4) * 19
  return [169*(1+grain)+sun,105*(1+grain)+sun,61*(1+grain)+sun,
    .68 + .09*late - .16*fibre, .26*grain + .14*pore - .16*check]
}

function trim(u, v) {
  const lane = floor(v*4), y = v*4 - lane - .5
  const edge = pulse(abs(y)-.362,.048,.027)
  let relief = .28*edge, light = .23*edge, base = [184,122,56]
  if (lane === 0) {
    const braid = pulse(abs(y)-.226,.031,.024) + pulse(y-.072*sin(tau*24*u),.045,.031)
    relief += .23*braid; light += .22*braid-.19*pulse(abs(y)-.3,.031,.022)
  } else if (lane === 1) {
    const d = hypot(cycle(u*12)*.67, abs(y)-.209)
    const rivet = pulse(d,.113,.049), socket = pulse(d,.15,.026)
    relief += .93*rivet - .24*socket
    light += .61*rivet - .38*socket
    base = [78+105*rivet,92+46*rivet,102-38*rivet]
  } else if (lane === 2) {
    const welt = pulse(y,.245,.132), bead = cos(tau*(u*92-y*y*4))
    relief += welt*(.62+.135*bead); light += welt*(.26+.17*bead)
    base = [111,85,64]
  } else {
    const x = cycle(u*22)*2, z = cycle(y*3)*2
    const tread = pulse(abs(x)+abs(z)-.76,.16,.095)
    relief += .38*tread; light += .39*tread
    base = [56,66,70]
  }
  light += noise(u,v,110,120)*.11+noise(u,v,41,19)*.16
  return [...base.map(c => c*(1+light)), .41-light*.21, relief]
}

const metal = {
  navy: [34,61,87,.41], brass: [207,148,70,.34], cast: [59,64,69,.59], enamel: [238,226,199,.47],
}
function finish(name,u,v) {
  const [r,g,b,rough] = metal[name]
  const cloud = noise(u,v,7,7), pit = noise(u,v,95,95), fine = noise(u,v,380,380)
  let light = .11*cloud + .066*pit + .06*fine, height = .043*fine + .045*pit
  if (name === 'navy') {
    const x = cycle(u*2), y = cycle(v*2), dist = Math.min(abs(x),abs(y))
    const joint = pulse(dist,.015,.011), lip = pulse(dist-.021,.009,.007)
    const bolt = pulse(hypot(abs(x)-.054,cycle(y*4)/4),.019,.011)
    const streak = noise(u,v,110,7)*exp(-abs(y)*6)
    light += .34*lip - .57*joint + .72*bolt + .17*streak
    height += .19*lip - .44*joint + .48*bolt
  } else if (name === 'brass') {
    const brush = noise(u,v,8,470), patina = clamp((noise(u,v,19,22)+cloud*.62-.34)*4)
    light += .156*brush - .31*patina
    height += .09*brush - .055*patina
  } else if (name === 'cast') {
    light += .26*pit+.17*fine; height += .1*pit+.075*fine
  } else {
    // Bound sailcloth under the coloured lacquer. Ripstop thread and two
    // narrow pressed lines follow the physical chord rather than world axes.
    const hem = abs(u-.5) - .35
    const seam = pulse(hem,.009,.005) + pulse(hem+.042,.005,.004)
    const stitch = pulse(hem+.021,.006,.004) * pulse(cycle(54*v),.31,.13)
    const band = pulse(v-.901,.015,.007) + pulse(v-.87,.006,.004)
    const weave = sin(tau*u*122)*sin(tau*v*122)
    height += .025*weave + .34*stitch - .22*seam + .19*band
    light += .029*weave + .15*stitch - .27*seam - .34*band
  }
  return [r*(1+light),g*(1+light),b*(1+light),rough+.12*cloud-.16*light+.055*fine,height]
}

function sheet(name, w, h) {
  const color = Buffer.alloc(w*h*3), relief = Buffer.alloc(w*h*3), heights = new Float32Array(w*h)
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
    const u=(x+.5)/w, v=(y+.5)/h, i=y*w+x
    const p = name==='oak' ? oak(u,v) : name==='trim' ? trim(u,v) : finish(name,u,v)
    for (let j=0;j<3;j++) color[3*i+j]=Math.round(255*clamp(p[j]/255))
    relief[3*i+2]=Math.round(255*clamp(p[3]))
    heights[i]=p[4]
  }
  for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
    const dx = heights[y*w+(x+w-1)%w]-heights[y*w+(x+1)%w]
    const dy = heights[((y+1)%h)*w+x]-heights[((y+h-1)%h)*w+x]
    const scale=127.5/hypot(dx,dy,.68), i=3*(y*w+x)
    relief[i]=Math.round(127.5+dx*scale);relief[i+1]=Math.round(127.5+dy*scale)
  }
  const image = pixels => sharp(pixels,{raw:{width:w,height:h,channels:3}})
  return [image(color),image(relief)]
}

export async function deckLibrary(rawDir, output, { masksOnly = false } = {}) {
  const dir = await mkdtemp(join(tmpdir(),'deck-'))
  await mkdir(output,{recursive:true})
  try {
    const masks = await packChannels(slot => join(rawDir,`joinery_${slot}.png`),2048,['ao','wear','soil'])
    await writeFile(new URL('joinery.ktx2',output),await encode(dir,masks,'mask',false,false))
    if (masksOnly) return
    for (const name of ['oak','trim',...Object.keys(metal)]) {
      const [color,relief] = name==='oak' ? sheet(name,1024,2048) : sheet(name,name==='trim'?1024:512,512)
      await writeFile(new URL(`${name}.ktx2`,output),await encode(dir,color,'albedo',false,true))
      await writeFile(new URL(`${name}-relief.ktx2`,output),await encode(dir,relief,'relief',false,true))
    }
  } finally {
    await rm(dir,{recursive:true,force:true})
  }
}
