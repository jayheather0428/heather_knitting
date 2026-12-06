import { Inject, Injectable, UnauthorizedException } from '@nestjs/common'
import type { CanActivate, ExecutionContext } from '@nestjs/common'
import type { Request } from 'express'
import { AdminService, assertSameOrigin } from './admin.service.js'

@Injectable()
export class AdminSessionGuard implements CanActivate {
  constructor(@Inject(AdminService) private readonly admin: AdminService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>()
    assertSameOrigin(request)
    if (!(await this.admin.session(request)).expiresAt) {
      throw new UnauthorizedException('어드민 모드를 켜고 다시 시도해 주세요.')
    }
    return true
  }
}
