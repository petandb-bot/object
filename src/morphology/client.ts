import type { Features } from '../analysis/features'
import type { AnalysisPreview, Request, Response } from './protocol'
import type { FormData, MorphSettings } from './types'

interface Job {
  request: Extract<Request, { type: 'form' }>
  resolve: (value: FormData | undefined) => void
  reject: (error: Error) => void
}

export class MorphologyClient {
  private worker: Worker
  private revision = 0
  private nextId = 0
  private waiting?: Job
  private active?: Job
  private failed?: Error

  constructor(private update: (preview: AnalysisPreview | undefined) => void) {
    this.worker = new Worker(new URL('../workers/morphology.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = ({ data }: MessageEvent<Response>) => {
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
    this.worker.onerror = () => {
      const error = new Error('The morphology worker is unavailable.')
      this.failed = error
      this.active?.reject(error)
      this.waiting?.reject(error)
      this.active = this.waiting = undefined
      this.update(undefined)
    }
  }

  analyze(features: Features, compact: boolean) {
    this.waiting?.resolve(undefined)
    this.waiting = undefined
    this.update(undefined)
    const request: Request = { type: 'analysis', revision: ++this.revision, features, compact }
    this.worker.postMessage(request)
  }

  cancelPending() {
    this.waiting?.resolve(undefined)
    this.waiting = undefined
  }

  generate(settings: MorphSettings) {
    if (this.failed) return Promise.reject(this.failed)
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
    if (this.active || !this.waiting) return
    this.active = this.waiting
    this.waiting = undefined
    this.worker.postMessage(this.active.request)
  }
}
