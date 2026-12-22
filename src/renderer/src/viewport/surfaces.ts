import {
  CanvasTexture,
  LineBasicMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture
} from 'three'

const TEXTURE_SEED = 20261222
const GRAIN_TILE_M = { along: 2, across: 0.8 }
export const FLOOR_TILE_M = 2.4

function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function drawn(
  width: number,
  height: number,
  draw: (context: CanvasRenderingContext2D, random: () => number) => void
): Texture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (context !== null) {
    draw(context, seeded(TEXTURE_SEED))
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.anisotropy = 8
  return texture
}

function grainLines(
  context: CanvasRenderingContext2D,
  random: () => number,
  area: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  count: number,
  strength: number
): void {
  for (let line = 0; line < count; line += 1) {
    const y = area.y + random() * area.height
    const bend = (random() - 0.5) * 16
    context.globalAlpha = (0.05 + random() * 0.2) * strength
    context.lineWidth = 0.5 + random() * 2
    for (const wrap of [-area.height, 0, area.height]) {
      context.beginPath()
      context.moveTo(area.x, y + wrap)
      context.bezierCurveTo(
        area.x + area.width * 0.33,
        y + wrap + bend,
        area.x + area.width * 0.66,
        y + wrap - bend,
        area.x + area.width,
        y + wrap
      )
      context.stroke()
    }
  }
  context.globalAlpha = 1
}

function woodGrain(): Texture {
  return drawn(1024, 512, (context, random) => {
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, 1024, 512)
    context.strokeStyle = '#8a5a2a'
    grainLines(context, random, { x: 0, y: 0, width: 1024, height: 512 }, 200, 0.7)
  })
}

function floorBoards(): Texture {
  const size = 1024
  const rows = 12
  return drawn(size, size, (context, random) => {
    const rowHeight = size / rows
    for (let row = 0; row < rows; row += 1) {
      const y = row * rowHeight
      const joint = random() * size
      const split = joint + size * (0.38 + random() * 0.24)
      for (const [from, to] of [
        [joint, split],
        [split, joint + size]
      ]) {
        const tone = 0.965 + random() * 0.05
        const color = [205, 176, 138].map((channel) => Math.round(Math.min(255, channel * tone)))
        const seed = Math.floor(random() * 1e9)
        for (const wrap of [0, -size]) {
          const board = { x: from + wrap, y, width: to - from, height: rowHeight }
          context.save()
          context.beginPath()
          context.rect(board.x, board.y, board.width, board.height)
          context.clip()
          context.fillStyle = `rgb(${color.join(',')})`
          context.fillRect(board.x, board.y, board.width, board.height)
          context.strokeStyle = '#94744c'
          grainLines(context, seeded(seed), board, 18, 0.6)
          context.fillStyle = 'rgba(92, 66, 36, 0.22)'
          context.fillRect(board.x, board.y, 1.5, board.height)
          context.restore()
        }
      }
      context.fillStyle = 'rgba(92, 66, 36, 0.22)'
      context.fillRect(0, y, size, 1.5)
    }
  })
}

function surfaceMaterial(options: ConstructorParameters<typeof MeshStandardMaterial>[0]): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    ...options
  })
  const grain = woodGrain()
  material.onBeforeCompile = (shader) => {
    shader.uniforms.grainMap = { value: grain }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec2 grain;\nattribute vec3 surface;\nvarying vec2 vGrain;\nvarying vec3 vSurface;'
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvGrain = grain / vec2(${GRAIN_TILE_M.along.toFixed(2)}, ${GRAIN_TILE_M.across.toFixed(2)});\nvSurface = surface;`
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform sampler2D grainMap;\nvarying vec2 vGrain;\nvarying vec3 vSurface;'
      )
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), texture2D(grainMap, vGrain).rgb, vSurface.x);'
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = vSurface.z;'
      )
      .replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\nmetalnessFactor = vSurface.y;'
      )
  }
  material.customProgramCacheKey = () => 'mebo-surface'
  return material
}

const DIMMED = { transparent: true, opacity: 0.16, depthWrite: false } as const

export interface Surfaces {
  readonly solid: MeshStandardMaterial
  readonly dimmed: MeshStandardMaterial
  readonly picked: MeshStandardMaterial
  readonly lines: LineBasicMaterial
  readonly floor: MeshStandardMaterial
}

let shared: Surfaces | null = null

export function surfaces(): Surfaces {
  shared ??= {
    solid: surfaceMaterial({}),
    dimmed: surfaceMaterial(DIMMED),
    picked: surfaceMaterial({ emissive: '#ff9d1f', emissiveIntensity: 0.45 }),
    lines: new LineBasicMaterial({ vertexColors: true }),
    floor: new MeshStandardMaterial({ map: floorBoards(), roughness: 0.8 })
  }
  return shared
}
