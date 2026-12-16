import { depthSampler, type DepthField } from './depth'
import { clamp, type Features } from './features'

export type RegionRole =
  | 'Primary mass'
  | 'Secondary mass'
  | 'Surface'
  | 'Boundary'
  | 'Fiber source'
  | 'Void candidate'
  | 'Fragment'
  | 'Background residue'

export interface Region {
  id: number
  cells: number[]
  boundary: number[]
  area: number
  centroid: [number, number]
  bounds: [number, number, number, number]
  depth: number
  depthRange: [number, number]
  color: [number, number, number]
  contrast: number
  texture: number
  edge: number
  curvature: number
  direction: number
  elongation: number
  compactness: number
  importance: number
  voidness: number
  prominence?: number
  role: RegionRole
}

export interface RegionLink {
  a: number
  b: number
  shared: number
  boundary: number
  distance: number
  depthGap: number
  colorGap: number
  alignment: number
  affinity: number
  occlusion?: { near: number; confidence: number }
}

export interface RegionMap {
  width: number
  height: number
  aspect: number
  labels: Uint16Array
  regions: Region[]
  links: RegionLink[]
  depth: Float32Array
  color: Float32Array
  edge: Float32Array
  texture: Float32Array
  voidness: Float32Array
  photo?: DepthField
  occlusion?: Float32Array
}

export function regionCell(map: Pick<RegionMap, 'width' | 'height'>, u: number, v: number) {
  return (
    Math.min(map.height - 1, Math.floor(clamp(v) * map.height)) * map.width +
    Math.min(map.width - 1, Math.floor(clamp(u) * map.width))
  )
}

function reduceChannels(f: Features, width: number, height: number) {
  const size = width * height
  const depth = new Float32Array(size)
  const color = new Float32Array(size * 3)
  const edge = new Float32Array(size)
  const contrast = new Float32Array(size)
  const texture = new Float32Array(size)
  const gradient = new Float32Array(size)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const x0 = Math.floor((x * f.width) / width)
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * f.width) / width))
      const y0 = Math.floor((y * f.height) / height)
      const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * f.height) / height))
      const weight = 1 / ((x1 - x0) * (y1 - y0))
      for (let sy = y0; sy < y1; sy++)
        for (let sx = x0; sx < x1; sx++) {
          const source = sy * f.width + sx
          depth[i] += f.depth[source] * weight
          edge[i] += f.edge[source] * weight
          contrast[i] += f.contrast[source] * weight
          texture[i] += f.texture[source] * weight
          gradient[i] += f.gradient[source] * weight
          for (let k = 0; k < 3; k++) color[i * 3 + k] += f.color[source * 3 + k] * weight
        }
    }
  }
  return { depth, color, edge, contrast, texture, gradient }
}

