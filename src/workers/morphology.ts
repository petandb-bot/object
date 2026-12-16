import { refineDepth } from '../analysis/depth'
import { decompose, type RegionMap } from '../analysis/regions'
import { FormationCache } from '../formation/cache'
import { aggregate } from '../morphology/aggregate'
import { negative } from '../morphology/negative'
import { remains } from '../morphology/remains'
import { reverse } from '../morphology/reverse'
import { castForm, effigyForm } from '../morphology/classics'
import { buildForm } from '../morphology/plan'
import type { Request, Response } from '../morphology/protocol'

const plans = { aggregate, negative, remains, reverse, cast: castForm, effigy: effigyForm }
let map: RegionMap | undefined
let revision = -1
let compact = false
const formation = new FormationCache()

function send(message: Response, transfer: Transferable[] = []) {
  self.postMessage(message, { transfer })
}

self.onmessage = ({ data }: MessageEvent<Request>) => {
  try {
    if (data.type === 'analysis') {
      map = undefined
      formation.clear()
      revision = data.revision
      compact = data.compact
      const start = performance.now()
      const photo = data.photo && refineDepth(data.photo.raster, data.photo.guide, compact ? 224 : 320)
      map = decompose(data.features, compact ? 51 : 68, photo)
      const { width, height, labels, voidness, links } = map
      const regions = map.regions.map(
        ({ id, centroid, direction, elongation, role, color, boundary }) => ({
          id,
          centroid,
          direction,
          elongation,
          role,
          color,
          boundary,
        }),
      )
      send({
        type: 'analysis',
        revision,
        preview: {
          width,
          height,
          labels,
          regions,
          voidness,
          links,
          depth: photo && {
            width: photo.width,
            height: photo.height,
            values: Uint8Array.from(photo.depth, (value) => Math.round(value * 255)),
          },
          analysisMs: performance.now() - start,
        },
      })
      return
    }
    if (!map || data.revision !== revision) throw new Error('Morphology analysis is unavailable.')
    const settings = data.settings
    const form =
      'formationSeed' in settings
        ? formation.build(map, settings, compact)
        : buildForm(map, settings, compact, plans[settings.engine])
    const transfer = form.parts.flatMap((part) => [
      part.positions.buffer,
      part.indices.buffer,
      part.appearance.buffer,
      part.materialData.buffer,
    ])
    send({ type: 'form', revision, id: data.id, form }, transfer)
  } catch (error) {
    send({
      type: 'error',
      revision: data.revision,
      id: data.type === 'form' ? data.id : undefined,
      message: error instanceof Error ? error.message : 'Morphology worker failed.',
    })
  }
}
