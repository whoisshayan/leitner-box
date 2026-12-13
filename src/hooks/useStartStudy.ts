import { useCallback } from 'react'
import { useNavigate } from 'react-router'
import { useConfirm } from '../components/confirm/useConfirm.ts'
import { useToast } from '../components/toast/useToast.ts'
import { planStart } from '../domain/session.ts'
import type { SessionMode } from '../domain/types.ts'
import { formatDateTime, formatRelative } from '../lib/format.ts'
import { useAppActions, useAppState } from '../state/hooks.ts'

export const SESSION_ROUTE = '/study/session'

/**
 * "Study this deck" from any page. The checks (empty deck, nothing due) run before any
 * question is asked; an unfinished session of another deck is ended only with consent.
 */
export function useStartStudy(): (deckId: string, mode: SessionMode) => Promise<void> {
  const { data } = useAppState()
  const actions = useAppActions()
  const confirm = useConfirm()
  const notify = useToast()
  const navigate = useNavigate()

  return useCallback(
    async (deckId: string, mode: SessionMode) => {
      const now = Date.now()
      const plan = planStart(data, deckId, now)
      switch (plan.kind) {
        case 'resume':
          navigate(SESSION_ROUTE)
          return
        case 'empty-deck':
          notify('این مجموعه کارتی ندارد. اول چند کارت اضافه کنید.')
          return
        case 'no-due':
          notify(`هیچ کارتی برای مرور آماده نیست. نوبت بعدی ${formatRelative(plan.nextReviewAt, now)}، ${formatDateTime(plan.nextReviewAt)}.`)
          return
        case 'replace': {
          const otherName = data.decks.find((deck) => deck.id === plan.current.deckId)?.name ?? ''
          const confirmed = await confirm({
            title: 'جلسه نیمه‌تمام پایان یابد؟',
            message: `یک جلسه نیمه‌تمام برای «${otherName}» دارید. با شروع جلسه تازه، آن جلسه پایان می‌یابد و نتیجه‌اش در تاریخچه ثبت می‌شود.`,
            confirmLabel: 'پایان و شروع جلسه تازه',
          })
          if (!confirmed) return
          actions.startSession(deckId, mode, true)
          navigate(SESSION_ROUTE)
          return
        }
        case 'start':
          actions.startSession(deckId, mode, false)
          navigate(SESSION_ROUTE)
      }
    },
    [data, actions, confirm, notify, navigate],
  )
}
