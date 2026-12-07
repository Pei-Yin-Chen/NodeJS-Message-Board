import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import MessageCard from './MessageCard'
import { useAuthStore } from '../store/useAuthStore'
import { useMessageStore } from '../store/useMessageStore'

const initialAuthState = useAuthStore.getState()
const initialMessageState = useMessageStore.getState()

// 以假函式取代 store 的 action，元件測試只關心「有沒有以正確參數呼叫」
const updateMessage = vi.fn()
const deleteMessage = vi.fn()

const owner = {
  id: 'u1',
  username: 'owner',
  email: 'owner@test.com',
}

const message = {
  _id: 'm1',
  content: '原本的留言',
  user: { _id: 'u1', username: 'owner' },
  createdAt: '2026-01-15T12:00:00.000Z',
  updatedAt: '2026-01-15T12:00:00.000Z',
}

const loginAs = (user: typeof owner | null) =>
  useAuthStore.setState({ user, isInitialized: true })

// MUI 的 IconButton 沒有文字，這裡用 icon 內建的 data-testid 取得按鈕
const clickEdit = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByTestId('EditIcon'))
const clickDelete = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByTestId('DeleteIcon'))

beforeEach(() => {
  useAuthStore.setState(initialAuthState, true)
  useMessageStore.setState(initialMessageState, true)
  useMessageStore.setState({ updateMessage, deleteMessage })
  updateMessage.mockResolvedValue({ success: true })
  deleteMessage.mockResolvedValue({ success: true })
})

