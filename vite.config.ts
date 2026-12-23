import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// A production build must never talk to the API over plain http (tokens
// and sales would travel unencrypted). Local addresses stay allowed so a
// developer can still build against http://localhost.
function assertSecureApiUrl(mode: string) {
  if (mode !== 'production') return
  const apiUrl = loadEnv(mode, process.cwd(), 'VITE_').VITE_API_URL || ''
  if (!apiUrl) throw new Error('VITE_API_URL is required for production builds.')
  const isLocal = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(apiUrl)
  if (/^http:\/\//i.test(apiUrl) && !isLocal) {
    throw new Error(`VITE_API_URL must use https:// in production builds (got ${apiUrl}).`)
  }
  let parsed: URL
  try { parsed = new URL(apiUrl) } catch { throw new Error(`VITE_API_URL must be an absolute URL (got ${apiUrl}).`) }
  if (parsed.username || parsed.password || !['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('VITE_API_URL must be an http(s) URL without embedded credentials.')
  }
  if (!parsed.pathname.replace(/\/$/, '').endsWith('/api')) {
    throw new Error(`VITE_API_URL must end in /api (got ${apiUrl}).`)
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  assertSecureApiUrl(mode)
  return {
  build: {
    // Never publish source maps for the production bundle.
    sourcemap: false,
  },
  plugins: [
    react(),
    tailwindcss(),
  ],
  }
})
