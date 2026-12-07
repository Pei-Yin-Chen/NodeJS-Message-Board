import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// 未啟用 globals，Testing Library 不會自動清理 DOM，需手動在每個測試後卸載元件
afterEach(() => {
  cleanup()
})
