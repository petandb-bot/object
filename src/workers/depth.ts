import { env, pipeline, RawImage, type DepthEstimationPipeline, type ProgressInfo } from '@huggingface/transformers'
import { MODEL, REVISION, type Backend, type DepthRequest, type DepthMessage } from '../analysis/protocol'

env.allowLocalModels = false
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.numThreads = 1
  env.backends.onnx.wasm.proxy = false
}

let model: DepthEstimationPipeline | undefined
let backend: Backend = 'wasm'
let gpuFailed = false
let activeId = 0
let pending: DepthRequest | undefined
let running = false

function send(message: DepthMessage) {
  if (message.id !== activeId) return
  if (message.type === 'result') self.postMessage(message, {transfer: [message.depth.buffer]})
  else self.postMessage(message)
}

const files = new Map<string, {loaded: number; total: number}>()
function progress(event: ProgressInfo) {
  if (event.status === 'progress') files.set(event.file, {loaded: event.loaded, total: event.total})
  if (event.status === 'done') files.delete(event.file)
  const totals = [...files.values()].reduce((sum, file) => [sum[0] + file.loaded, sum[1] + file.total], [0, 0])
  send({id: activeId, type: 'progress', backend, phase: 'loading', percent: totals[1] ? 100 * totals[0] / totals[1] : undefined})
}

async function infer(request: DepthRequest) {
  const {id, width, height, rgba} = request
  const out = new Uint8Array(width * height * 3)
  for (let i = 0; i < width * height; i++) {
    out[i * 3] = rgba[i * 4]
    out[i * 3 + 1] = rgba[i * 4 + 1]
    out[i * 3 + 2] = rgba[i * 4 + 2]
  }
  const input = new RawImage(out, width, height, 3)
  const gpu = (navigator as Navigator & {gpu?: {requestAdapter(): Promise<object | null>}}).gpu
  let available = false
  if (!gpuFailed && !model && gpu) {
    try { available = Boolean(await gpu.requestAdapter()) } catch { gpuFailed = true }
  }
  const attempts: Backend[] = model ? (backend === 'webgpu' ? ['webgpu', 'wasm'] : ['wasm']) :
    available ? ['webgpu', 'wasm'] : ['wasm']
  for (const device of attempts) {
    if (id !== activeId) return
    backend = device
    try {
      if (!model) {
        files.clear()
        send({id, type: 'progress', backend, phase: 'loading'})
        model = await pipeline<'depth-estimation'>('depth-estimation', MODEL, {
          device, dtype: device === 'webgpu' ? 'fp32' : 'q8', revision: REVISION, progress_callback: progress,
        })
      }
      if (id !== activeId) return
      send({id, type: 'progress', backend, phase: 'inference'})
      const inputs = await model.processor([input])
      const { predicted_depth: tensor } = await model.model(inputs)
      const [batch, height, width] = tensor.dims
      const [inputHeight, inputWidth] = inputs.pixel_values.dims.slice(-2)
      if (tensor.dims.length !== 3 || batch !== 1 || width !== inputWidth || height !== inputHeight ||
          !Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2 ||
          tensor.data.length !== width * height)
        throw new Error('The AI depth tensor does not match the preprocessed image.')
      const depth = Float32Array.from(tensor.data as Float32Array)
      send({id, type: 'result', backend, width, height, depth})
      return
    } catch (error) {
      const failed = model
      model = undefined
      await failed?.dispose().catch(() => undefined)
      if (device === 'webgpu') {
        gpuFailed = true
        send({id, type: 'progress', backend: 'wasm', phase: 'fallback'})
      } else {
        throw error
      }
    }
  }
}

self.onmessage = async (event: MessageEvent<DepthRequest>) => {
  pending = event.data
  activeId = pending.id
  if (running) return
  running = true
  while (pending) {
    const next = pending
    pending = undefined
    try {
      await infer(next)
    } catch (error) {
      console.error('Depth estimation failed', error)
      send({id: next.id, type: 'error', message: 'AI depth failed. Approximate depth is shown.'})
    }
  }
  running = false
}
