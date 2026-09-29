import axios, { AxiosError } from "axios"

// Normalised error thrown by every `api` call, so callers only need to handle one shape.
export class ApiError extends Error {
  constructor(
    message: string,
    public status?: number,
    public data?: unknown,
  ) {
    super(message)
    this.name = "ApiError"
  }
}

// Shared client for the backend. API_URL is server-only; expose a NEXT_PUBLIC_ variant before using this from client components.
export const api = axios.create({
  baseURL: process.env.API_URL ?? "http://localhost:3000",
  timeout: 10_000,
})

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError<{ error?: string }>) => {
    const status = error.response?.status
    const message = error.response?.data?.error ?? error.message
    const request = `${error.config?.method?.toUpperCase()} ${error.config?.url}`

    console.error(`[api] ${request} failed${status ? ` (${status})` : ""}: ${message}`)

    return Promise.reject(new ApiError(message, status, error.response?.data))
  },
)
