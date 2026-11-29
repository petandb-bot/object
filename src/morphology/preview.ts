import type { AnalysisPreview } from './protocol'

export function drawAnalysis(canvas: HTMLCanvasElement, preview: AnalysisPreview) {
  const { width, height, labels, voidness, regions, links } = preview
  canvas.width = width * 4
  canvas.height = height * 4
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  for (let i = 0; i < labels.length; i++) {
    const hue = (labels[i] * 137.5 + 25) % 360
    ctx.fillStyle = voidness[i] > 0.38 ? '#172832' : `hsl(${hue} 36% 44%)`
    ctx.fillRect((i % width) * 4, Math.floor(i / width) * 4, 4, 4)
  }
  ctx.fillStyle = '#1119'
  for (const region of regions)
    for (const i of region.boundary) ctx.fillRect((i % width) * 4, Math.floor(i / width) * 4, 4, 4)
  ctx.strokeStyle = '#e5d9b398'
  ctx.lineWidth = 0.9
  for (const link of links) {
    if (link.shared === 0 || link.affinity < 0.33) continue
    const a = regions[link.a].centroid,
      b = regions[link.b].centroid
    ctx.beginPath()
    ctx.moveTo(a[0] * canvas.width, a[1] * canvas.height)
    ctx.lineTo(b[0] * canvas.width, b[1] * canvas.height)
    ctx.stroke()
  }
  ctx.fillStyle = '#fff4d1'
  for (const { centroid } of regions)
    ctx.fillRect(centroid[0] * canvas.width - 1.5, centroid[1] * canvas.height - 1.5, 3, 3)
}
