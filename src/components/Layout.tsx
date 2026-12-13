import { Suspense } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { cx } from '../lib/cx.ts'
import { useAppState } from '../state/hooks.ts'
import { Icon, type IconName } from './Icon.tsx'
import { LoadingState } from './LoadingState.tsx'
import { StorageBanner } from './StorageBanner.tsx'
import styles from './Layout.module.css'

interface NavItem {
  to: string
  label: string
  icon: IconName
}

const NAV: readonly NavItem[] = [
  { to: '/decks', label: 'مجموعه‌ها', icon: 'decks' },
  { to: '/study', label: 'جلسات مطالعه', icon: 'study' },
  { to: '/cards', label: 'همه کارت‌ها', icon: 'cards' },
  { to: '/settings', label: 'تنظیمات', icon: 'settings' },
]

export const SESSION_PATH = '/study/session'

/** App frame. On the session page the chrome disappears so the card is the only focus (spec §4.4). */
export function Layout() {
  const { data, settings } = useAppState()
  const { pathname } = useLocation()
  const focusMode = pathname === SESSION_PATH

  return (
    <div className={cx(styles.app, focusMode && styles.focus)}>
      {focusMode ? null : (
        <header className={styles.header}>
          <div className={styles.bar}>
            <Link to="/decks" className={styles.brand}>
              <svg className={styles.mark} viewBox="0 0 32 32" aria-hidden="true">
                <rect x="2" y="18" width="5" height="12" rx="1.5" />
                <rect x="8" y="14" width="5" height="16" rx="1.5" />
                <rect x="14" y="10" width="5" height="20" rx="1.5" />
                <rect x="20" y="6" width="5" height="24" rx="1.5" />
                <rect x="26" y="2" width="4" height="28" rx="1.5" />
              </svg>
              <span>جعبه لایتنر</span>
            </Link>
            {settings.intervalUnit === 'minute' ? (
              <Link to="/settings" className="badge badge-warn" title="فاصله‌های مرور بر حسب دقیقه حساب می‌شوند">
                حالت آزمایشی: دقیقه
              </Link>
            ) : null}
            <nav className={styles.nav} aria-label="بخش‌های برنامه">
              {NAV.map((item) => (
                <NavLink key={item.to} to={item.to} className={({ isActive }) => cx(styles.navLink, isActive && styles.active)}>
                  <Icon name={item.icon} />
                  <span>{item.label}</span>
                  {item.to === '/study' && data.session ? <span className={styles.dot} title="یک جلسه نیمه‌تمام دارید" /> : null}
                </NavLink>
              ))}
            </nav>
          </div>
        </header>
      )}
      <main id="main" className={styles.main}>
        <StorageBanner />
        <Suspense fallback={<LoadingState />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}
