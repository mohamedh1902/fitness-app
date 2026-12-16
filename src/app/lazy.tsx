import { lazy, type ComponentType } from 'react'

/**
 * Like React.lazy, but once the code has been fetched (by preload() or an earlier render) the screen
 * renders straight away. Plain React.lazy suspends on its first render even when the module is
 * already downloaded, and React then holds the fallback for about 300 ms, which showed as a skeleton
 * flash the first time each screen or sheet opened.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPreload<P extends Record<string, any>>(load: () => Promise<{ default: ComponentType<P> }>) {
  let Loaded: ComponentType<P> | undefined
  let pending: Promise<unknown> | undefined
  const preload = () => (pending ??= load().then(m => { Loaded = m.default }, e => { pending = undefined; throw e }))
  const Lazy = lazy(() => preload().then(() => ({ default: Loaded! })))
  const C = (props: P) => Loaded ? <Loaded {...props} /> : <Lazy {...props} />
  return Object.assign(C, { preload })
}
