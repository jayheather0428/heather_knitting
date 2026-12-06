import { Logger, ServiceUnavailableException } from '@nestjs/common'
import { Pool } from 'pg'

const logger = new Logger('Database')
let pool: Pool | undefined

export function database() {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL
    if (!connectionString) throw new ServiceUnavailableException('데이터베이스 연결이 설정되지 않았습니다.')
    pool = new Pool({ connectionString, max: 3, connectionTimeoutMillis: 5000 })
    pool.on('error', () => logger.error('An idle database connection closed unexpectedly.'))
  }
  return pool
}
