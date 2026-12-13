import {
  BadRequestException, Body, Controller, Delete, Get, Header, Headers, Inject, Param, ParseIntPipe,
  Post, Put, Query, Res, StreamableFile, UploadedFiles, UseGuards, UseInterceptors,
} from '@nestjs/common'
import { FilesInterceptor } from '@nestjs/platform-express'
import { AdminSessionGuard } from './admin-session.guard.js'
import { MAX_IMAGE_BYTES, MAX_IMAGES, parsePattern, parsePatternEdit, validateImages } from './patterns.input.js'
import { PatternsService } from './patterns.service.js'
import type { Response } from 'express'

const UploadImages = FilesInterceptor('images', MAX_IMAGES, {
  limits: { fields: 1, fieldSize: 256_000, fileSize: MAX_IMAGE_BYTES, parts: MAX_IMAGES + 2 },
})
const IMAGE_WIDTHS = new Set(['160', '320', '640', '960', '1280'])

function patternId(id: string) {
  if (!/^[1-9][0-9]{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n) {
    throw new BadRequestException('도안 번호가 올바르지 않습니다.')
  }
  return id
}

function patternRevision(ifMatch?: string) {
  const revision = ifMatch?.match(/^"(\d{1,10})"$/)?.[1]
  if (!revision) throw new BadRequestException('도안 상세 화면을 다시 열고 시도해 주세요.')
  return revision
}

@Controller('patterns')
export class PatternsController {
  constructor(@Inject(PatternsService) private readonly patterns: PatternsService) {}

  @Get()
  list() {
    return this.patterns.list()
  }

  @Get(':id')
  detail(@Param('id') id: string) {
    return this.patterns.detail(patternId(id))
  }

  @Post()
  @UseGuards(AdminSessionGuard)
  @UseInterceptors(UploadImages)
  async create(@Body('pattern') pattern: unknown, @UploadedFiles() files: Express.Multer.File[] = []) {
    return this.patterns.save(parsePattern(pattern), await validateImages(files))
  }

  @Put(':id')
  @UseGuards(AdminSessionGuard)
  @UseInterceptors(UploadImages)
  async update(
    @Param('id') id: string, @Headers('if-match') ifMatch: string | undefined,
    @Body('pattern') pattern: unknown, @UploadedFiles() files: Express.Multer.File[] = [],
  ) {
    const revision = patternRevision(ifMatch)
    const { draft, retainedImages } = parsePatternEdit(pattern, files.length)
    return this.patterns.save(draft, await validateImages(files), { id: patternId(id), revision, retainedImages })
  }

  @Delete(':id')
  @UseGuards(AdminSessionGuard)
  delete(@Param('id') id: string, @Headers('if-match') ifMatch?: string) {
    return this.patterns.delete(patternId(id), patternRevision(ifMatch))
  }

  @Get(':id/images/:position')
  @Header('X-Content-Type-Options', 'nosniff')
  async image(
    @Param('id') id: string, @Param('position', ParseIntPipe) position: number,
    @Query('w') width: string | undefined, @Query('v') version: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (position < 1 || position > 2_147_483_647) {
      throw new BadRequestException('이미지 순서가 올바르지 않습니다.')
    }
    if (width !== undefined && !IMAGE_WIDTHS.has(width)) {
      throw new BadRequestException('지원하는 이미지 크기가 아닙니다.')
    }
    const { stream, type, revision } = await this.patterns.image(patternId(id), position, width === undefined ? undefined : Number(width))
    response.setHeader('Cache-Control', version === revision ? 'public, max-age=86400, s-maxage=604800' : 'public, max-age=300')
    return new StreamableFile(stream, { type })
  }
}
