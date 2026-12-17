import {
  ACESFilmicToneMapping, DataTexture, DataUtils, DirectionalLight, EquirectangularReflectionMapping,
  HalfFloatType, HemisphereLight, LinearFilter, LinearSRGBColorSpace, MathUtils, Matrix4, PCFShadowMap,
  PMREMGenerator, RenderPipeline, RGBAFormat, Vector3, type Vector3Like,
  type Object3D, type PerspectiveCamera, type Scene, type WebGPURenderer, type Node,
} from 'three/webgpu'
import { cameraPosition, fog, mix, pass, positionWorld, screenUV, uniform, vec3, vec4 } from 'three/tsl'
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { fxaa } from 'three/addons/tsl/display/FXAANode.js'

import type { RenderBudget } from './render-budget'
const sun = new Vector3(-.94, .39, .79).normalize()

// Linear radiance; v=0 points down. Keep the solar core well above diffuse white.
function radiance(renderer: WebGPURenderer, width: number, indoor=false) {
  const height = width / 2
  const data = new Uint16Array(width * height * 4)
  const half = DataUtils.toHalfFloat
  let i = 0
  for (let row = 0; row < height; row++) {
    const latitude = ((row + .5) / height - .5) * Math.PI
    const y = Math.sin(latitude), r = Math.cos(latitude)
    const horizon = Math.exp(-Math.abs(y) * 5)
    for (let col = 0; col < width; col++) {
      const azimuth = ((col + .5) / width - .5) * 2 * Math.PI
      const x = r * Math.cos(azimuth), z = r * Math.sin(azimuth)
      if(indoor){
        // The chamber has a cool rear oculus, two rows of brass wall lamps
        // and a warm furnace below the heart. No open-sky reflection indoors.
        const window = 5.2*Math.max(0,.42*y-.907*z)**82
        const brass = Math.abs(x)**6*(.16+2.6*Math.exp(-120*(y-.21)**2)*Math.cos(6*z)**8)
        const fire = Math.max(0,-.69*y-.724*z)**8
        data[i++]=half(.078+window*.41+brass+fire*2.9)
        data[i++]=half(.076+window*.72+brass*.48+fire*.49)
        data[i++]=half(.105+window+brass*.17+fire*.16)
        data[i++]=half(1)
        continue
      }
      const angle = 1 - (x * sun.x + y * sun.y + z * sun.z)
      const glow = 1.7 * Math.exp(-angle * 7) + 9 * Math.exp(-angle * 140) + 180 * Math.exp(-angle * 4500)
      const gold = horizon * (1.15 - .65 * x) + glow
      const deck = Math.min(1, Math.max(0, -y * 8))
      const folds = Math.sin(x * 22 + Math.sin(z * 17) * 3) + .6 * Math.sin(z * 47 + x * 31)
      const cloud = deck * (.34 + .09 * folds - .14 * x)
      data[i++] = half(.13 + gold + cloud)
      data[i++] = half(.32 + gold * .61 + cloud * .85)
      data[i++] = half(.56 + gold * .26 + cloud * .52)
      data[i++] = half(1)
    }
  }
  const source = new DataTexture(data, width, height, RGBAFormat, HalfFloatType)
  source.mapping = EquirectangularReflectionMapping
  source.colorSpace = LinearSRGBColorSpace
  source.magFilter = source.minFilter = LinearFilter
  source.needsUpdate = true
  const generator = new PMREMGenerator(renderer)
  try {
    return generator.fromEquirectangular(source)
  } finally {
    generator.dispose()
    source.dispose()
  }
}

export class Cinema {
  private readonly key = new DirectionalLight(0xffda9e, 6.2)
  private readonly rim = new DirectionalLight(0xbdeaff, 2.1)
  private readonly bounce = new DirectionalLight(0xffe0ae, 0)
  private readonly fill = new HemisphereLight(0xaedfff, 0x837199, .23)
  private readonly projection = new Matrix4()
  private readonly storm = uniform(0)
  private readonly poison = uniform(0)
  private readonly environment
  private readonly shadows
  private readonly pipeline
  private readonly beauty
  private readonly occlusion
  private readonly halo
  private readonly masterLight
  private interior?: Scene
  private indoorIntensity = 1
  private compiling=Promise.resolve()

  static async create(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera, budget: RenderBudget) {
    await renderer.init()
    return new Cinema(renderer, scene, camera, budget)
  }

