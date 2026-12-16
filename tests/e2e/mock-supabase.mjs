// In-memory stand-in for the Supabase Auth and REST endpoints the app uses, wired through Playwright routing.
// It mimics the server rules that matter: hashed-password check, confirmation before sign-in, token expiry,
// refresh-token rotation and row ownership (each user sees only their own records).
import { createHash, randomUUID } from 'node:crypto'
export const MOCK_URL = 'https://mockproj.supabase.co'
export function mockSupabase(page, { confirmEmail = true, accessTtl = 3600, state } = {}) {
  const st = state ?? { users: new Map(), access: new Map(), refresh: new Map(), records: [], mail: [], log: [], clock: { t: Date.parse('2026-12-16T00:00:00Z') } }
  const { users, access, refresh, records, mail, log } = st
  const clock = st.clock
  const hash = p => createHash('sha256').update('salt:' + p).digest('hex')
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
  const issue = u => {
    const exp = Math.floor(Date.now() / 1000) + accessTtl
    const at = `${b64({ alg: 'none' })}.${b64({ sub: u.id, email: u.email, exp, role: 'authenticated' })}.sig${randomUUID()}`
    const rt = 'rt-' + randomUUID()
    access.set(at, { userId: u.id, exp: exp * 1000 }); refresh.set(rt, u.id)
    return { access_token: at, refresh_token: rt, expires_in: accessTtl, expires_at: exp, token_type: 'bearer', user: pub(u) }
  }
  const pub = u => ({ id: u.id, email: u.email, email_confirmed_at: u.confirmed ? '2026-12-16T00:00:00Z' : null, created_at: '2026-12-16T00:00:00Z' })
  const who = req => { const t = (req.headers()['authorization'] ?? '').replace('Bearer ', ''); const a = access.get(t); return a && a.exp > Date.now() ? [...users.values()].find(u => u.id === a.userId) : null }
  const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', body: body == null ? '' : JSON.stringify(body) })
  page.route(MOCK_URL + '/**', async route => {
    const req = route.request()
    const u = new URL(req.url())
    const path = u.pathname
    const body = req.postData() ? JSON.parse(req.postData()) : {}
    log.push(`${req.method()} ${path}${u.search}`)
    if (!req.headers()['apikey']) return json(route, 401, { message: 'No API key found in request' })
    if (path === '/auth/v1/signup') {
      if (users.has(body.email)) return json(route, 422, { code: 422, error_code: 'user_already_exists', msg: 'User already registered' })
      const user = { id: randomUUID(), email: body.email, hash: hash(body.password), confirmed: !confirmEmail }
      users.set(body.email, user)
      if (confirmEmail) { const s = issue({ ...user, confirmed: true }); mail.push({ to: body.email, type: 'signup', link: `${u.searchParams.get('redirect_to')}#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=3600&token_type=bearer&type=signup`, confirm: () => { user.confirmed = true } }); return json(route, 200, pub(user)) }
      return json(route, 200, issue(user))
    }
    if (path === '/auth/v1/token' && u.searchParams.get('grant_type') === 'password') {
      const user = users.get(body.email)
      if (!user || user.hash !== hash(body.password)) return json(route, 400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
      if (!user.confirmed) return json(route, 400, { code: 400, error_code: 'email_not_confirmed', msg: 'Email not confirmed' })
      return json(route, 200, issue(user))
    }
    if (path === '/auth/v1/token' && u.searchParams.get('grant_type') === 'refresh_token') {
      const id = refresh.get(body.refresh_token)
      if (!id) return json(route, 400, { error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' })
      refresh.delete(body.refresh_token) // rotation
      return json(route, 200, issue([...users.values()].find(x => x.id === id)))
    }
    if (path === '/auth/v1/recover') { const user = users.get(body.email); if (user) { const s = issue(user); mail.push({ to: body.email, type: 'recovery', link: `${u.searchParams.get('redirect_to')}#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=3600&type=recovery` }) } return json(route, 200, {}) }
    if (path === '/auth/v1/resend') return json(route, 200, {})
    if (path === '/auth/v1/logout') { for (const [k, v] of refresh) if (v === who(req)?.id) refresh.delete(k); return json(route, 204, null) }
    const me = who(req)
    if (path === '/auth/v1/user') {
      if (!me) return json(route, 401, { msg: 'invalid JWT' })
      if (req.method() === 'PUT' && body.password) me.hash = hash(body.password)
      return json(route, 200, pub(me))
    }
    if (path === '/rest/v1/records') {
      if (!me) return json(route, 401, { message: 'JWT expired' })
      if (req.method() === 'POST') {
        // like the records_touch trigger: an upload based on an older version than the stored one is refused
        // and kept in record_conflicts; base_at '-infinity' means "never seen it", null means an old client
        const saved = []
        if (st.legacy && body.some(r => 'base_at' in r)) return json(route, 400, { code: 'PGRST204', message: "Could not find the 'base_at' column of 'records' in the schema cache" })
        for (const r of body) {
          if (r.user_id !== me.id) return json(route, 403, { message: 'new row violates row-level security policy' })
          const i = records.findIndex(x => x.user_id === me.id && x.tbl === r.tbl && x.id === r.id)
          if (i >= 0 && r.base_at != null && (r.base_at === '-infinity' || records[i].updated_at > r.base_at)) {
            st.conflicts ??= []
            st.conflicts.push({ user_id: me.id, tbl: r.tbl, id: r.id, data: r.data, deleted: r.deleted, base_at: r.base_at, server_at: records[i].updated_at, created_at: new Date(clock.t += 1).toISOString() })
            continue
          }
          const row = { ...r, base_at: null, updated_at: new Date(clock.t += 1).toISOString() }
          if (i >= 0) records[i] = row; else records.push(row)
          saved.push(row)
        }
        const rep = (req.headers()['prefer'] ?? '').includes('return=representation')
        return json(route, 201, rep ? saved.map(({ tbl, id, updated_at }) => ({ tbl, id, updated_at })) : null)
      }
      const gt = (u.searchParams.get('updated_at') ?? 'gt.1970').slice(3)
      const tbl = u.searchParams.get('tbl')?.slice(3), id = u.searchParams.get('id')?.slice(3)
      const limit = Number(u.searchParams.get('limit') ?? 1000)
      const rows = records.filter(r => r.user_id === me.id && r.updated_at > gt && (!tbl || r.tbl === tbl) && (!id || r.id === id)).sort((a, b) => a.updated_at.localeCompare(b.updated_at)).slice(0, limit)
      return json(route, 200, rows.map(({ tbl, id, data, deleted, updated_at }) => ({ tbl, id, data, deleted, updated_at })))
    }
    if (path === '/rest/v1/record_conflicts') {
      if (st.legacy) return json(route, 404, { code: 'PGRST205', message: 'not found' })
      if (!me) return json(route, 401, { message: 'JWT expired' })
      st.conflicts ??= []
      const mine = st.conflicts.filter(c => c.user_id === me.id)
      if (req.method() === 'DELETE') {
        const f = k => u.searchParams.get(k)?.slice(3)
        st.conflicts = st.conflicts.filter(c => !(c.user_id === me.id && c.tbl === f('tbl') && c.id === f('id') && c.created_at === f('created_at')))
        return json(route, 204, null)
      }
      return json(route, 200, mine.sort((a, b) => b.created_at.localeCompare(a.created_at)).map(({ user_id: _u, ...c }) => c))
    }
    if (path === '/rest/v1/rpc/delete_account') {
      if (!me) return json(route, 401, {})
      for (let i = records.length - 1; i >= 0; i--) if (records[i].user_id === me.id) records.splice(i, 1)
      users.delete(me.email)
      return json(route, 204, null)
    }
    return json(route, 404, { message: 'not mocked: ' + path })
  })
  return { ...st, state: st, expireAll: () => { for (const a of access.values()) a.exp = 0 } }
}
