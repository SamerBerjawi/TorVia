import clsx from 'clsx'
import type { ReactNode } from 'react'

/**
 * The frame of every full-page route (Search, RSS, Create, Statistics, Logs, Settings), in every skin: one content width,
 * gutter and header (title left, the page's own controls right), so pages line up when you switch between them.
 * Sizes are `--page-*` in app.css. `fill` pages keep the header in place and scroll inside their own panels (lists,
 * tables, split views); the others scroll as a whole under a sticky header.
 */
export function Page({ title, actions, fill = false, className, children }: {
  title: string
  actions?: ReactNode
  fill?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div className={clsx('page', fill && 'page--fill', className)}>
      <header className="page__head">
        <h1 className="page__title">{title}</h1>
        {actions !== undefined && <div className="page__actions">{actions}</div>}
      </header>
      {children}
    </div>
  )
}
