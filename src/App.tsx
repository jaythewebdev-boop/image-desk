import { useEffect, useRef, useState } from 'react'
import JSZip from 'jszip'
import { analyze, type Finding } from './lib/metadata'
import { BrandMark, Icon, UploadArt } from './Icons'

type Status = 'queued' | 'processing' | 'ready' | 'error'
interface Item {
  id: number
  file: File
  preview: string
  status: Status
  findings: Finding[]
  output?: Blob
  name?: string
  format?: string
  error?: string
}
let nextId = 0
const size = (n: number) => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB'
function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
async function clean(item: Item, keepIcc: boolean): Promise<Partial<Item>> {
  try {
    const result = analyze(new Uint8Array(await item.file.arrayBuffer()), { keepIcc, keepOrientation: true })
    if (!result.cleaned) throw new Error(result.note || 'Unable to read this image.')
    const verification = analyze(result.cleaned, { keepIcc, keepOrientation: true })
    if (!verification.cleaned || verification.findings.length) throw new Error('The output could not be verified.')
    const ext = result.format === 'jpeg' ? 'jpg' : result.format
    const mime = result.format === 'jpeg' ? 'image/jpeg' : 'image/' + result.format
    const base = item.file.name.replace(/\.[^.]+$/, '') || 'image'
    return { status: 'ready', findings: result.findings, format: result.format,
      output: new Blob([result.cleaned as BlobPart], { type: mime }), name: base + '_clean.' + ext }
  } catch (e) {
    return { status: 'error', error: e instanceof Error ? e.message : 'Processing failed.' }
  }
}

