import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getHealth, predict, type Health, type Prediction } from './api'
import { classColor, prettyLabel, type Sample } from './labels'

type Status = 'idle' | 'loading' | 'done' | 'error'

const ACCEPTED = ['image/png', 'image/jpeg', 'image/tiff', 'image/webp', 'image/bmp']
const TOP_N = 5

export default function App() {
  const [health, setHealth] = useState<Health | null | undefined>(undefined)
  const [samples, setSamples] = useState<Sample[]>([])
  const [preview, setPreview] = useState<string | null>(null)
  const [fileName, setFileName] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const [error, setError] = useState('')
  const [result, setResult] = useState<Prediction | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const requestId = useRef(0)

  useEffect(() => {
    getHealth().then(setHealth)
    fetch('/samples/manifest.json')
      .then((r) => (r.ok ? r.json() : []))
      .then((list: Sample[]) => setSamples(Array.isArray(list) ? list : []))
      .catch(() => setSamples([]))
  }, [])

  // Release object URLs when the preview changes.
  useEffect(() => {
    return () => {
      if (preview?.startsWith('blob:')) URL.revokeObjectURL(preview)
    }
  }, [preview])

  const colors = useMemo(() => {
    const classes = health?.classes ?? []
    return Object.fromEntries(classes.map((c, i) => [c, classColor(i, classes.length)]))
  }, [health])

  const classify = useCallback(async (blob: Blob, name: string, previewUrl: string) => {
    const id = ++requestId.current
    setPreview(previewUrl)
    setFileName(name)
    setResult(null)
    setError('')
    setShowAll(false)
    setStatus('loading')
    try {
      const r = await predict(blob, name)
      if (id !== requestId.current) return
      setResult(r)
      setStatus('done')
      if (!health) getHealth().then(setHealth)
    } catch (e) {
      if (id !== requestId.current) return
      setError(e instanceof Error ? e.message : 'Prediction failed.')
      setStatus('error')
    }
  }, [health])

  const handleFile = (file: File | undefined) => {
    if (!file) return
    if (file.type && !ACCEPTED.includes(file.type)) {
      setError(`Unsupported file type: ${file.type}. Use PNG, JPEG, TIFF, WebP or BMP.`)
      setStatus('error')
      return
    }
    classify(file, file.name, URL.createObjectURL(file))
  }

  // Paste a screenshot straight from the clipboard (Ctrl+V / Cmd+V).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith('image/'))
      const file = item?.getAsFile()
      if (file) classify(file, 'pasted-screenshot.png', URL.createObjectURL(file))
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [classify])

  const handleSample = async (s: Sample) => {
    const url = `/samples/${s.file}`
    try {
      const blob = await (await fetch(url)).blob()
      classify(blob, s.file, url)
    } catch {
      setError('Could not load the sample image.')
      setStatus('error')
    }
  }

  const size = health?.input_size
  const nClasses = health?.classes.length
  const scores = result ? (showAll ? result.scores : result.scores.slice(0, TOP_N)) : []

  return (
    <div className="page">
      <header>
        <h1>Satellite scene classifier</h1>
        <p className="subtitle">
          {health
            ? `Upload, drop or paste a satellite image (a Google Maps screenshot works). The ${health.dataset ?? ''} model predicts one of ${nClasses} scene types.`
            : 'Upload, drop or paste a satellite image to classify it.'}
        </p>
        <div className="pills">
          <span className={`pill ${health ? 'ok' : health === null ? 'bad' : ''}`}>
            {health === undefined ? 'Checking API…' : health ? 'API ready' : 'API offline'}
          </span>
          {health && (
            <span className="pill">
              {nClasses} classes · {size}×{size} input
              {health.test_accuracy != null
                ? ` · ${(health.test_accuracy * 100).toFixed(1)}% test accuracy`
                : health.val_accuracy != null
                  ? ` · ${(health.val_accuracy * 100).toFixed(1)}% validation accuracy`
                  : ''}
              {health.checkpoint && ` · checkpoint: ${health.checkpoint}`}
            </span>
          )}
        </div>
      </header>

      <main className="grid">
        <section className="card">
          <div
            className={`dropzone ${dragging ? 'dragging' : ''}`}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              handleFile(e.dataTransfer.files[0])
            }}
            role="button"
            tabIndex={0}
            aria-label="Upload a satellite image"
          >
            {preview ? (
              <img src={preview} alt={fileName} className="preview" />
            ) : (
              <div className="placeholder">
                <strong>Drop an image here</strong>
                <span>click to choose a file, or paste a screenshot (Ctrl+V)</span>
              </div>
            )}
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPTED.join(',')}
              hidden
              onChange={(e) => {
                handleFile(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </div>
          {fileName && <p className="filename">{fileName}</p>}

          {samples.length > 0 && (
            <>
              <h3>Or try a sample ({samples.length})</h3>
              <div className="samples">
                {samples.map((s) => (
                  <button
                    key={s.file}
                    className="sample"
                    onClick={() => handleSample(s)}
                    title={prettyLabel(s.label)}
                  >
                    <img src={`/samples/${s.file}`} alt={prettyLabel(s.label)} loading="lazy" />
                  </button>
                ))}
              </div>
            </>
          )}
        </section>

        <section className="card result" aria-live="polite">
          {status === 'idle' && <p className="muted">The prediction will appear here.</p>}
          {status === 'loading' && <p className="muted">Classifying…</p>}
          {status === 'error' && <p className="error">{error}</p>}
          {status === 'done' && result && (
            <>
              <p className="muted">Prediction</p>
              <h2 style={{ color: colors[result.label] ?? '#1b1f24' }}>{prettyLabel(result.label)}</h2>
              <p className="confidence">{(result.confidence * 100).toFixed(1)}% confidence</p>
              {result.confidence < 0.5 && (
                <p className="note">
                  Low confidence: the model isn't sure. Try zooming the map so one scene fills the image.
                </p>
              )}
              {result.resized && (
                <p className="note">
                  Your image was {result.original_size.width}×{result.original_size.height}
                  {result.cropped ? ', so it was centre-cropped to a square and' : ', so it was'} resized to{' '}
                  {result.input_size}×{result.input_size}.
                </p>
              )}
              <ul className="bars">
                {scores.map((s) => {
                  const pct = s.probability * 100
                  return (
                    <li key={s.label}>
                      <span className="bar-label" title={s.label}>
                        {prettyLabel(s.label)}
                      </span>
                      <span className="bar-track">
                        <span
                          className="bar-fill"
                          style={{ width: `${pct}%`, background: colors[s.label] ?? '#888' }}
                        />
                      </span>
                      <span className="bar-value">{pct < 0.1 && pct > 0 ? '<0.1' : pct.toFixed(1)}%</span>
                    </li>
                  )
                })}
              </ul>
              {result.scores.length > TOP_N && (
                <button className="link" onClick={() => setShowAll((v) => !v)}>
                  {showAll ? `Show top ${TOP_N} only` : `Show all ${result.scores.length} classes`}
                </button>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  )
}
