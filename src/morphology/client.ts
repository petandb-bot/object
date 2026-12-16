import type { Features } from '../analysis/features'
import type { AnalysisPreview, PhotoDepthInput, Request, Response, SculptureSettings } from './protocol'
import type { FormData } from './types'

interface Job {
  request: Extract<Request, { type: 'form' }>
  resolve: (value: FormData | undefined) => void
  reject: (error: Error) => void
}

export class MorphologyClient {
  private worker?: Worker
  private input?: { features: Features; compact: boolean; photo?: PhotoDepthInput }
  private revision = 0
  private nextId = 0
  private waiting?: Job
  private active?: Job

  constructor(private update: (preview: AnalysisPreview | undefined) => void) {}

  private start() {
    const worker = new Worker(new URL('../workers/morphology.ts', import.meta.url), { type: 'module' })
    this.worker = worker
    worker.onmessage = ({ data }: MessageEvent<Response>) => {
      if (this.worker !== worker) return
      if (data.type === 'analysis') {
        if (data.revision === this.revision) this.update(data.preview)
        return
      }
      if (data.type === 'error' && data.id === undefined) {
        if (data.revision === this.revision) this.update(undefined)
        return
      }
      if (!this.active || data.id !== this.active.request.id) return
      const job = this.active
      this.active = undefined
      if (data.revision !== this.revision) job.resolve(undefined)
      else if (data.type === 'error') job.reject(new Error(data.message))
      else job.resolve(data.form)
      this.flush()
    }
    worker.onerror = () => this.fail(worker)
    worker.onmessageerror = () => this.fail(worker)
    return worker
  }

  private fail(worker: Worker) {
    if (this.worker !== worker) return
    const error = new Error('The morphology worker stopped. Try the last edit again.')
    worker.terminate()
    this.worker = undefined
    this.active?.reject(error)
    this.waiting?.reject(error)
    this.active = this.waiting = undefined
    this.update(undefined)
  }

  analyze(features: Features, compact: boolean, photo?: PhotoDepthInput) {
    this.input = { features, compact, photo }
    this.waiting?.resolve(undefined)
    this.waiting = undefined
    this.update(undefined)
    const request: Request = { type: 'analysis', revision: ++this.revision, features, compact, photo }
    const worker = this.worker ?? this.start()
    try {
      worker.postMessage(request)
    } catch {
      this.fail(worker)
    }
  }

  cancelPending() {
    this.waiting?.resolve(undefined)
    this.waiting = undefined
  }

  generate(settings: SculptureSettings) {
    if (!this.worker && this.input) {
      try {
        this.analyze(this.input.features, this.input.compact, this.input.photo)
      } catch (error) {
        return Promise.reject(error)
      }
    }
    if (!this.worker) return Promise.reject(new Error('The morphology worker is unavailable.'))
    this.cancelPending()
    return new Promise<FormData | undefined>((resolve, reject) => {
      this.waiting = {
        request: { type: 'form', revision: this.revision, id: ++this.nextId, settings },
        resolve,
        reject,
      }
      this.flush()
    })
  }

  private flush() {
    if (!this.worker || this.active || !this.waiting) return
    this.active = this.waiting
    this.waiting = undefined
    try {
      this.worker.postMessage(this.active.request)
    } catch {
      this.fail(this.worker)
    }
  }
}
