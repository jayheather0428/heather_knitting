import {
  BadRequestException, Body, Controller, Get, Header, Inject, Param, ParseIntPipe,
  Post, StreamableFile, UploadedFiles, UseInterceptors,
} from '@nestjs/common'
import { FilesInterceptor } from '@nestjs/platform-express'
import { MAX_IMAGE_BYTES, MAX_IMAGES, parsePattern, validateImages } from './patterns.input.js'
import { PatternsService } from './patterns.service.js'

function patternId(id: string) {
  if (!/^[1-9][0-9]{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n) {
    throw new BadRequestException('도안 번호가 올바르지 않습니다.')
  }
  return id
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
  @UseInterceptors(FilesInterceptor('images', MAX_IMAGES, {
    limits: { fields: 1, fieldSize: 256_000, fileSize: MAX_IMAGE_BYTES, parts: MAX_IMAGES + 2 },
  }))
  async create(@Body('pattern') pattern: unknown, @UploadedFiles() files: Express.Multer.File[] = []) {
    return this.patterns.create(parsePattern(pattern), await validateImages(files))
  }

  @Get(':id/images/:position')
  @Header('Cache-Control', 'private, max-age=300')
  @Header('X-Content-Type-Options', 'nosniff')
  async image(@Param('id') id: string, @Param('position', ParseIntPipe) position: number) {
    if (position < 1 || position > 2_147_483_647) {
      throw new BadRequestException('이미지 순서가 올바르지 않습니다.')
    }
    const { stream, type } = await this.patterns.image(patternId(id), position)
    return new StreamableFile(stream, { type })
  }
}
