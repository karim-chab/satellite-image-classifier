export type Score = { label: string; probability: number }

export type Prediction = {
  label: string
  confidence: number
  scores: Score[]
  original_size: { width: number; height: number }
  input_size: number
  resized: boolean
  cropped: boolean
}

export type Health = {
  model_loaded: boolean
  dataset: string | null
  input_size: number
  test_accuracy: number | null
  val_accuracy: number | null
  checkpoint: string | null
  classes: string[]
}

// Defaults to the Vite dev proxy. Set VITE_API_URL (e.g. http://localhost:8000)
// to call the API directly, such as in a production build.
const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api'

export async function predict(file: Blob, filename = 'image.png'): Promise<Prediction> {
  const body = new FormData()
  body.append('file', file, filename)
  const res = await fetch(`${API_URL}/predict`, { method: 'POST', body })
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`
    try {
      const data = await res.json()
      if (typeof data?.detail === 'string') detail = data.detail
    } catch {
      /* not JSON */
    }
    throw new Error(detail)
  }
  return res.json()
}

export async function getHealth(): Promise<Health | null> {
  try {
    const res = await fetch(`${API_URL}/health`)
    if (!res.ok) return null
    const data = (await res.json()) as Health
    return data.model_loaded ? data : null
  } catch {
    return null
  }
}
