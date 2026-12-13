import { get, put } from '@vercel/blob'
import pg from 'pg'
import { randomUUID, createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { optimizeStoredImage } from '../dist/image-optimization.js'

const dir = process.env.IMAGE_BACKUP_DIR
if (!dir || !process.env.DATABASE_URL) throw new Error('Missing backup directory or DATABASE_URL')
const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
const hash = buffer => createHash('sha256').update(buffer).digest('hex')
async function blobBytes(path) {
  const result = await get(path, { access: 'private' })
  if (!result || result.statusCode !== 200) throw new Error('Private blob read failed')
  const chunks = []
  for await (const chunk of result.stream) chunks.push(Buffer.from(chunk))
  return { buffer: Buffer.concat(chunks), type: result.blob.contentType }
}
async function prepare() {
  await mkdir(dir, { recursive: true })
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
  const { rows } = await db.query(`SELECT i.pattern_id::text AS id, i.position, i.blob_path AS old_path,
    p.xmin::text AS revision FROM public.knitting_pattern_images i JOIN public.knitting_patterns p ON p.id=i.pattern_id
    ORDER BY i.pattern_id, i.position`)
  await db.query('COMMIT')
  const entries = []
  for (const row of rows) {
    const original = await blobBytes(row.old_path)
    const extension = row.old_path.split('.').pop().toLowerCase()
    const optimized = await optimizeStoredImage({ buffer: original.buffer, extension, contentType: original.type })
    if (optimized === undefined) throw new Error('Optimizer returned no result')
    const stem = `${row.id}-${row.position}`
    await writeFile(join(dir, `${stem}.original`), original.buffer, { flag: 'wx' })
    await writeFile(join(dir, `${stem}.optimized`), optimized.buffer, { flag: 'wx' })
    entries.push({ ...row, originalSha256: hash(original.buffer), originalBytes: original.buffer.length,
      optimizedSha256: hash(optimized.buffer), optimizedBytes: optimized.buffer.length,
      contentType: optimized.contentType, new_path: optimized.buffer === original.buffer ? null : `knitting-patterns/${randomUUID()}.${optimized.extension}` })
  }
  const manifest = { version: 1, createdAt: new Date().toISOString(), entries }
  await writeFile(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2), { flag: 'wx' })
  await verifyBackup(manifest)
  console.log(`Prepared ${entries.length} images; originals ${entries.reduce((s,e)=>s+e.originalBytes,0)} bytes; optimized ${entries.reduce((s,e)=>s+e.optimizedBytes,0)} bytes`)
}
async function verifyBackup(manifest) {
  if (!Array.isArray(manifest.entries) || !manifest.entries.length) throw new Error('Empty manifest')
  for (const e of manifest.entries) {
    for (const [suffix, expected] of [['original', e.originalSha256], ['optimized', e.optimizedSha256]]) {
      if (hash(await readFile(join(dir, `${e.id}-${e.position}.${suffix}`))) !== expected) throw new Error('Backup hash mismatch')
    }
  }
}
async function apply() {
  const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'))
  await verifyBackup(manifest)
  for (const e of manifest.entries.filter(e => e.new_path)) {
    if (hash((await blobBytes(e.old_path)).buffer) !== e.originalSha256) throw new Error('Original blob changed since backup')
    const data = await readFile(join(dir, `${e.id}-${e.position}.optimized`))
    await put(e.new_path, data, { access: 'private', contentType: e.contentType, allowOverwrite: false })
    if (hash((await blobBytes(e.new_path)).buffer) !== e.optimizedSha256) throw new Error('Uploaded blob hash mismatch')
  }
  await db.query('BEGIN')
  try {
    const ids = [...new Set(manifest.entries.map(e => e.id))].sort((a,b)=>BigInt(a)<BigInt(b)?-1:1)
    for (const id of ids) {
      const { rows } = await db.query('SELECT xmin::text AS revision FROM public.knitting_patterns WHERE id=$1 FOR UPDATE', [id])
      const entries = manifest.entries.filter(e => e.id === id)
      if (rows.length !== 1 || entries.some(e => e.revision !== rows[0].revision)) throw new Error('Pattern changed since backup; no references switched')
      const current = await db.query('SELECT position, blob_path FROM public.knitting_pattern_images WHERE pattern_id=$1 ORDER BY position FOR UPDATE', [id])
      if (current.rows.length !== entries.length || current.rows.some((r,i) => r.position !== entries[i].position || r.blob_path !== entries[i].old_path)) throw new Error('Image references changed since backup; no references switched')
      for (const e of entries.filter(e=>e.new_path)) {
        const result = await db.query('UPDATE public.knitting_pattern_images SET blob_path=$1 WHERE pattern_id=$2 AND position=$3 AND blob_path=$4', [e.new_path,id,e.position,e.old_path])
        if (result.rowCount !== 1) throw new Error('Image compare-and-swap failed')
      }
      if (entries.some(e=>e.new_path)) await db.query('UPDATE public.knitting_patterns SET title=title WHERE id=$1', [id])
    }
    await db.query('COMMIT')
  } catch (error) { await db.query('ROLLBACK'); throw error }
  console.log(`Switched ${manifest.entries.filter(e=>e.new_path).length} image references; originals retained`)
}
try { await db.connect(); if (process.argv[2] === 'prepare') await prepare(); else if (process.argv[2] === 'apply') await apply(); else throw new Error('Expected prepare or apply') } finally { await db.end() }

