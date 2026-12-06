import {
  BadRequestException, ForbiddenException, HttpException, HttpStatus, Injectable, ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { isIP } from 'node:net'
import type { Request, Response } from 'express'
import { database } from './database.js'

const SESSION_HOURS = 6
const MAX_ATTEMPTS = 8
const secureCookie = () => process.env.VERCEL === '1' || process.env.NODE_ENV === 'production'
const cookieName = () => secureCookie() ? '__Host-heather-admin' : 'heather-admin'
const cookieOptions = () => ({ httpOnly: true, sameSite: 'strict' as const, secure: secureCookie(), path: '/' })
const digest = (value: string) => createHash('sha256').update(value).digest('hex')

export function assertSameOrigin(request: Request) {
  const site = request.get('sec-fetch-site')
  if (site && site !== 'same-origin' && site !== 'none') {
    throw new ForbiddenException('이 사이트에서 시작한 요청만 허용됩니다.')
  }
}

function readSessionHash(request: Request) {
  const prefix = cookieName() + '='
  const value = request.headers.cookie?.split(';').map((cookie) => cookie.trim()).find((cookie) => cookie.startsWith(prefix))
    ?.slice(prefix.length)
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? digest(value) : null
}

function clientKey(request: Request) {
  const forwarded = process.env.VERCEL === '1' ? request.get('x-vercel-forwarded-for') : undefined
  const address = forwarded && isIP(forwarded) ? forwarded : request.ip ?? request.socket.remoteAddress ?? 'unknown'
  return digest(address)
}

async function passwordMatches(password: string, stored: string) {
  const [salt, expected] = stored.split(':')
  const derived = await new Promise<Buffer>((resolve, reject) => {
    scrypt(password, Buffer.from(salt, 'hex'), 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error)
      else resolve(key)
    })
  })
  return timingSafeEqual(derived, Buffer.from(expected, 'hex'))
}

@Injectable()
export class AdminService {
  async session(request: Request) {
    const tokenHash = readSessionHash(request)
    if (!tokenHash) return { expiresAt: null }
    const { rows: [session] } = await database().query<{ expires_at: Date }>(`
      SELECT expires_at FROM public.heather_admin_sessions
      WHERE token_hash = $1 AND expires_at > CURRENT_TIMESTAMP
    `, [tokenHash])
    return { expiresAt: session?.expires_at ?? null }
  }

  async login(request: Request, response: Response, password: unknown) {
    assertSameOrigin(request)
    if (typeof password !== 'string' || !password || password.length > 256) {
      throw new BadRequestException('비밀번호를 입력해 주세요.')
    }

    const db = database()
    const { rows: [credential] } = await db.query<{ password_hash: string }>(
      'SELECT password_hash FROM public.heather_admin_credentials WHERE singleton',
    )
    if (!credential) throw new ServiceUnavailableException('어드민 비밀번호가 설정되지 않았습니다.')

    const key = clientKey(request)
    const { rows: [limit] } = await db.query<{ attempts: number }>(`
      INSERT INTO public.heather_admin_login_attempts (client_key, attempts, expires_at)
      VALUES ($1, 1, CURRENT_TIMESTAMP + interval '15 minutes')
      ON CONFLICT (client_key) DO UPDATE SET
        attempts = CASE WHEN heather_admin_login_attempts.expires_at <= CURRENT_TIMESTAMP
          THEN 1 ELSE LEAST(heather_admin_login_attempts.attempts + 1, 9) END,
        expires_at = CASE WHEN heather_admin_login_attempts.expires_at <= CURRENT_TIMESTAMP
          THEN EXCLUDED.expires_at ELSE heather_admin_login_attempts.expires_at END
      RETURNING attempts
    `, [key])
    if (limit.attempts > MAX_ATTEMPTS) {
      throw new HttpException('로그인 시도가 너무 많아요. 잠시 후 다시 시도해 주세요.', HttpStatus.TOO_MANY_REQUESTS)
    }
    if (!await passwordMatches(password, credential.password_hash)) {
      throw new UnauthorizedException('비밀번호가 올바르지 않습니다.')
    }

    const token = randomBytes(32).toString('base64url')
    const { rows: [session] } = await db.query<{ expires_at: Date }>(`
      WITH credential AS (
        SELECT singleton FROM public.heather_admin_credentials WHERE password_hash = $4 FOR SHARE
      ), old_sessions AS (
        DELETE FROM public.heather_admin_sessions
        WHERE (expires_at <= CURRENT_TIMESTAMP OR token_hash = $3) AND EXISTS (SELECT FROM credential)
      ), old_attempts AS (
        DELETE FROM public.heather_admin_login_attempts
        WHERE (expires_at <= CURRENT_TIMESTAMP OR client_key = $5) AND EXISTS (SELECT FROM credential)
      )
      INSERT INTO public.heather_admin_sessions (token_hash, expires_at)
      SELECT $1, CURRENT_TIMESTAMP + make_interval(hours => $2) FROM credential
      RETURNING expires_at
    `, [digest(token), SESSION_HOURS, readSessionHash(request), credential.password_hash, key])
    if (!session) throw new UnauthorizedException('비밀번호를 다시 입력해 주세요.')
    response.cookie(cookieName(), token, { ...cookieOptions(), maxAge: SESSION_HOURS * 60 * 60 * 1000 })
    return { expiresAt: session.expires_at }
  }

  async logout(request: Request, response: Response) {
    assertSameOrigin(request)
    const tokenHash = readSessionHash(request)
    if (tokenHash) {
      await database().query('DELETE FROM public.heather_admin_sessions WHERE token_hash = $1', [tokenHash])
    }
    response.clearCookie(cookieName(), cookieOptions())
    return { expiresAt: null }
  }
}
