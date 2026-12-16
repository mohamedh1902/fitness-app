import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, useDatabase } from '../../src/db/db'
import * as repo from '../../src/db/repo'
import { autoBackup, listBackups, restoreBackup, takeBackup } from '../../src/services/backups'

const store = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }
let n = 0

describe('on-device backups', () => {
  beforeEach(async () => { store.clear(); useDatabase('backups-' + n++); await repo.ensureSeeded(); await repo.whenCatalogueReady() })

  it('restores exactly what was saved, keeps a pre-restore copy, the library and the AI key', async () => {
    await repo.saveProfile({ name: 'Before', onboarded: true })
    await repo.saveSettings({ ai: { provider: 'anthropic', apiKey: 'sk-secret', model: 'm', allowDataAccess: false } })
    await db.weights.put({ id: 'w1', date: '2026-12-01', kg: 80, at: 1 } as never)
    const libBefore = await db.exercises.count()
    const snap = await takeBackup('manual')
    expect(snap.data).not.toContain('sk-secret')
    expect(snap.counts.weights).toBe(1)
    expect(snap.counts.exercises ?? 0).toBeLessThan(10) // built-in library not copied

    await repo.saveProfile({ name: 'After' })
    await db.weights.put({ id: 'w2', date: '2026-12-02', kg: 79, at: 2 } as never)
    await db.weights.update('w1', { kg: 99 })
    await restoreBackup(snap.id)

    expect((await db.profile.get('me'))?.name).toBe('Before')
    expect((await db.weights.toArray()).map(w => [w.id, w.kg])).toEqual([['w1', 80]])
    expect(await db.exercises.count()).toBe(libBefore)
    expect((await db.settings.get('settings'))?.ai.apiKey).toBe('sk-secret')
    const kinds = (await listBackups()).map(b => b.kind)
    expect(kinds).toContain('pre-restore')
    // and the restore can be undone from the pre-restore copy
    const pre = (await listBackups()).find(b => b.kind === 'pre-restore')!
    await restoreBackup(pre.id)
    expect((await db.weights.count())).toBe(2)
    expect((await db.profile.get('me'))?.name).toBe('After')
  })

  it('takes one daily backup, one on update, and keeps only the newest', async () => {
    await repo.saveProfile({ onboarded: true })
    await autoBackup(); await autoBackup()
    expect((await listBackups()).filter(b => b.kind === 'daily')).toHaveLength(1)
    store.set('app-build', 'older')
    await autoBackup()
    expect((await listBackups()).filter(b => b.kind === 'pre-update')).toHaveLength(1)
    for (let i = 0; i < 9; i++) await takeBackup('daily')
    expect((await listBackups()).filter(b => b.kind === 'daily')).toHaveLength(7)
  })

  it('skips people who have not set up the app yet', async () => {
    await autoBackup()
    expect(await listBackups()).toHaveLength(0)
  })
})
