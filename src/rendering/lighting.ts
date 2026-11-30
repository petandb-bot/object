export type Lighting = keyof typeof illumination
export interface LightingState {
  preset: Lighting | 'auto'
  exposure: number
  reflection: number
  azimuth: number
}

type RigLight = [color: number, intensity: number, x: number, y: number, z: number]
interface Rig {
  ambient: number
  environment: number
  key: RigLight
  fill: RigLight
  rim: RigLight
  response?: [direct: number, reflected: number, coat: number]
  hemisphere?: [sky: number, ground: number]
}

const off: RigLight = [0xffffff, 0, 0, 1, 1]
export const baseExposure = 1.18
export const defaultLighting: Readonly<LightingState> = {
  preset: 'auto',
  exposure: 0,
  reflection: 1,
  azimuth: 0,
}

export const illumination = {
  studio: {
    ambient: 1.46,
    environment: 0.45,
    key: [0xffead4, 2.65, -3, 4, 4],
    fill: [0xdde7ef, 0.85, 4, 1, 3],
    rim: [0xffdeb9, 2.2, 1, 4, -4],
  },
  neutral: {
    ambient: 1.15,
    environment: 0.45,
    key: [0xfffaf2, 2.7, -3, 4, 5],
    fill: [0xe7efff, 0.77, 4, 1, 3],
    rim: [0xdfeaff, 1.2, 1, 4, -4],
  },
  soft: {
    ambient: 1.7,
    environment: 0.56,
    key: [0xfff5e8, 1.85, -3, 5, 5],
    fill: [0xe9f1ff, 0.9, 4, 2, 4],
    rim: [0xffeedb, 0.91, 1, 3, -4],
  },
  grazing: {
    ambient: 0.82,
    environment: 0.42,
    key: [0xf4faff, 3.25, -5, 1.4, 2],
    fill: [0xffebd9, 0.43, 4, 1, 4],
    rim: [0xddebff, 1.5, 1, 5, -4],
  },
  backlit: {
    ambient: 0.95,
    environment: 0.6,
    key: [0xe9f2ff, 1.15, -3, 4, 4],
    fill: [0xfff0e2, 0.49, 4, 1, 3],
    rim: [0xffedcc, 3.65, 1, 4, -5],
  },
  diffuse: {
    ambient: 1.23,
    environment: 0.52,
    key: [0xffebd9, 1.65, -3, 5, 5],
    fill: [0xecefff, 0.94, 4, 2, 3],
    rim: off,
    response: [0.35, 0.47, 0.16],
    hemisphere: [0xf4ede3, 0x63594c],
  },
  archive: {
    ambient: 1.32,
    environment: 0.44,
    key: [0xffffff, 1.18, -3, 3, 5],
    fill: [0xffffff, 1.06, 4, 2, 4],
    rim: [0xffffff, 0.32, 1, 3, -4],
    response: [0.24, 0.31, 0.08],
    hemisphere: [0xeeeeee, 0x707070],
  },
  single: {
    ambient: 0.54,
    environment: 0.24,
    key: [0xfff6ed, 3.12, -4, 3, 2],
    fill: off,
    rim: off,
    response: [0.78, 0.58, 0.62],
  },
  underlight: {
    ambient: 0.8,
    environment: 0.4,
    key: [0xffeddd, 2.84, -2, -4, 3],
    fill: [0xe7f1ff, 0.71, 3, 3, 4],
    rim: [0xe9f1fa, 0.48, 0, -3, -3],
    response: [0.63, 0.65, 0.43],
  },
  strip: {
    ambient: 0.74,
    environment: 0.31,
    key: [0xfff5e8, 14, -3, 2, 4],
    fill: [0xe6efff, 1.02, 3, 3, 4],
    rim: off,
    response: [1, 0.48, 0.78],
  },
  raw: { ambient: 0, environment: 0, key: off, fill: off, rim: off, response: [0, 0, 0] },
} satisfies Record<string, Rig>

const auto: Partial<Record<string, Lighting>> = {
  aggregate: 'neutral',
  negative: 'grazing',
  remains: 'grazing',
  reverse: 'backlit',
  cast: 'soft',
  effigy: 'soft',
}

export function lightingFor(state: LightingState, engine?: string) {
  return state.preset === 'auto' ? (auto[engine ?? ''] ?? 'studio') : state.preset
}

export function lightResponse(preset: Lighting, reflection: number) {
  const rig: Rig = illumination[preset]
  const amount = Math.min(1, Math.max(0, reflection))
  const [direct, reflected, coat] = rig.response ?? [1, 1, 1]
  return [direct * amount, reflected * amount, coat * amount] as const
}