  private constructor(private readonly renderer: WebGPURenderer, private readonly exterior: Scene,
    private readonly camera: PerspectiveCamera, budget: RenderBudget) {
    const {tier,mobile}=budget
    const high = tier === 'high', low = tier === 'low'
    renderer.toneMapping = ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.15
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFShadowMap
    this.environment = radiance(renderer, high ? 1024 : 512)
    this.masterLight = radiance(renderer, 256, true)
    exterior.environment = this.environment.texture
    this.key.position.copy(sun).multiplyScalar(300)
    this.rim.position.set(-.65,.21,-1)
    this.bounce.position.set(.79,.68,-.59)
    this.key.castShadow = true
    const shadow = this.key.shadow
    shadow.mapSize.setScalar(budget.shadowSize)
    shadow.camera.far = 1300
    shadow.camera.updateProjectionMatrix()
    shadow.normalBias = .014
    shadow.bias = -.000006
    shadow.radius = 1.35
    this.shadows = new CSMShadowNode(this.key, {
      cascades: budget.cascades, maxFar: high ? 260 : mobile ? 145 : 190, lightMargin: 115,
    })
    this.shadows.fade = high
    shadow.shadowNode = this.shadows
    exterior.add(this.key, this.key.target, this.fill, this.rim, this.bounce)

    const lower = positionWorld.y.negate().smoothstep(8, 53)
    const range = positionWorld.distance(cameraPosition).div(640)
    const density = lower.mul(2.8).add(this.storm.mul(.65)).add(1)
    const haze = range.mul(range,density).add(lower.mul(.92)).negate().exp().oneMinus()
    const tint = mix(vec3(.59, .73, .82), vec3(.21, .34, .46), this.storm)
    exterior.fogNode = fog(mix(tint, vec3(.28, .57, .44), this.poison.mul(.52)), haze)

    this.pipeline = new RenderPipeline(renderer)
    this.beauty = pass(exterior, camera, { samples: high ? renderer.samples : 0 })
    // r187 includes color space in WebGPU pipeline keys. Label the linear HDR
    // pass like compileAsync's framebuffer so it reuses the prepared pipelines.
    this.beauty.renderTarget.texture.colorSpace=LinearSRGBColorSpace
    const color = this.beauty.getTextureNode('output')
    let rgb = color.rgb
    if (!mobile) {
      // FXAANode declares a vec4 output in Three, but the r187 addon types erase it.
      if (!low) rgb = (fxaa(color) as unknown as Node<'vec4'>).rgb
      // @ts-expect-error r187 supports null for normals reconstructed from depth; typings omit it.
      this.occlusion = ao(this.beauty.getTextureNode('depth'), null, camera)
      this.occlusion.resolutionScale = .5
      this.occlusion.samples.value = high ? 12 : low ? 4 : 8
      this.occlusion.radius.value = 1.15
      this.occlusion.thickness.value = 1.25
      // Fade distant silhouettes into the atmosphere before they become stippled.
      const distant = this.beauty.getViewZNode().negate().smoothstep(140, 265)
      rgb = rgb.mul(mix(this.occlusion.getTextureNode().r.mul(.91).add(.09), 1, distant))
      if (!low) {
        this.halo = bloom(color, .13, .27, 3)
        this.halo.setResolutionScale(.5)
        rgb = rgb.add(this.halo.rgb)
      }
    }
    const edge = screenUV.sub(.5).length().smoothstep(.22, .74)
    const vignette = edge.mul(.15).oneMinus()
    const cast = mix(vec3(1), vec3(.76, 1.03, .86), edge.mul(this.poison))
    const graded = rgb.mul(vec3(1.03,1,.975)).max(0).pow(1.085)
    this.pipeline.outputNode = vec4(graded.mul(vignette, cast), color.a)
  }

  setScale(scale:number){
    this.beauty.setResolutionScale(scale)
    if(this.occlusion)this.occlusion.resolutionScale = scale * .5
    this.halo?.setResolutionScale(scale * .5)
  }

  prepareExterior(root:Object3D){
    // Serialize first-use material compilation against the actual scene lights.
    return this.compiling=this.compiling.then(()=>this.renderer.compileAsync(root,this.camera,this.exterior))
  }

  prepareInterior(scene:Scene){
    this.interior=scene
    this.indoorIntensity=scene.environmentIntensity
    scene.environment=this.masterLight.texture
    scene.environmentIntensity=.34
    // Compile at the hatch while the deck is still playable. Use the renderer's
    // private HDR framebuffer, never the live pass that GTAO/Bloom sample.
    const view=this.camera.clone()
    view.clearViewOffset();view.position.set(0,5.66,9);view.lookAt(0,3,-6)
    view.fov=110;view.near=.07;view.updateProjectionMatrix()
    // compileAsync temporarily redirects rendering until its first yield. Let
    // the current exterior render finish before touching the renderer state.
    return this.compiling=this.compiling.then(()=>this.renderer.compileAsync(scene,view))
  }

  draw(scene: Scene, storm: number, poison: number, shrine?: Vector3Like): void {
    // Warm reflected light off the pale terrace, including while approaching on foot.
    const terrace = shrine ? 1-MathUtils.smoothstep(this.camera.position.distanceTo(shrine), 42, 78) : 0
    if(this.occlusion)this.occlusion.scale.value = scene===this.exterior?2.1-.75*terrace:1.45
    this.bounce.intensity = 2.8*terrace*(1-.8*storm)
    if (scene === this.exterior) {
      this.storm.value = storm
      this.key.intensity = 6.2 - 4.85 * storm
      this.rim.intensity = 2.1 - .87 * storm
      scene.environmentIntensity = .41 - .16 * storm
      if (!this.projection.equals(this.camera.projectionMatrix)) {
        if (this.shadows.camera) this.shadows.updateFrustums()
        this.projection.copy(this.camera.projectionMatrix)
      }
    }
    this.poison.value = poison
    this.beauty.scene = scene
    this.pipeline.render()
  }

  releaseInterior(): void {
    if (this.interior?.environment === this.masterLight.texture) {
      this.interior.environment = null
      this.interior.environmentIntensity = this.indoorIntensity
    }
    this.interior = undefined
    this.beauty.scene = this.exterior
  }

  dispose(): void {
    this.releaseInterior()
    this.pipeline.dispose()
    this.halo?.dispose()
    this.occlusion?.dispose()
    this.beauty.dispose()
    this.exterior.remove(this.key, this.key.target, this.fill, this.rim, this.bounce)
    this.exterior.fogNode = null
    this.exterior.environment = null
    this.environment.dispose()
    this.masterLight.dispose()
    for (const light of this.shadows.lights) light.shadow?.dispose()
    this.shadows.dispose()
    this.key.dispose()
    this.bounce.dispose()
    this.rim.dispose()
    this.fill.dispose()
  }
}