export function decompose(f: Features, limit = 68, photo?: DepthField): RegionMap {
  const scale = Math.min(1, limit / Math.max(f.width, f.height))
  const width = Math.max(4, Math.round(f.width * scale))
  const height = Math.max(4, Math.round(f.height * scale))
  const count = width * height
  const { depth, color, edge, contrast, texture, gradient } = reduceChannels(f, width, height)
  const occlusion = photo && new Float32Array(count)
  const barrier = photo && new Float32Array(count)
  const prominence = photo && new Float32Array(count)
  if (photo && barrier && occlusion && prominence) {
    const fine = depthSampler(photo.width, photo.height, photo.depth)
    const broad = depthSampler(photo.width, photo.height, photo.global)
    const edge = depthSampler(photo.width, photo.height, photo.boundary)
    const hidden = depthSampler(photo.width, photo.height, photo.occluded)
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = y * width + x,
          u = (x + 0.5) / width,
          v = (y + 0.5) / height
        const value = fine(u, v)
        let group = value * 2,
          n = 2
        let strongest = 0,
          behind = 0
        for (const dy of [-0.34, 0, 0.34])
          for (const dx of [-0.34, 0, 0.34]) {
            const a = u + dx / width,
              b = v + dy / height
            const neighbor = fine(a, b)
            if (Math.abs(neighbor - value) < 0.12) {
              group += neighbor
              n++
            }
            strongest = Math.max(strongest, edge(a, b))
            behind = Math.max(behind, hidden(a, b))
          }
        depth[i] = group / n
        barrier[i] = strongest
        occlusion[i] = behind
        prominence[i] = clamp((value - broad(u, v)) * 1.4 + (value - 0.28) * 0.62)
      }
  }
  const voidness = new Float32Array(count)
  const curvature = new Float32Array(count)
  const depthAt = (x: number, y: number) =>
    depth[clamp(y, 0, height - 1) * width + clamp(x, 0, width - 1)]
  const edgeAt = (x: number, y: number) =>
    edge[clamp(y, 0, height - 1) * width + clamp(x, 0, width - 1)]

  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const distance = Math.max(2, Math.round(Math.min(width, height) * 0.14))
      const d = depth[i]
      const wall = (dx: number, dy: number) => {
        let high = d
        for (let r = 1; r <= distance; r++) high = Math.max(high, depthAt(x + dx * r, y + dy * r))
        return high - d
      }
      const gap = Math.max(Math.min(wall(1, 0), wall(-1, 0)), Math.min(wall(0, 1), wall(0, -1)))
      const ring = (depthAt(x - 3, y) + depthAt(x + 3, y) + depthAt(x, y - 3) + depthAt(x, y + 3)) / 4
      curvature[i] = clamp(Math.abs(ring - d) * 3)
      voidness[i] = clamp(
        gap * 2.9 +
          Math.max(0, ring - d) * 1.45 +
          (1 - d) * gradient[i] * 0.3 +
          (occlusion?.[i] ?? 0) * 0.34,
      )
    }

  const contacts: { a: number; b: number; cost: number; discontinuity: number }[] = []
  const add = (a: number, b: number) => {
    const step = Math.abs(depth[a] - depth[b])
    const discontinuity = clamp((step - 0.05) * 5) * Math.max(barrier?.[a] ?? 0, barrier?.[b] ?? 0)
    contacts.push({
      a,
      b,
      discontinuity,
      cost:
        step * 2.4 +
        discontinuity * 0.58 +
        Math.hypot(
          color[a * 3] - color[b * 3],
          color[a * 3 + 1] - color[b * 3 + 1],
          color[a * 3 + 2] - color[b * 3 + 2],
        ) *
          0.9 +
        Math.max(gradient[a], gradient[b]) * 0.18 +
        (edge[a] + edge[b]) * 0.1 +
        Math.abs(voidness[a] - voidness[b]) * 0.21,
    })
  }
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (x + 1 < width) add(i, i + 1)
      if (y + 1 < height) add(i, i + width)
    }
  contacts.sort((a, b) => a.cost - b.cost)
  const parents = Int32Array.from({ length: count }, (_, i) => i)
  const size = new Int32Array(count).fill(1)
  const interior = new Float32Array(count)
  function root(i: number) {
    while (parents[i] !== i) {
      parents[i] = parents[parents[i]]
      i = parents[i]
    }
    return i
  }
  function merge(a: number, b: number, cost: number) {
    if (size[a] < size[b]) [a, b] = [b, a]
    parents[b] = a
    size[a] += size[b]
    interior[a] = Math.max(interior[a], interior[b], cost)
  }
  for (const { a, b, cost, discontinuity } of contacts) {
    const left = root(a),
      right = root(b)
    if (left === right || size[left] + size[right] > count * 0.34) continue
    if (
      cost <=
      Math.min(
        0.42,
        interior[left] + 1.1 / Math.sqrt(size[left]),
        interior[right] + 1.1 / Math.sqrt(size[right]),
      )
    )
      merge(left, right, cost)
  }
  const small = Math.max(5, Math.round(count * 0.01))
  const minimumDetail = Math.max(4, Math.ceil(small * 0.45))
  for (const { a, b, cost, discontinuity } of contacts) {
    const left = root(a), right = root(b)
    const smaller = Math.min(size[left], size[right])
    // Keep narrow, depth-supported regions while merging speckle from the depth estimate.
    if (left !== right && smaller < small && (discontinuity < 0.43 || smaller < minimumDetail))
      merge(left, right, cost)
  }

  const labels = new Uint16Array(count)
  const roots = new Map<number, number>()
  const cells: number[][] = []
  for (let i = 0; i < count; i++) {
    const r = root(i)
    if (!roots.has(r)) {
      roots.set(r, cells.length)
      cells.push([])
    }
    const id = roots.get(r)!
    labels[i] = id
    cells[id].push(i)
  }

  const boundaries = Array.from({ length: cells.length }, () => new Set<number>())
  const joins = new Map<
    number,
    { shared: number; barrier: number; forward: number; backward: number }
  >()
  for (const { a, b, cost, discontinuity } of contacts) {
    const left = labels[a],
      right = labels[b]
    if (left === right) continue
    boundaries[left].add(a)
    boundaries[right].add(b)
    const key = Math.min(left, right) * cells.length + Math.max(left, right)
    const join = joins.get(key) ?? { shared: 0, barrier: 0, forward: 0, backward: 0 }
    join.shared++
    join.barrier += cost
    const near = depth[a] > depth[b] ? left : right
    if (near === Math.min(left, right)) join.forward += discontinuity
    else join.backward += discontinuity
    joins.set(key, join)
  }

  let primary = 0
  const regions = cells.map((members, id): Region => {
    let sx = 0,
      sy = 0,
      sxx = 0,
      sxy = 0,
      syy = 0,
      d = 0,
      lo = 1,
      hi = 0,
      tex = 0,
      e = 0,
      c = 0,
      curve = 0,
      space = 0,
      foreground = 0
    let tx = 0,
      ty = 0
    const bounds: Region['bounds'] = [1, 1, 0, 0]
    const tone: Region['color'] = [0, 0, 0]
    for (const i of members) {
      const u = ((i % width) + 0.5) / width
      const v = (Math.floor(i / width) + 0.5) / height
      sx += u
      sy += v
      sxx += u * u
      sxy += u * v
      syy += v * v
      bounds[0] = Math.min(bounds[0], u)
      bounds[1] = Math.min(bounds[1], v)
      bounds[2] = Math.max(bounds[2], u)
      bounds[3] = Math.max(bounds[3], v)
      d += depth[i]
      lo = Math.min(lo, depth[i])
      hi = Math.max(hi, depth[i])
      for (let k = 0; k < 3; k++) tone[k] += color[i * 3 + k]
      const x = i % width,
        y = Math.floor(i / width)
      const gx = depthAt(x + 2, y) - depthAt(x - 2, y),
        gy = depthAt(x, y + 2) - depthAt(x, y - 2)
      tx += gy * gy - gx * gx
      ty -= 2 * gx * gy
      e +=
        0.76 * edge[i] +
        (0.24 * (edgeAt(x - 2, y) + edgeAt(x + 2, y) + edgeAt(x, y - 2) + edgeAt(x, y + 2))) / 4
      c += contrast[i]
      tex += texture[i]
      curve += curvature[i]
      space += voidness[i]
      foreground += prominence?.[i] ?? 0
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) boundaries[id].add(i)
    }
    const n = members.length
    const u = sx / n,
      v = sy / n,
      xx = sxx / n - u * u,
      yy = syy / n - v * v,
      xy = sxy / n - u * v
    const delta = Math.hypot(xx - yy, 2 * xy)
    const elongation = (xx + yy + delta + 0.0005) / (xx + yy - delta + 0.0005)
    const pca = 0.5 * Math.atan2(2 * xy, xx - yy)
    const direction = elongation > 1.55 ? pca : 0.5 * Math.atan2(ty, tx)
    const area = n / count,
      near = d / n,
      cavity = space / n,
      perimeter = boundaries[id].size
    const importance = Math.sqrt(area) * (0.51 + near * 0.63 + (c / n) * 0.47 + (e / n) * 0.2)
    const role: RegionRole =
      cavity > 0.23 && near < 0.6
        ? 'Void candidate'
        : near < 0.19 && e / n < 0.16
          ? 'Background residue'
          : elongation > 4 && area < 0.2
            ? 'Fiber source'
            : area > 0.09
              ? 'Secondary mass'
              : e / n > 0.28
                ? 'Boundary'
                : area < 0.023
                  ? 'Fragment'
                  : 'Surface'
    return {
      id,
      cells: members,
      boundary: [...boundaries[id]],
      area,
      centroid: [u, v],
      bounds,
      depth: near,
      depthRange: [lo, hi],
      color: [tone[0] / n, tone[1] / n, tone[2] / n],
      contrast: c / n,
      texture: tex / n,
      edge: e / n,
      curvature: curve / n,
      direction,
      elongation,
      compactness: clamp((4 * Math.PI * n) / Math.max(1, perimeter * perimeter)),
      importance,
      voidness: cavity,
      prominence: photo ? foreground / n : undefined,
      role,
    }
  })
  for (const r of regions) if (r.importance > regions[primary].importance) primary = r.id
  regions[primary].role = 'Primary mass'

  const links: RegionLink[] = []
  for (let a = 0; a < regions.length; a++)
    for (let b = a + 1; b < regions.length; b++) {
      const left = regions[a],
        right = regions[b]
      const join = joins.get(a * regions.length + b)
      const distance = Math.hypot(
        left.centroid[0] - right.centroid[0],
        left.centroid[1] - right.centroid[1],
      )
      if (!join && distance > 0.28) continue
      const depthGap = Math.abs(left.depth - right.depth)
      const colorGap = Math.hypot(...left.color.map((value, k) => value - right.color[k]))
      const alignment = Math.abs(Math.cos(left.direction - right.direction))
      const shared = join?.shared ?? 0
      const boundary = (join?.barrier ?? 0) / Math.max(1, shared)
      const affinity = clamp(
        0.75 +
          Math.min(0.34, shared / 35) +
          alignment * 0.16 -
          distance * 0.69 -
          depthGap * 0.81 -
          colorGap * 0.55 -
          boundary * 0.35,
      )
      const confidence = join
        ? clamp((Math.abs(join.forward - join.backward) / Math.max(3, shared)) * 2.4)
        : 0
      const occlusion =
        confidence > 0.06 && join
          ? { near: join.forward > join.backward ? a : b, confidence }
          : undefined
      links.push({
        a,
        b,
        distance,
        depthGap,
        colorGap,
        alignment,
        shared,
        boundary,
        affinity,
        occlusion,
      })
    }
  return {
    width,
    height,
    aspect: f.aspect,
    labels,
    regions,
    links,
    depth,
    color,
    edge,
    texture,
    voidness,
    photo,
    occlusion,
  }
}
