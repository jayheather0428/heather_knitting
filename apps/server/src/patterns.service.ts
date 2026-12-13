import {
  BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException,
} from '@nestjs/common'
import type { Pool, PoolClient } from 'pg'
import { database } from './database.js'
import { PatternImages } from './pattern-images.js'
import { analyzeStepStitchCounts } from './pattern-stitch-count.js'
import type { parsePattern, validateImages } from './patterns.input.js'

type Draft = ReturnType<typeof parsePattern>
type Images = Awaited<ReturnType<typeof validateImages>>
type Edit = { id: string; revision: string; retainedImages: number[] }

@Injectable()
export class PatternsService {
  private readonly logger = new Logger(PatternsService.name)

  constructor(@Inject(PatternImages) private readonly storage: PatternImages) {}

  async list() {
    const { rows } = await database().query(`
      SELECT p.id, p.title, p.created_at AS "createdAt", p.xmin::text AS revision,
        (SELECT count(*)::integer FROM public.knitting_pattern_steps s WHERE s.pattern_id = p.id) AS "stepCount",
        (SELECT i.position FROM public.knitting_pattern_images i WHERE i.pattern_id = p.id ORDER BY i.position LIMIT 1) AS "coverPosition"
      FROM public.knitting_patterns p
      ORDER BY p.created_at DESC, p.id DESC
    `)
    return rows
  }

  async detail(id: string) {
    const { rows: [pattern] } = await database().query<{
      steps: string[]
      stepStitchCounts: (number | null)[]
      baseStitchCount: number | null
    }>(`
      SELECT p.id, p.title, p.created_at AS "createdAt", p.xmin::text AS revision,
        p.stitch_glossary AS "stitchGlossary",
        p.hook_size_mm::double precision AS "hookSizeMm",
        p.base_yarn_weight_g::double precision AS "baseYarnWeightG",
        p.sizing_config AS "sizingConfig",
        p.base_stitch_count AS "baseStitchCount",
        p.gauge_stitches_per_10cm::double precision AS "gaugeStitchesPer10cm",
        ARRAY(SELECT description FROM public.knitting_pattern_steps WHERE pattern_id = p.id ORDER BY position) AS steps,
        ARRAY(SELECT COALESCE(title, position || '단계')
          FROM public.knitting_pattern_steps WHERE pattern_id = p.id ORDER BY position) AS "stepTitles",
        COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'description', COALESCE(s.general_description, CASE WHEN s.rounds IS NULL THEN s.description ELSE '' END),
          'rounds', COALESCE(s.rounds, '[]'::jsonb)
        ) ORDER BY s.position) FROM public.knitting_pattern_steps s WHERE s.pattern_id = p.id), '[]'::jsonb) AS "stepDetails",
        ARRAY(SELECT stitch_count FROM public.knitting_pattern_steps
          WHERE pattern_id = p.id ORDER BY position) AS "stepStitchCounts",
        COALESCE((SELECT json_agg(json_build_object('name', name, 'details', details) ORDER BY position)
          FROM public.knitting_pattern_materials WHERE pattern_id = p.id), '[]') AS materials,
        ARRAY(SELECT position FROM public.knitting_pattern_images WHERE pattern_id = p.id ORDER BY position) AS images
      FROM public.knitting_patterns p WHERE p.id = $1
    `, [id])
    if (!pattern) throw new NotFoundException('도안을 찾을 수 없습니다.')
    const stepAnalysis = pattern.steps.map(analyzeStepStitchCounts)
    const stepStitchCounts = stepAnalysis.map(({ count }, index) => count ?? pattern.stepStitchCounts[index])
    return {
      ...pattern,
      stepStitchCounts,
      stepStitchMentions: stepAnalysis.map(({ mentions }) => mentions),
      baseStitchCount: stepStitchCounts.find((count) => count !== null) ?? pattern.baseStitchCount,
    }
  }

