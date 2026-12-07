import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../api/axiosInstance'
import { useAuthStore } from './useAuthStore'

// 以假的 axios 取代真實請求，只測 store 的邏輯
vi.mock('../api/axiosInstance', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}))

const mockGet = vi.mocked(api.get)
const mockPost = vi.mocked(api.post)
const mockPatch = vi.mocked(api.patch)

const initialState = useAuthStore.getState()

const testUser = {
  id: 'u1',
  username: 'tester',
  email: 'tester@test.com',
  createdAt: '2026-01-01T00:00:00.000Z',
}

// 模擬 Axios 錯誤格式：err.response.data.message
const apiError = (message: string) => ({ response: { data: { message } } })

beforeEach(() => {
  // 每個測試前把 store 還原成初始狀態
  useAuthStore.setState(initialState, true)
})

describe('useAuthStore', () => {
  it('初始狀態為未登入且尚未初始化', () => {
    const state = useAuthStore.getState()

    expect(state.user).toBeNull()
    expect(state.isInitialized).toBe(false)
  })

  describe('checkAuth', () => {
    it('已登入時寫入使用者並標記為已初始化', async () => {
      mockGet.mockResolvedValueOnce({ data: { user: testUser } } as never)

      await useAuthStore.getState().checkAuth()

      const state = useAuthStore.getState()
      expect(mockGet).toHaveBeenCalledWith('/auth/me')
      expect(state.user).toEqual(testUser)
      expect(state.isInitialized).toBe(true)
    })

    it('未登入（401）時使用者為 null 但仍標記為已初始化', async () => {
      mockGet.mockRejectedValueOnce(apiError('沒有登入權限'))

      await useAuthStore.getState().checkAuth()

      const state = useAuthStore.getState()
      expect(state.user).toBeNull()
      expect(state.isInitialized).toBe(true)
    })

    it('失敗時清除原有的登入狀態', async () => {
      useAuthStore.setState({ user: testUser, isInitialized: true })
      mockGet.mockRejectedValueOnce(new Error('Network Error'))

      await useAuthStore.getState().checkAuth()

      expect(useAuthStore.getState().user).toBeNull()
    })
  })

  describe('registerAction', () => {
    const registerData = {
      email: 'new@test.com',
      username: 'newuser',
      password: 'password123',
    }

    it('成功時回傳 success，且不會自動登入', async () => {
      mockPost.mockResolvedValueOnce({ data: { message: '註冊成功' } } as never)

      const result = await useAuthStore.getState().registerAction(registerData)

      expect(mockPost).toHaveBeenCalledWith('/auth/register', registerData)
      expect(result).toEqual({ success: true })
      expect(useAuthStore.getState().user).toBeNull()
    })

    it('失敗時回傳後端錯誤訊息', async () => {
      mockPost.mockRejectedValueOnce(apiError('該 Email 已被註冊'))

      const result = await useAuthStore.getState().registerAction(registerData)

      expect(result).toEqual({
        success: false,
        error: { message: '該 Email 已被註冊' },
      })
    })

    it('失敗且沒有後端訊息時回傳預設訊息', async () => {
      mockPost.mockRejectedValueOnce(new Error('Network Error'))

      const result = await useAuthStore.getState().registerAction(registerData)

      expect(result).toEqual({
        success: false,
        error: { message: '註冊失敗' },
      })
    })
  })

  describe('loginAction', () => {
    const credentials = { email: 'tester@test.com', password: 'password123' }

    it('成功時寫入使用者並標記為已初始化', async () => {
      mockPost.mockResolvedValueOnce({ data: { user: testUser } } as never)

      const result = await useAuthStore.getState().loginAction(credentials)

      const state = useAuthStore.getState()
      expect(mockPost).toHaveBeenCalledWith('/auth/login', credentials)
      expect(result).toEqual({ success: true })
      expect(state.user).toEqual(testUser)
      expect(state.isInitialized).toBe(true)
    })

    it('失敗時回傳後端錯誤訊息且不寫入使用者', async () => {
      mockPost.mockRejectedValueOnce(apiError('帳號或密碼錯誤'))

      const result = await useAuthStore.getState().loginAction(credentials)

      expect(result).toEqual({
        success: false,
        error: { message: '帳號或密碼錯誤' },
      })
      expect(useAuthStore.getState().user).toBeNull()
    })

    it('失敗且沒有後端訊息時回傳預設訊息', async () => {
      mockPost.mockRejectedValueOnce(new Error('Network Error'))

      const result = await useAuthStore.getState().loginAction(credentials)

      expect(result).toEqual({
        success: false,
        error: { message: '登入失敗，請稍後再試' },
      })
    })
  })

  describe('logout', () => {
    it('成功時清空使用者', async () => {
      useAuthStore.setState({ user: testUser, isInitialized: true })
      mockPost.mockResolvedValueOnce({ data: { message: '登出成功' } } as never)

      await useAuthStore.getState().logout()

      expect(mockPost).toHaveBeenCalledWith('/auth/logout')
      expect(useAuthStore.getState().user).toBeNull()
    })

    it('API 失敗時仍然清空前端的登入狀態', async () => {
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {})
      useAuthStore.setState({ user: testUser, isInitialized: true })
      mockPost.mockRejectedValueOnce(new Error('Network Error'))

      await useAuthStore.getState().logout()

      const state = useAuthStore.getState()
      expect(state.user).toBeNull()
      expect(state.isInitialized).toBe(true)
      expect(consoleError).toHaveBeenCalled()
    })
  })

  describe('updateProfile', () => {
    it('成功時更新使用者暱稱', async () => {
      useAuthStore.setState({ user: testUser, isInitialized: true })
      mockPatch.mockResolvedValueOnce({
        data: { user: { ...testUser, username: '新暱稱' } },
      } as never)

      const result = await useAuthStore.getState().updateProfile('新暱稱')

      expect(mockPatch).toHaveBeenCalledWith('/auth/profile', {
        username: '新暱稱',
      })
      expect(result).toEqual({ success: true })
      expect(useAuthStore.getState().user?.username).toBe('新暱稱')
    })

    it('失敗時回傳後端錯誤訊息且保留原本的使用者', async () => {
      useAuthStore.setState({ user: testUser, isInitialized: true })
      mockPatch.mockRejectedValueOnce(apiError('使用者名稱至少需要 2 個字'))

      const result = await useAuthStore.getState().updateProfile('a')

      expect(result).toEqual({
        success: false,
        error: { message: '使用者名稱至少需要 2 個字' },
      })
      expect(useAuthStore.getState().user).toEqual(testUser)
    })

    it('失敗且沒有後端訊息時回傳預設訊息', async () => {
      mockPatch.mockRejectedValueOnce(new Error('Network Error'))

      const result = await useAuthStore.getState().updateProfile('新暱稱')

      expect(result).toEqual({
        success: false,
        error: { message: '更新失敗' },
      })
    })
  })
})
