import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    // 元件測試需要 DOM；store 的 axios 實例也會讀取 window.location
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // 每個測試前重設 mock（呼叫紀錄與實作），避免互相污染
    mockReset: true,
  },
})