  async image(id: string, position: number, width?: number) {
    const { rows: [image] } = await database().query<{ blob_path: string; revision: string }>(
      `SELECT i.blob_path, p.xmin::text AS revision
      FROM public.knitting_pattern_images i JOIN public.knitting_patterns p ON p.id = i.pattern_id
      WHERE i.pattern_id = $1 AND i.position = $2`,
      [id, position],
    )
    if (!image) throw new NotFoundException('이미지를 찾을 수 없습니다.')
    return { ...await this.storage.open(image.blob_path, width), revision: image.revision }
  }

  async save(draft: Draft, images: Images, edit?: Edit) {
    const db = database()
    const paths: string[] = []
    try {
      for (let index = 0; index < images.length; index += 2) {
        const batch = await Promise.allSettled(images.slice(index, index + 2).map((image) => this.storage.save(image)))
        paths.push(...batch.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []))
        const failure = batch.find((result) => result.status === 'rejected')
        if (failure) throw failure.reason
      }
      const result = await this.transaction(db, async (client) => {
        const pattern = edit ? await this.update(client, draft, edit) : {
          id: (await client.query<{ id: string }>(
            `INSERT INTO public.knitting_patterns
              (title, stitch_glossary, hook_size_mm, base_stitch_count, gauge_stitches_per_10cm, base_yarn_weight_g, sizing_config)
              VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
            [draft.title, draft.stitchGlossary, draft.hookSizeMm, draft.baseStitchCount,
              draft.gaugeStitchesPer10cm, draft.baseYarnWeightG, draft.sizingConfig],
          )).rows[0].id,
          imageOffset: 0,
          removed: [],
        }
        await client.query(`
          WITH steps AS (
            INSERT INTO public.knitting_pattern_steps
              (pattern_id, position, title, description, stitch_count, general_description, rounds)
            SELECT $1, position, item->>'title', item->>'description', (item->>'stitchCount')::integer,
              item->>'generalDescription', NULLIF(item->'rounds', 'null'::jsonb)
            FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS entries(item, position)
          ), materials AS (
            INSERT INTO public.knitting_pattern_materials (pattern_id, position, name, details)
            SELECT $1, position, item->>'name', item->>'details'
            FROM jsonb_array_elements($3::jsonb) WITH ORDINALITY AS entries(item, position)
          )
          INSERT INTO public.knitting_pattern_images (pattern_id, position, blob_path)
          SELECT $1, position + $5::integer, path
          FROM unnest($4::text[]) WITH ORDINALITY AS item(path, position)
        `, [pattern.id, JSON.stringify(draft.steps), JSON.stringify(draft.materials), paths, pattern.imageOffset])
        return pattern
      })

      await this.removeUnreferenced(db, result.removed)
      return { id: result.id }
    } catch (error) {
      await this.removeUnreferenced(db, paths)
      throw error
    }
  }

  async delete(id: string, revision: string) {
    const db = database()
    const paths = await this.transaction(db, async (client) => {
      await this.lockPattern(client, id, revision)
      const { rows } = await client.query<{ blob_path: string }>(
        'SELECT blob_path FROM public.knitting_pattern_images WHERE pattern_id = $1', [id],
      )
      await client.query('DELETE FROM public.knitting_patterns WHERE id = $1', [id])
      return rows.map(({ blob_path }) => blob_path)
    })
    await this.removeUnreferenced(db, paths)
    return { id }
  }

  private async update(
    client: PoolClient, draft: Draft, { id, revision, retainedImages }: Edit,
  ) {
    const { title, stitchGlossary, hookSizeMm, baseStitchCount, gaugeStitchesPer10cm, baseYarnWeightG, sizingConfig } = draft
    const pattern = await this.lockPattern(client, id, revision)
    if (sizingConfig === undefined && pattern.sizing_config != null) {
      throw new ConflictException('사이즈 계산 도안을 수정하려면 페이지를 새로 열어 주세요.')
    }
    if (hookSizeMm === undefined && pattern.hook_size_mm === null) {
      throw new BadRequestException('코바늘 굵기(mm)를 입력해 주세요.')
    }
    const { rows } = await client.query<{ position: number; blob_path: string }>(
      'SELECT position, blob_path FROM public.knitting_pattern_images WHERE pattern_id = $1 ORDER BY position',
      [id],
    )
    const existing = new Set(rows.map(({ position }) => position))
    if (retainedImages.some((position) => !existing.has(position))) {
      throw new BadRequestException('이 도안에 없는 이미지가 포함되어 있습니다.')
    }

    await client.query(`
      UPDATE public.knitting_patterns
      SET title = $2,
        stitch_glossary = CASE WHEN $3 THEN $4 ELSE stitch_glossary END,
        hook_size_mm = COALESCE($5, hook_size_mm),
        base_stitch_count = $6,
        gauge_stitches_per_10cm = CASE WHEN $7 THEN $8 ELSE gauge_stitches_per_10cm END,
        base_yarn_weight_g = CASE WHEN $9 THEN $10 ELSE base_yarn_weight_g END,
        sizing_config = CASE WHEN $11 THEN $12 ELSE sizing_config END
      WHERE id = $1
    `, [
      id, title, stitchGlossary !== undefined, stitchGlossary, hookSizeMm, baseStitchCount,
      gaugeStitchesPer10cm !== undefined, gaugeStitchesPer10cm,
      baseYarnWeightG !== undefined, baseYarnWeightG,
      sizingConfig !== undefined, sizingConfig,
    ])
    await client.query('DELETE FROM public.knitting_pattern_steps WHERE pattern_id = $1', [id])
    await client.query('DELETE FROM public.knitting_pattern_materials WHERE pattern_id = $1', [id])
    const { rows: removed } = await client.query<{ blob_path: string }>(`
      DELETE FROM public.knitting_pattern_images
      WHERE pattern_id = $1 AND NOT (position = ANY($2::integer[])) RETURNING blob_path
    `, [id, retainedImages])
    return {
      id,
      imageOffset: rows.at(-1)?.position ?? 0,
      removed: removed.map(({ blob_path }) => blob_path),
    }
  }

  private async lockPattern(client: PoolClient, id: string, revision: string) {
    const { rows: [pattern] } = await client.query<{ revision: string; hook_size_mm: string | null; sizing_config: object | null }>(
      'SELECT xmin::text AS revision, hook_size_mm, sizing_config FROM public.knitting_patterns WHERE id = $1 FOR UPDATE', [id],
    )
    if (!pattern) throw new NotFoundException('도안을 찾을 수 없습니다.')
    if (pattern.revision !== revision) {
      throw new ConflictException('도안이 변경되었습니다. 상세 화면을 다시 열어 최신 내용에서 작업해 주세요.')
    }
    return pattern
  }

  private async transaction<T>(db: Pool, operation: (client: PoolClient) => Promise<T>) {
    const client = await db.connect()
    let discard = false
    try {
      await client.query('BEGIN')
      const result = await operation(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK').catch(() => { discard = true })
      throw error
    } finally {
      client.release(discard)
    }
  }

  private async removeUnreferenced(db: Pool, paths: string[]) {
    if (paths.length === 0) return
    try {
      // A failed commit can be ambiguous. Keep files that still have a DB reference.
      const { rows } = await db.query<{ blob_path: string }>(
        'SELECT blob_path FROM public.knitting_pattern_images WHERE blob_path = ANY($1::text[])', [paths],
      )
      const referenced = new Set(rows.map(({ blob_path }) => blob_path))
      await this.storage.remove(paths.filter((path) => !referenced.has(path)))
    } catch {
      this.logger.warn('Unable to clean up unreferenced pattern images.')
    }
  }
}