describe('MessageCard', () => {
  describe('顯示', () => {
    it('顯示使用者名稱、留言內容與時間', () => {
      render(<MessageCard message={message} />)

      expect(screen.getByText('owner')).toBeInTheDocument()
      expect(screen.getByText('原本的留言')).toBeInTheDocument()
      expect(screen.getByText(/2026\/01\/15/)).toBeInTheDocument()
    })

    it('留言作者資料缺失時顯示「未知使用者」', () => {
      render(<MessageCard message={{ ...message, user: undefined as never }} />)

      expect(screen.getByText('未知使用者')).toBeInTheDocument()
    })
  })

  describe('權限：只有留言本人能編輯與刪除', () => {
    it('未登入時不顯示編輯與刪除按鈕', () => {
      render(<MessageCard message={message} />)

      expect(screen.queryByTestId('EditIcon')).not.toBeInTheDocument()
      expect(screen.queryByTestId('DeleteIcon')).not.toBeInTheDocument()
    })

    it('登入者不是作者時不顯示按鈕', () => {
      loginAs({ ...owner, id: 'u2' })

      render(<MessageCard message={message} />)

      expect(screen.queryByTestId('EditIcon')).not.toBeInTheDocument()
      expect(screen.queryByTestId('DeleteIcon')).not.toBeInTheDocument()
    })

    it('用 userId 判斷：暱稱相同但 id 不同仍視為他人', () => {
      loginAs({ ...owner, id: 'u2', username: 'owner' })

      render(<MessageCard message={message} />)

      expect(screen.queryByTestId('EditIcon')).not.toBeInTheDocument()
    })

    it('登入者是作者時顯示編輯與刪除按鈕', () => {
      loginAs(owner)

      render(<MessageCard message={message} />)

      expect(screen.getByTestId('EditIcon')).toBeInTheDocument()
      expect(screen.getByTestId('DeleteIcon')).toBeInTheDocument()
    })
  })

  describe('編輯', () => {
    beforeEach(() => loginAs(owner))

    it('點編輯後出現帶有原內容的輸入框，並隱藏編輯與刪除按鈕', async () => {
      const user = userEvent.setup()
      render(<MessageCard message={message} />)

      await clickEdit(user)

      expect(screen.getByRole('textbox')).toHaveValue('原本的留言')
      expect(screen.getByText('5 / 500')).toBeInTheDocument()
      expect(screen.queryByTestId('EditIcon')).not.toBeInTheDocument()
      expect(screen.queryByTestId('DeleteIcon')).not.toBeInTheDocument()
    })

    it('儲存成功時以正確參數呼叫 updateMessage 並離開編輯模式', async () => {
      const user = userEvent.setup()
      render(<MessageCard message={message} />)

      await clickEdit(user)
      await user.clear(screen.getByRole('textbox'))
      await user.type(screen.getByRole('textbox'), '修改後的留言')
      await user.click(screen.getByRole('button', { name: '儲存' }))

      expect(updateMessage).toHaveBeenCalledWith('m1', '修改後的留言')
      await waitFor(() =>
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument(),
      )
    })

    it('儲存失敗時顯示錯誤訊息並停留在編輯模式', async () => {
      updateMessage.mockResolvedValue({
        success: false,
        message: '只能修改自己的留言',
      })
      const user = userEvent.setup()
      render(<MessageCard message={message} />)

      await clickEdit(user)
      await user.click(screen.getByRole('button', { name: '儲存' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
        '只能修改自己的留言',
      )
      expect(screen.getByRole('textbox')).toBeInTheDocument()
    })

    it('失敗後重新輸入會清除錯誤訊息', async () => {
      updateMessage.mockResolvedValue({ success: false, message: '更新失敗' })
      const user = userEvent.setup()
      render(<MessageCard message={message} />)

      await clickEdit(user)
      await user.click(screen.getByRole('button', { name: '儲存' }))
      await screen.findByRole('alert')

      await user.type(screen.getByRole('textbox'), '!')

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('內容為空白時儲存按鈕被停用，且不會呼叫 updateMessage', async () => {
      const user = userEvent.setup()
      render(<MessageCard message={message} />)

      await clickEdit(user)
      await user.clear(screen.getByRole('textbox'))

      expect(screen.getByRole('button', { name: '儲存' })).toBeDisabled()
      expect(updateMessage).not.toHaveBeenCalled()
    })

    it('儲存中顯示「儲存中…」並停用按鈕，避免重複送出', async () => {
      let resolveUpdate: (value: { success: boolean }) => void = () => {}
      updateMessage.mockReturnValue(
        new Promise((resolve) => {
          resolveUpdate = resolve
        }),
      )
      const user = userEvent.setup()
      render(<MessageCard message={message} />)

      await clickEdit(user)
      await user.click(screen.getByRole('button', { name: '儲存' }))

      expect(screen.getByRole('button', { name: '儲存中…' })).toBeDisabled()
      expect(screen.getByRole('button', { name: '取消' })).toBeDisabled()

      resolveUpdate({ success: true })
      await waitFor(() =>
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument(),
      )
      expect(updateMessage).toHaveBeenCalledTimes(1)
    })

    it('取消編輯時還原內容且不呼叫 updateMessage', async () => {
      const user = userEvent.setup()
      render(<MessageCard message={message} />)

      await clickEdit(user)
      await user.type(screen.getByRole('textbox'), '亂打的字')
      await user.click(screen.getByRole('button', { name: '取消' }))

      expect(updateMessage).not.toHaveBeenCalled()
      expect(screen.getByText('原本的留言')).toBeInTheDocument()

      // 再次進入編輯，應該是原內容而不是上次打到一半的字
      await clickEdit(user)
      expect(screen.getByRole('textbox')).toHaveValue('原本的留言')
    })
  })

  describe('刪除', () => {
    beforeEach(() => loginAs(owner))

    it('點刪除後先出現確認對話框，尚未呼叫 deleteMessage', async () => {
      const user = userEvent.setup()
      render(<MessageCard message={message} />)

      await clickDelete(user)

      expect(await screen.findByRole('dialog')).toHaveTextContent(
        '確定要刪除這則留言嗎？',
      )
      expect(deleteMessage).not.toHaveBeenCalled()
    })

    it('確認刪除時以留言 id 呼叫 deleteMessage 並關閉對話框', async () => {
      const user = userEvent.setup()
      render(<MessageCard message={message} />)

      await clickDelete(user)
      await user.click(await screen.findByRole('button', { name: '刪除' }))

      expect(deleteMessage).toHaveBeenCalledWith('m1')
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      )
    })

    it('取消刪除時關閉對話框且不呼叫 deleteMessage', async () => {
      const user = userEvent.setup()
      render(<MessageCard message={message} />)

      await clickDelete(user)
      const dialog = await screen.findByRole('dialog')
      await user.click(within(dialog).getByRole('button', { name: '取消' }))

      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      )
      expect(deleteMessage).not.toHaveBeenCalled()
    })
  })
})
