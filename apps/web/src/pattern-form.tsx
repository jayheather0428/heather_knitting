import { useEffect, useId, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { request } from './patterns-api'

type Step = { key: number; title: string; description: string }
type MaterialRow = { key: number; name: string; details: string }
type Photo = { key: number; file: File }
const MAX_IMAGES = 8
const MAX_BYTES = 4_000_000
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

function PhotoPreview({ photo, remove }: { photo: Photo; remove: () => void }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const src = URL.createObjectURL(photo.file)
    setUrl(src)
    return () => URL.revokeObjectURL(src)
  }, [photo.file])
  return (
    <li className="flex items-center gap-3 text-sm [&_img]:size-11 [&_img]:rounded-md [&_img]:object-cover [&>span]:flex-1 [&>span]:truncate">
      {url && <img src={url} alt="" />}
      <span title={photo.file.name}>{photo.file.name}</span>
      <button type="button" className="text-button" onClick={remove} aria-label={photo.file.name + ' 제거'}>제거</button>
    </li>
  )
}

export function PatternForm() {
  const navigate = useNavigate()
  const formId = useId()
  const sequence = useRef(1)
  const sending = useRef(false)
  const [title, setTitle] = useState('')
  const [steps, setSteps] = useState<Step[]>([{ key: 0, title: '', description: '' }])
  const [materials, setMaterials] = useState<MaterialRow[]>([])
  const [photos, setPhotos] = useState<Photo[]>([])
  const [uploadError, setUploadError] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.currentTarget.files ?? [])
    event.currentTarget.value = ''
    if (chosen.some((file) => !IMAGE_TYPES.includes(file.type))) {
      setUploadError('JPG, PNG, WebP 이미지 파일을 선택해 주세요.')
      return
    }
    const bytes = photos.reduce((sum, { file }) => sum + file.size, 0)
    if (photos.length + chosen.length > MAX_IMAGES || bytes + chosen.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES) {
      setUploadError('첨부할 이미지는 최대 8장, 전체 4 MB까지 가능합니다.')
      return
    }
    setUploadError('')
    setPhotos([...photos, ...chosen.map((file) => ({ key: sequence.current++, file }))])
  }

  function updateStep(key: number, field: 'title' | 'description', value: string) {
    setSteps((previous) => previous.map((step) => step.key === key ? { ...step, [field]: value } : step))
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending.current) return
    if (!title.trim() || steps.some((step) => !step.title.trim() || !step.description.trim()) || materials.some(({ name }) => !name.trim())) {
      setError('도안 제목, 각 단계의 제목과 설명, 추가한 준비물의 이름을 입력해 주세요.')
      return
    }
    sending.current = true
    setError('')
    setPending(true)
    try {
      const body = new FormData()
      body.set('pattern', JSON.stringify({
        title: title.trim(),
        steps: steps.map((step) => ({ title: step.title.trim(), description: step.description.trim() })),
        materials: materials.map(({ name, details }) => ({ name: name.trim(), details: details.trim() || null })),
      }))
      for (const { file } of photos) body.append('images', file)
      const { id } = await request<{ id: string }>('', { method: 'POST', body })
      navigate('/patterns/' + id, { replace: true })
    } catch (error) {
      setError(error instanceof Error ? error.message : '도안을 저장할 수 없습니다.')
    } finally {
      sending.current = false
      setPending(false)
    }
  }

  return (
    <>
      <Link className="back-link" to="/">← 도안 목록</Link>
      <header className="page-heading"><h1>도안 등록</h1></header>
      <form className="grid max-w-[58rem] gap-4" onSubmit={save}>
        <fieldset disabled={pending} className="grid min-w-0 gap-4">
          <section className="form-section">
            <label className="field-title" htmlFor={formId + '-title'}>도안 제목</label>
            <input id={formId + '-title'} value={title} required maxLength={120} onChange={(event) => setTitle(event.target.value)} />
          </section>
          <section className="form-section">
            <div className="flex items-center justify-between gap-3">
              <h2>단계별 설명</h2>
              <button type="button" className="button button--secondary" disabled={steps.length >= 30}
                onClick={() => setSteps([...steps, { key: sequence.current++, title: '', description: '' }])}>+ 단계 추가</button>
            </div>
            {steps.map((step, index) => (
              <div className="mt-4" key={step.key}>
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-leaf">{index + 1}단계</p>
                  {steps.length > 1 && <button type="button" className="text-button" aria-label={(index + 1) + '단계 제거'}
                    onClick={() => setSteps(steps.filter(({ key }) => key !== step.key))}>제거</button>}
                </div>
                <label className="mt-3 block">
                  제목
                  <input required maxLength={120} value={step.title}
                    aria-label={(index + 1) + '단계 제목'} onChange={(event) => updateStep(step.key, 'title', event.target.value)} />
                </label>
                <label className="mt-3 block">
                  설명
                  <textarea rows={3} maxLength={2000} required value={step.description}
                    aria-label={(index + 1) + '단계 설명'} onChange={(event) => updateStep(step.key, 'description', event.target.value)} />
                </label>
              </div>
            ))}
          </section>
          <section className="form-section">
            <div className="flex items-center justify-between gap-3">
              <h2>준비물</h2>
              <button type="button" className="button button--secondary" disabled={materials.length >= 30}
                onClick={() => setMaterials([...materials, { key: sequence.current++, name: '', details: '' }])}>+ 준비물 추가</button>
            </div>
            {materials.map((material, index) => (
              <div className="mt-4 grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto] [&>label]:min-w-0 [&>button]:col-start-2 [&>button]:justify-self-end sm:[&>button]:col-start-auto" key={material.key}>
                <label>준비물 {index + 1}
                  <input placeholder="예: 면사" maxLength={120} required value={material.name}
                    onChange={(event) => setMaterials(materials.map((item) => item.key === material.key ? { ...item, name: event.target.value } : item))} />
                </label>
                <label>수량·규격
                  <input placeholder="예: 50g 2볼" maxLength={200} value={material.details}
                    onChange={(event) => setMaterials(materials.map((item) => item.key === material.key ? { ...item, details: event.target.value } : item))} />
                </label>
                <button type="button" className="text-button" aria-label={'준비물 ' + (index + 1) + ' 제거'}
                  onClick={() => setMaterials(materials.filter(({ key }) => key !== material.key))}>제거</button>
              </div>
            ))}
          </section>
          <section className="form-section">
            <div className="flex items-center justify-between gap-3">
              <h2><label htmlFor={formId + '-images'}>도안 이미지</label></h2>
              <span className="text-sm text-muted">{photos.length} / 8</span>
            </div>
            <div className="mt-4 rounded-lg border border-dashed border-[#aabbaa] bg-mist/35 p-4 [&>p]:mt-2">
              <input type="file" id={formId + '-images'} multiple accept="image/jpeg,image/png,image/webp" onChange={addPhotos} aria-describedby={formId + '-hint'} />
              <p id={formId + '-hint'} className="text-sm text-muted">JPG, PNG, WebP · 최대 8장, 전체 4 MB</p>
            </div>
            {uploadError && <p className="mt-3 text-sm text-error" role="alert">{uploadError}</p>}
            {photos.length > 0 && <ul className="mt-3 grid gap-2">
              {photos.map((photo) => <PhotoPreview key={photo.key} photo={photo}
                remove={() => { setUploadError(''); setPhotos(photos.filter(({ key }) => key !== photo.key)) }} />)}
            </ul>}
          </section>
        </fieldset>
        {error && <p className="mt-3 text-sm text-error" role="alert">{error}</p>}
        <div className="flex justify-end gap-3">
          <Link to="/" className="button button--secondary">취소</Link>
          <button className="button button--primary" disabled={pending}>{pending ? '저장 중…' : '도안 저장'}</button>
        </div>
      </form>
    </>
  )
}
