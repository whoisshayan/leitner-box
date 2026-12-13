import { lazy } from 'react'

// Each page is its own chunk; the <Suspense> fallback in <Layout> is the loading state.
export const DecksPage = lazy(() => import('./DecksPage.tsx').then((module) => ({ default: module.DecksPage })))
export const DeckPage = lazy(() => import('./DeckPage.tsx').then((module) => ({ default: module.DeckPage })))
export const QuizPage = lazy(() => import('./QuizPage.tsx').then((module) => ({ default: module.QuizPage })))
export const StudyPage = lazy(() => import('./StudyPage.tsx').then((module) => ({ default: module.StudyPage })))
export const SessionPage = lazy(() => import('./SessionPage.tsx').then((module) => ({ default: module.SessionPage })))
export const ResultPage = lazy(() => import('./ResultPage.tsx').then((module) => ({ default: module.ResultPage })))
export const CardsPage = lazy(() => import('./CardsPage.tsx').then((module) => ({ default: module.CardsPage })))
export const SettingsPage = lazy(() => import('./SettingsPage.tsx').then((module) => ({ default: module.SettingsPage })))
