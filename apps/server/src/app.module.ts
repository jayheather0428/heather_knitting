import { Module } from '@nestjs/common'
import { AdminController } from './admin.controller.js'
import { AdminService } from './admin.service.js'
import { AdminSessionGuard } from './admin-session.guard.js'
import { HealthController } from './health.controller.js'
import { PatternImages } from './pattern-images.js'
import { PatternsController } from './patterns.controller.js'
import { PatternsService } from './patterns.service.js'

@Module({
  controllers: [HealthController, PatternsController, AdminController],
  providers: [PatternsService, PatternImages, AdminService, AdminSessionGuard],
})
export class AppModule {}
