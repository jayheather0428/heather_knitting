import { Body, Controller, Delete, Get, Header, HttpCode, Inject, Post, Req, Res } from '@nestjs/common'
import type { Request, Response } from 'express'
import { AdminService } from './admin.service.js'

@Controller('admin/session')
export class AdminController {
  constructor(@Inject(AdminService) private readonly admin: AdminService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  session(@Req() request: Request) {
    return this.admin.session(request)
  }

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  login(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Body('password') password: unknown) {
    return this.admin.login(request, response, password)
  }

  @Delete()
  @Header('Cache-Control', 'no-store')
  logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return this.admin.logout(request, response)
  }
}
