import { Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common'
import { Pool } from 'pg'
import { PatternImages } from './pattern-images.js'
import type { parsePattern, validateImages } from './patterns.input.js'

type Draft = ReturnType<typeof parsePattern>
type Images = Awaited<ReturnType<typeof validateImages>>

@Injectable()
export class PatternsService {
  private pool?: Pool
  private readonly logger = new Logger(PatternsService.name)

  constructor(@Inject(PatternImages) private readonly storage: PatternImages) {}

  async list() {
    const { rows } = await this.database().query(`
      SELECT p.id, p.title, p.created_at AS "createdAt",
        (SELECT count(*)::integer FROM public.knitting_pattern_steps s WHERE s.pattern_id = p.id) AS "stepCount",
        (SELECT i.position FROM public.knitting_pattern_images i WHERE i.pattern_id = p.id ORDER BY i.position LIMIT 1) AS "coverPosition"
      FROM public.knitting_patterns p
      ORDER BY p.created_at DESC, p.id DESC
    `)
    return rows
  }

  async detail(id: string) {
    const { rows: [pattern] } = await this.database().query(`
      SELECT p.id, p.title, p.created_at AS "createdAt",
        ARRAY(SELECT description FROM public.knitting_pattern_steps WHERE pattern_id = p.id ORDER BY position) AS steps,
        ARRAY(SELECT COALESCE(title, position || '단계')
          FROM public.knitting_pattern_steps WHERE pattern_id = p.id ORDER BY position) AS "stepTitles",
        COALESCE((SELECT json_agg(json_build_object('name', name, 'details', details) ORDER BY position)
          FROM public.knitting_pattern_materials WHERE pattern_id = p.id), '[]') AS materials,
        ARRAY(SELECT position FROM public.knitting_pattern_images WHERE pattern_id = p.id ORDER BY position) AS images
      FROM public.knitting_patterns p WHERE p.id = $1
    `, [id])
    if (!pattern) throw new NotFoundException('도안을 찾을 수 없습니다.')
    return pattern
  }

  async image(id: string, position: number) {
    const { rows: [image] } = await this.database().query<{ blob_path: string }>(
      'SELECT blob_path FROM public.knitting_pattern_images WHERE pattern_id = $1 AND position = $2',
      [id, position],
    )
    if (!image) throw new NotFoundException('이미지를 찾을 수 없습니다.')
    return this.storage.open(image.blob_path)
  }

  async create(draft: Draft, images: Images) {
    const db = this.database()
    const paths: string[] = []
    let insertStarted = false
    try {
      for (const image of images) paths.push(await this.storage.save(image))
      insertStarted = true
      const { rows: [pattern] } = await db.query<{ id: string }>(`
        WITH pattern AS (
          INSERT INTO public.knitting_patterns (title) VALUES ($1) RETURNING id
        ), steps AS (
          INSERT INTO public.knitting_pattern_steps (pattern_id, position, title, description)
          SELECT id, position, item->>'title', item->>'description' FROM pattern
          CROSS JOIN jsonb_array_elements($2::jsonb) WITH ORDINALITY AS entries(item, position)
        ), materials AS (
          INSERT INTO public.knitting_pattern_materials (pattern_id, position, name, details)
          SELECT id, position, item->>'name', item->>'details' FROM pattern
          CROSS JOIN jsonb_array_elements($3::jsonb) WITH ORDINALITY AS entries(item, position)
        ), images AS (
          INSERT INTO public.knitting_pattern_images (pattern_id, position, blob_path)
          SELECT id, position, path FROM pattern
          CROSS JOIN unnest($4::text[]) WITH ORDINALITY AS item(path, position)
        )
        SELECT id FROM pattern
      `, [draft.title, JSON.stringify(draft.steps), JSON.stringify(draft.materials), paths])
      return pattern
    } catch (error) {
      if (paths.length > 0) {
        try {
          // If the insert outcome is unknown, remove only files confirmed not to be referenced.
          const referenced = insertStarted ? await db.query<{ blob_path: string }>(
            'SELECT blob_path FROM public.knitting_pattern_images WHERE blob_path = ANY($1::text[])',
            [paths],
          ) : { rows: [] }
          const keep = new Set(referenced.rows.map((row) => row.blob_path))
          await this.storage.remove(paths.filter((path) => !keep.has(path)))
        } catch {
          this.logger.warn('Unable to clean up images after a failed pattern registration.')
        }
      }
      throw error
    }
  }

  private database() {
    if (!this.pool) {
      const connectionString = process.env.DATABASE_URL
      if (!connectionString) throw new ServiceUnavailableException('데이터베이스 연결이 설정되지 않았습니다.')
      this.pool = new Pool({ connectionString, max: 3, connectionTimeoutMillis: 5000 })
      this.pool.on('error', () => this.logger.error('An idle database connection closed unexpectedly.'))
    }
    return this.pool
  }
}
