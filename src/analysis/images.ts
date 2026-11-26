import type { PixelData } from './features'

export function pixels(image: CanvasImageSource, width: number, height: number): PixelData {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', {willReadFrequently: true})
  if (!context) throw new Error('The browser cannot read image pixels.')
  context.drawImage(image, 0, 0, width, height)
  return {width, height, rgba: context.getImageData(0, 0, width, height).data}
}

export function fitSize(ratio: number, longEdge: number): [number, number] {
  return ratio >= 1 ? [longEdge, Math.max(2, Math.round(longEdge / ratio))] :
    [Math.max(2, Math.round(longEdge * ratio)), longEdge]
}

export async function decodeImage(url: string): Promise<HTMLImageElement> {
  const image = new Image()
  image.src = url
  await image.decode()
  if (!image.naturalWidth || !image.naturalHeight) throw new Error('The image has no readable pixels.')
  return image
}
