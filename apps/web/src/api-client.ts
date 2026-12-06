import axios from 'axios'
import type { AxiosRequestConfig } from 'axios'

export class ApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message)
  }
}

export async function request<T>(config: AxiosRequestConfig): Promise<T> {
  try {
    const { data } = await axios.request<T>(config)
    return data
  } catch (error) {
    if (axios.isCancel(error)) throw error
    if (axios.isAxiosError<{ message?: unknown }>(error)) {
      const response = error.response
      if (!response) throw new ApiError('서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.')
      if (response.status === 413) throw new ApiError('이미지는 전체 4 MB까지 등록할 수 있습니다.', response.status)
      if ((response.status < 500 || response.status === 503) && typeof response.data?.message === 'string') {
        throw new ApiError(response.data.message, response.status)
      }
      throw new ApiError('요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.', response.status)
    }
    throw new ApiError('요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.')
  }
}
