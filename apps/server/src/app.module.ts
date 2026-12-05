import { Module } from '@nestjs/common'
import { HealthController } from './health.controller.js'
import { PatternImages } from './pattern-images.js'
import { PatternsController } from './patterns.controller.js'
import { PatternsService } from './patterns.service.js'

@Module({
  controllers: [HealthController, PatternsController],
  providers: [PatternsService, PatternImages],
})
export class AppModule {}
