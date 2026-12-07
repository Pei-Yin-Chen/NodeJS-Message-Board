import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    // store 為純邏輯測試，不需要 DOM 環境
    environment: 'node',
    // 每個測試前重設 mock（呼叫紀錄與實作），避免互相污染
    mockReset: true,
  },
})