export default function App() {
  const [items, setItems] = useState<Item[]>([])
  const [keepIcc, setKeepIcc] = useState(true)
  const [drag, setDrag] = useState(false)
  const [guide, setGuide] = useState(false)
  const [results, setResults] = useState(false)
  const [cleaning, setCleaning] = useState(false)
  const [inspect, setInspect] = useState<number | null>(null)
  const [notice, setNotice] = useState('')
  const [zipping, setZipping] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const busy = useRef(false)
  const urls = useRef(new Set<string>())
  const dragDepth = useRef(0)
  const modal = useRef<HTMLDialogElement>(null)
  const detail = items.find(i => i.id === inspect)
  const ready = items.filter(i => i.status === 'ready' && i.output)
  const pending = items.filter(i => i.status === 'queued')
  const count = items.filter(i => i.status === 'error').length

  useEffect(() => () => { urls.current.forEach(url => URL.revokeObjectURL(url)) }, [])
  async function cleanImages() {
    if (busy.current || !pending.length) return
    busy.current = true
    setCleaning(true)
    try {
      for (const item of pending) {
        setItems(prev => prev.map(i => i.id === item.id ? { ...i, status: 'processing' } : i))
        const result = await clean(item, keepIcc)
        setItems(prev => prev.map(i => i.id === item.id ? { ...i, ...result } : i))
      }
    } finally {
      busy.current = false
      setCleaning(false)
    }
  }

  useEffect(() => {
    if (guide || results || inspect !== null) modal.current?.showModal()
    else modal.current?.close()
  }, [guide, results, inspect])

  function add(files: FileList | File[]) {
    const list = Array.from(files)
    const valid = list.filter(f => /\.(jpe?g|png|webp)$/i.test(f.name) && f.size <= 100 * 1024 * 1024)
    setNotice(valid.length !== list.length ? 'Some files were skipped. Use JPEG, PNG or WebP files up to 100 MB each.' : '')
    const additions = valid.map(file => {
      const preview = URL.createObjectURL(file)
      urls.current.add(preview)
      return { id: ++nextId, file, preview, status: 'queued' as const, findings: [] }
    })
    setItems(prev => [...prev, ...additions])
    if (input.current) input.current.value = ''
  }
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (e.clipboardData?.files.length) { e.preventDefault(); add(e.clipboardData.files) }
    }
    window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  }, [])

  function remove(id: number) {
    const item = items.find(i => i.id === id)
    if (item) { URL.revokeObjectURL(item.preview); urls.current.delete(item.preview) }
    setItems(prev => prev.filter(i => i.id !== id))
  }
  function clear() {
    urls.current.forEach(url => URL.revokeObjectURL(url))
    urls.current.clear()
    setItems([])
    setNotice('')
  }
  function changeIcc(value: boolean) {
    setKeepIcc(value)
    setItems(prev => prev.map(i => ({ id: i.id, file: i.file, preview: i.preview, status: 'queued', findings: [] })))
  }
  async function downloadAll() {
    if (!ready.length || zipping) return
    setZipping(true)
    try {
      const zip = new JSZip()
      const used = new Set<string>()
      ready.forEach(i => {
        let name = i.name!
        let n = 2
        while (used.has(name)) name = i.name!.replace(/(\.[^.]+)$/, '_' + n++ + '$1')
        used.add(name)
        zip.file(name, i.output!)
      })
      save(await zip.generateAsync({ type: 'blob' }), 'image-desk-cleaned.zip')
    } catch { setNotice('The ZIP could not be created. Try downloading files individually.') }
    finally { setZipping(false) }
  }
  function closeModal() { setGuide(false); setResults(false); setInspect(null) }
  return <>
    <header className="topbar">
      <div className="topbar-inner">
        <a className="brand" href="./"><BrandMark/><span>Image Desk</span></a>
        <div className="top-actions">
          <span className="local-pill"><span className="live-dot"/> Local processing</span>
          <button className="guide-button" onClick={() => setGuide(true)}><Icon name="help" size={19}/> <span>Guide</span></button>
        </div>
      </div>
    </header>
    <main className="shell">
      <section className="intro">
        <div className="eyebrow"><span className="eyebrow-line"/> IMAGE UTILITY</div>
        <h1>Image metadata cleaner</h1>
        <p>Remove embedded metadata from your images, privately in your browser.</p>
      </section>
      <div className="workspace">
        <section className={'drop-card' + (drag ? ' dragging' : '')}
          onDragEnter={e => { e.preventDefault(); dragDepth.current++; setDrag(true) }}
          onDragOver={e => e.preventDefault()}
          onDragLeave={e => { e.preventDefault(); dragDepth.current--; if (dragDepth.current <= 0) setDrag(false) }}
          onDrop={e => { e.preventDefault(); dragDepth.current = 0; setDrag(false); add(e.dataTransfer.files) }}>
          <div className="drop-inner">
            <UploadArt/>
            <h2>{drag ? 'Drop your images here' : 'Add your images'}</h2>
            <p>Drag and drop files here, or choose them from your device.</p>
            <button className="primary" onClick={() => input.current?.click()}><Icon name="upload" size={18}/> Choose images</button>
            <input ref={input} type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" multiple hidden onChange={e => e.target.files && add(e.target.files)}/>
            <div className="formats"><span>JPEG</span><span>PNG</span><span>WebP</span><i/> Up to 100 MB each</div>
          </div>
        </section>
        <aside className="settings-card">
          <div className="section-title"><span className="icon-tile"><Icon name="sliders" size={19}/></span><h2>Export settings</h2></div>
          <p className="settings-intro">Control what stays in your copies.</p>
          <div className="setting-row">
            <div><strong>Keep color profile</strong><p>Preserve embedded ICC color data.</p></div>
            <button className={'switch' + (keepIcc ? ' on' : '')} role="switch" aria-checked={keepIcc} aria-label="Keep color profile" disabled={cleaning} onClick={() => changeIcc(!keepIcc)}><span/></button>
          </div>
          <div className="setting-note"><Icon name="check" size={17}/><span>Display orientation is preserved</span></div>
          <div className="setting-note"><Icon name="check" size={17}/><span>Original image format retained</span></div>
        </aside>
      </div>
      {notice && <div className="notice" role="status">{notice}<button aria-label="Dismiss notice" onClick={() => setNotice('')}><Icon name="close" size={16}/></button></div>}
      <section className="queue-card">
        <div className="queue-header">
          <div className="section-title"><span className="icon-tile"><Icon name="layers" size={19}/></span><h2>Image queue</h2><span className="count">{items.length}</span></div>
          <div className="queue-actions">
            {items.length > 0 && <button className="text-button" onClick={clear}>Clear all</button>}
            <button className="primary clean-button" disabled={!pending.length || cleaning} onClick={cleanImages}><Icon name="spark" size={17}/>{cleaning ? 'Cleaning…' : 'Clean images'}</button>
            <button className="secondary" disabled={!ready.length} onClick={() => setResults(true)}><Icon name="check" size={17}/> View results</button>
            <button className="secondary" disabled={!ready.length || zipping || cleaning || pending.length > 0} onClick={downloadAll}><Icon name="download" size={17}/>{zipping ? 'Creating ZIP…' : 'Download ZIP'}</button>
          </div>
        </div>
        {items.length === 0 ? <div className="empty">
          <span className="empty-icon"><Icon name="image" size={26}/></span>
          <div><strong>No images yet</strong><p>Images you add will appear here with their processing status.</p></div>
        </div> : <div className="list">
          <div className="list-summary" aria-live="polite">{ready.length} of {items.length} ready{count ? ' · ' + count + ' failed' : ''}</div>
          {items.map(i => <div className="file-row" key={i.id}>
            <img className="thumb" src={i.preview} alt="" onError={e => { e.currentTarget.style.visibility = 'hidden' }}/>
            <div className="file-info"><strong title={i.file.name}>{i.file.name}</strong><span>{size(i.file.size)}{i.output ? ' · ' + size(i.output.size) + ' output' : ''}</span>{i.error && <span className="error-text">{i.error}</span>}</div>
            <span className={'status ' + i.status}>{i.status === 'ready' ? 'Verified' : i.status === 'error' ? 'Failed' : i.status === 'processing' ? 'Cleaning' : 'Awaiting clean'}</span>
            <div className="file-actions">{i.status === 'ready' && <><button className="icon-button" title="Inspect metadata" aria-label={'Inspect ' + i.file.name} onClick={() => setInspect(i.id)}><Icon name="eye" size={18}/></button><button className="icon-button" title="Download image" aria-label={'Download ' + i.file.name} onClick={() => save(i.output!, i.name!)}><Icon name="download" size={18}/></button></>}
            <button className="icon-button" aria-label={'Remove ' + i.file.name} onClick={() => remove(i.id)}><Icon name="close" size={17}/></button></div>
          </div>)}
        </div>}
      </section>
      <footer><Icon name="lock" size={16}/><span>Files stay on your device. Metadata removal does not guarantee platform labels will disappear.</span></footer>
    </main>
    <dialog ref={modal} onCancel={closeModal} onClose={closeModal} onClick={e => { if (e.target === e.currentTarget) closeModal() }}>
      <div className="dialog-content">
        <button className="icon-button dialog-close" aria-label="Close dialog" onClick={closeModal}><Icon name="close"/></button>
        {guide ? <>
          <div className="icon-tile"><Icon name="help"/></div><h2>Using Image Desk</h2>
          <ol className="guide-list"><li>Choose images, drag them onto the upload area, or paste files from your clipboard.</li><li>Click Clean images to process your files. Select View results for verification or the eye icon for metadata details.</li><li>Download individual copies or download all ready images as a ZIP.</li></ol>
          <p>JPEG, PNG and WebP image data is preserved without re-encoding. Display orientation is retained when available. Some metadata can include attribution or provenance information, so keep your originals.</p>
          <p>Removing file metadata cannot remove pixel watermarks or control how social platforms label content.</p>
        </> : results ? <>
          <div className="icon-tile success-tile"><Icon name="check"/></div><h2>Cleaning results</h2>
          <p role="status">{ready.length} of {items.length} images passed the metadata rescan.</p>
          <div className="result-list">
            {items.map(i => <div className="result-row" key={i.id}>
              <span className={'result-icon ' + (i.status === 'ready' ? 'passed' : '')}><Icon name={i.status === 'ready' ? 'check' : 'file'} size={17}/></span>
              <div><strong>{i.file.name}</strong><span>{i.status === 'ready'
                ? (i.findings.length ? 'Cleaned and verified · ' + i.findings.length + ' metadata groups removed' : 'Verified · no removable metadata detected')
                : i.status === 'error' ? 'Failed · ' + (i.error || 'Processing failed') : i.status === 'processing' ? 'Cleaning in progress' : 'Awaiting clean'}</span></div>
            </div>)}
          </div>
          <p>The check covers supported file metadata. Color and orientation data may remain. Pixel watermarks and platform labels are outside this check.</p>
          <button className="secondary" onClick={closeModal}>Done</button>
        </> : detail && <>
          <div className="icon-tile"><Icon name="eye"/></div><h2>Metadata inspection</h2><p className="detail-name">{detail.file.name}</p>
          {detail.findings.length ? <div className="findings">{detail.findings.map((f, n) => <div className="finding" key={n}><strong>{f.label}</strong><span>{f.kind} · {size(f.bytes)}</span>{f.details.map((d, j) => <p key={j}>{d}</p>)}</div>)}</div> : <p>No removable metadata was identified by the inspector.</p>}
          <p>Output passed the built-in metadata rescan. Color and orientation data may be retained.</p>
        </>}
      </div>
    </dialog>
  </>
}
