import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../api/axiosInstance'
import { useMessageStore } from './useMessageStore'

// 以假的 axios 取代真實請求，只測 store 的邏輯
vi.mock('../api/axiosInstance', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}))

const mockGet = vi.mocked(api.get)
const mockPost = vi.mocked(api.post)
const mockPut = vi.mocked(api.put)
const mockDelete = vi.mocked(api.delete)

const initialState = useMessageStore.getState()

const makeMessage = (id: string, content = `內容 ${id}`) => ({
  _id: id,
  content,
  user: { _id: 'u1', username: 'tester' },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
})

// 模擬 Axios 錯誤格式：err.response.data.message
const apiError = (message: string) => ({ response: { data: { message } } })

beforeEach(() => {
  // 每個測試前把 store 還原成初始狀態
  useMessageStore.setState(initialState, true)
})

describe('useMessageStore', () => {
  describe('fetchMessages', () => {
    it('成功時寫入留言、cursor 與 hasMore', async () => {
      mockGet.mockResolvedValueOnce({
        data: {
          messages: [makeMessage('2'), makeMessage('1')],
          nextCursor: '1',
          hasMore: true,
        },
      } as never)

      await useMessageStore.getState().fetchMessages()

      const state = useMessageStore.getState()
      expect(mockGet).toHaveBeenCalledWith('/messages', {
        params: { limit: 10 },
      })
      expect(state.messages.map((m) => m._id)).toEqual(['2', '1'])
      expect(state.nextCursor).toBe('1')
      expect(state.hasMore).toBe(true)
      expect(state.isFetching).toBe(false)
      expect(state.error).toBeNull()
    })

    it('成功時清除 newMessagesAvailable', async () => {
      useMessageStore.setState({ newMessagesAvailable: true })
      mockGet.mockResolvedValueOnce({
        data: { messages: [], nextCursor: null, hasMore: false },
      } as never)

      await useMessageStore.getState().fetchMessages()

      expect(useMessageStore.getState().newMessagesAvailable).toBe(false)
    })

    it('失敗時使用後端回傳的錯誤訊息', async () => {
      mockGet.mockRejectedValueOnce(apiError('資料庫忙碌中'))

      await useMessageStore.getState().fetchMessages()

      const state = useMessageStore.getState()
      expect(state.error).toBe('資料庫忙碌中')
      expect(state.isFetching).toBe(false)
    })

    it('失敗且沒有後端訊息時使用預設訊息', async () => {
      mockGet.mockRejectedValueOnce(new Error('Network Error'))

      await useMessageStore.getState().fetchMessages()

      expect(useMessageStore.getState().error).toBe('無法載入留言')
    })

    it('失敗時保留原本的快取留言', async () => {
      useMessageStore.setState({ messages: [makeMessage('1')] })
      mockGet.mockRejectedValueOnce(new Error('Network Error'))

      await useMessageStore.getState().fetchMessages()

      expect(useMessageStore.getState().messages).toHaveLength(1)
    })

    it('已在載入中時不會重複發送請求', async () => {
      useMessageStore.setState({ isFetching: true })

      await useMessageStore.getState().fetchMessages()

      expect(mockGet).not.toHaveBeenCalled()
    })
  })

  describe('loadMoreMessages', () => {
    it('帶 cursor 取得下一頁並附加在列表尾端', async () => {
      useMessageStore.setState({
        messages: [makeMessage('3')],
        nextCursor: '3',
        hasMore: true,
      })
      mockGet.mockResolvedValueOnce({
        data: {
          messages: [makeMessage('2'), makeMessage('1')],
          nextCursor: null,
          hasMore: false,
        },
      } as never)

      await useMessageStore.getState().loadMoreMessages()

      const state = useMessageStore.getState()
      expect(mockGet).toHaveBeenCalledWith('/messages', {
        params: { limit: 10, cursor: '3' },
      })
      expect(state.messages.map((m) => m._id)).toEqual(['3', '2', '1'])
      expect(state.nextCursor).toBeNull()
      expect(state.hasMore).toBe(false)
      expect(state.isLoadingMore).toBe(false)
    })

    it('hasMore 為 false 時不發送請求', async () => {
      useMessageStore.setState({ hasMore: false, nextCursor: '1' })

      await useMessageStore.getState().loadMoreMessages()

      expect(mockGet).not.toHaveBeenCalled()
    })

    it('沒有 nextCursor 時不發送請求', async () => {
      useMessageStore.setState({ hasMore: true, nextCursor: null })

      await useMessageStore.getState().loadMoreMessages()

      expect(mockGet).not.toHaveBeenCalled()
    })

    it('已在載入更多時不會重複發送請求', async () => {
      useMessageStore.setState({
        hasMore: true,
        nextCursor: '1',
        isLoadingMore: true,
      })

      await useMessageStore.getState().loadMoreMessages()

      expect(mockGet).not.toHaveBeenCalled()
    })

    it('首頁載入中時不會載入更多', async () => {
      useMessageStore.setState({
        hasMore: true,
        nextCursor: '1',
        isFetching: true,
      })

      await useMessageStore.getState().loadMoreMessages()

      expect(mockGet).not.toHaveBeenCalled()
    })

    it('失敗時設定錯誤、關閉 loading，且保留既有留言', async () => {
      useMessageStore.setState({
        messages: [makeMessage('3')],
        nextCursor: '3',
        hasMore: true,
      })
      mockGet.mockRejectedValueOnce(new Error('Network Error'))

      await useMessageStore.getState().loadMoreMessages()

      const state = useMessageStore.getState()
      expect(state.error).toBe('無法載入更多留言')
      expect(state.isLoadingMore).toBe(false)
      expect(state.messages).toHaveLength(1)
    })
  })

  describe('addMessage', () => {
    it('成功時把新留言放到列表最前面並清除新留言提示', async () => {
      useMessageStore.setState({
        messages: [makeMessage('1')],
        newMessagesAvailable: true,
      })
      mockPost.mockResolvedValueOnce({ data: makeMessage('2') } as never)

      const result = await useMessageStore.getState().addMessage('內容 2')

      const state = useMessageStore.getState()
      expect(mockPost).toHaveBeenCalledWith('/messages', { content: '內容 2' })
      expect(result).toEqual({ success: true })
      expect(state.messages.map((m) => m._id)).toEqual(['2', '1'])
      expect(state.newMessagesAvailable).toBe(false)
    })

    it('失敗時回傳後端訊息且不改變列表', async () => {
      useMessageStore.setState({ messages: [makeMessage('1')] })
      mockPost.mockRejectedValueOnce(apiError('留言不能超過 500 字'))

      const result = await useMessageStore.getState().addMessage('太長')

      expect(result).toEqual({ success: false, message: '留言不能超過 500 字' })
      expect(useMessageStore.getState().messages).toHaveLength(1)
    })

    it('失敗且沒有後端訊息時回傳預設訊息', async () => {
      mockPost.mockRejectedValueOnce(new Error('Network Error'))

      const result = await useMessageStore.getState().addMessage('內容')

      expect(result).toEqual({ success: false, message: '發布失敗' })
    })
  })

  describe('updateMessage', () => {
    it('成功時只替換對應 id 的留言', async () => {
      const other = makeMessage('1')
      useMessageStore.setState({ messages: [makeMessage('2'), other] })
      mockPut.mockResolvedValueOnce({
        data: makeMessage('2', '已修改'),
      } as never)

      const result = await useMessageStore
        .getState()
        .updateMessage('2', '已修改')

      const state = useMessageStore.getState()
      expect(mockPut).toHaveBeenCalledWith('/messages/2', { content: '已修改' })
      expect(result).toEqual({ success: true })
      expect(state.messages[0].content).toBe('已修改')
      // 其他留言的參照不變（memo 能生效的前提）
      expect(state.messages[1]).toBe(other)
    })

    it('失敗時回傳後端訊息且不改變列表', async () => {
      useMessageStore.setState({ messages: [makeMessage('1', '原內容')] })
      mockPut.mockRejectedValueOnce(apiError('只能修改自己的留言'))

      const result = await useMessageStore
        .getState()
        .updateMessage('1', '新內容')

      expect(result).toEqual({ success: false, message: '只能修改自己的留言' })
      expect(useMessageStore.getState().messages[0].content).toBe('原內容')
    })

    it('沒有回應內容時回傳預設訊息', async () => {
      mockPut.mockRejectedValueOnce(new Error('Network Error'))

      const result = await useMessageStore.getState().updateMessage('1', '內容')

      expect(result).toEqual({ success: false, message: '更新失敗' })
    })
  })

  describe('deleteMessage', () => {
    it('成功時從列表移除該留言', async () => {
      useMessageStore.setState({
        messages: [makeMessage('2'), makeMessage('1')],
      })
      mockDelete.mockResolvedValueOnce({} as never)

      const result = await useMessageStore.getState().deleteMessage('2')

      expect(mockDelete).toHaveBeenCalledWith('/messages/2')
      expect(result).toEqual({ success: true })
      expect(useMessageStore.getState().messages.map((m) => m._id)).toEqual([
        '1',
      ])
    })

    it('失敗時回傳後端訊息且保留留言', async () => {
      useMessageStore.setState({ messages: [makeMessage('1')] })
      mockDelete.mockRejectedValueOnce(apiError('只能刪除自己的留言'))

      const result = await useMessageStore.getState().deleteMessage('1')

      expect(result).toEqual({ success: false, message: '只能刪除自己的留言' })
      expect(useMessageStore.getState().messages).toHaveLength(1)
    })
  })

  describe('checkForNewMessages', () => {
    it('本地沒有留言時不發送請求', async () => {
      await useMessageStore.getState().checkForNewMessages()

      expect(mockGet).not.toHaveBeenCalled()
    })

    it('載入中時不發送請求', async () => {
      useMessageStore.setState({
        messages: [makeMessage('1')],
        isFetching: true,
      })

      await useMessageStore.getState().checkForNewMessages()

      expect(mockGet).not.toHaveBeenCalled()
    })

    it('伺服器最新留言與本地不同時顯示新留言提示', async () => {
      useMessageStore.setState({ messages: [makeMessage('1')] })
      mockGet.mockResolvedValueOnce({
        data: { messages: [makeMessage('2')], nextCursor: '2', hasMore: true },
      } as never)

      await useMessageStore.getState().checkForNewMessages()

      expect(mockGet).toHaveBeenCalledWith('/messages', {
        params: { limit: 1 },
      })
      expect(useMessageStore.getState().newMessagesAvailable).toBe(true)
    })

    it('伺服器最新留言與本地相同時不顯示提示', async () => {
      useMessageStore.setState({
        messages: [makeMessage('1')],
        newMessagesAvailable: true,
      })
      mockGet.mockResolvedValueOnce({
        data: { messages: [makeMessage('1')], nextCursor: '1', hasMore: false },
      } as never)

      await useMessageStore.getState().checkForNewMessages()

      expect(useMessageStore.getState().newMessagesAvailable).toBe(false)
    })

    it('請求失敗時不顯示提示', async () => {
      useMessageStore.setState({
        messages: [makeMessage('1')],
        newMessagesAvailable: true,
      })
      mockGet.mockRejectedValueOnce(new Error('Network Error'))

      await useMessageStore.getState().checkForNewMessages()

      expect(useMessageStore.getState().newMessagesAvailable).toBe(false)
    })
  })
})
