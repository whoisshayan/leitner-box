import { createHashRouter, Navigate } from 'react-router'
import { Layout } from './components/Layout.tsx'
import { NotFoundPage } from './pages/NotFoundPage.tsx'
import { CardsPage, DeckPage, DecksPage, QuizPage, ResultPage, SessionPage, SettingsPage, StudyPage } from './pages/lazy.ts'
import { RouteError } from './pages/RouteError.tsx'

/** Hash routing: reloading any page works on any static host (or from dist/ on disk). */
export const router = createHashRouter([
  {
    path: '/',
    element: <Layout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <Navigate to="/decks" replace /> },
      { path: 'decks', element: <DecksPage /> },
      { path: 'decks/:deckId', element: <DeckPage /> },
      { path: 'decks/:deckId/quiz', element: <QuizPage /> },
      { path: 'study', element: <StudyPage /> },
      { path: 'study/session', element: <SessionPage /> },
      { path: 'study/results/:sessionId', element: <ResultPage /> },
      { path: 'cards', element: <CardsPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
