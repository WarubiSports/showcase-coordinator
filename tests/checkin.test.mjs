import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import * as checkin from '../src/lib/checkin.ts'
import { isOrganizerPage, withoutLinkKey } from '../src/lib/private-link.ts'

const require = createRequire(import.meta.url)
const nextServer = require('next/server')

// Check-in on the organizer's private list (808 showcase, 29 and 30.12.2026): the rules, who is on an event's list,
// and the actual route handlers against an in-memory database and photo folder. Nothing here can reach a database.

const loadSource = (path, imports) => {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const exports = {}
  vm.runInNewContext(code, {
    exports, module: { exports }, URL, Uint8Array, console: { error() {} },
    process: { env: { ORGANIZER_LINK_SECRET: 'fixture-secret' } }, Buffer,
    require(name) {
      if (!Object.hasOwn(imports, name)) throw new Error(`Unexpected dependency of ${path}: ${name}`)
      return imports[name]
    },
  }, { filename: path })
  return exports
}
const plain = (v) => JSON.parse(JSON.stringify(v))

const BOYS = 'aaaaaaaa-1111-4111-8111-111111111111'
const GIRLS = 'aaaaaaaa-2222-4222-8222-222222222222'
const OTHER = 'aaaaaaaa-3333-4333-8333-333333333333'
const id = (n) => `bbbbbbbb-0000-4000-8000-00000000000${n}`
// The parts of a JPEG as a browser writes them: marker, length, content. EXIF stands for what a phone camera adds.
const part = (marker, ...content) => [0xff, marker, 0, content.length + 2, ...content]
const [APP0, FRAME, SCAN] = [part(0xe0, 1, 2, 3), part(0xc0, 8, 0, 1, 0, 1), [...part(0xda, 1, 1), 0x11, 0x22, 0xff, 0xd9]]
// Real ones, 24 by 16 pixels, written by cjpeg: plain, progressive (many scans) and with restart marks
const REAL = {
  plain: '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABQODxIPDRQSEBIXFRQYHjIhHhwcHj0sLiQySUBMS0dARkVQWnNiUFVtVkVGZIhlbXd7gYKBTmCNl4x9lnN+gXz/2wBDARUXFx4aHjshITt8U0ZTfHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHz/wAARCAAQABgDASIAAhEBAxEB/8QAFwAAAwEAAAAAAAAAAAAAAAAAAAQFBv/EABwQAAICAgMAAAAAAAAAAAAAAAAEA2EBAhESIf/EABcBAAMBAAAAAAAAAAAAAAAAAAEDBAX/xAAbEQACAgMBAAAAAAAAAAAAAAAAAgEDBBESIf/aAAwDAQACEQMRAD8Az0adDcaVFSFOh6FKiZG7EUZmiPGjQGi1Vxr515yAWelZ00+mzXmTyf/Z',
  progressive: '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABQODxIPDRQSEBIXFRQYHjIhHhwcHj0sLiQySUBMS0dARkVQWnNiUFVtVkVGZIhlbXd7gYKBTmCNl4x9lnN+gXz/2wBDARUXFx4aHjshITt8U0ZTfHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHz/wgARCAAQABgDASIAAhEBAxEB/8QAFwAAAwEAAAAAAAAAAAAAAAAAAAMEBf/EABYBAQEBAAAAAAAAAAAAAAAAAAMBBP/aAAwDAQACEAMQAAABznVPI4zRLt//xAAXEAADAQAAAAAAAAAAAAAAAAAAAQIS/9oACAEBAAEFAlAoFAoFBk//xAAXEQADAQAAAAAAAAAAAAAAAAAAAgMh/9oACAEDAQE/AUsLbD//xAAYEQEBAAMAAAAAAAAAAAAAAAABAAIRMf/aAAgBAgEBPwEdy4Hb/8QAFBABAAAAAAAAAAAAAAAAAAAAIP/aAAgBAQAGPwJf/8QAGBAAAgMAAAAAAAAAAAAAAAAAAAERIEH/2gAIAQEAAT8hqDSjh//aAAwDAQACAAMAAAAQjA//xAAWEQEBAQAAAAAAAAAAAAAAAAAAARH/2gAIAQMBAT8QyUP/xAAXEQADAQAAAAAAAAAAAAAAAAAAAREh/9oACAECAQE/ECtI2n//xAAXEAEBAQEAAAAAAAAAAAAAAAAAYQEh/9oACAEBAAE/EIIoIIsOOtf/2Q==',
  restarts: '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABQODxIPDRQSEBIXFRQYHjIhHhwcHj0sLiQySUBMS0dARkVQWnNiUFVtVkVGZIhlbXd7gYKBTmCNl4x9lnN+gXz/2wBDARUXFx4aHjshITt8U0ZTfHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHx8fHz/wAARCAAQABgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/90ABAAB/9oADAMBAAIRAxEAPwDno7P2q3HZe1akNn7VehsvauaEucwoYyx//9CnHY+1FdEtqF425NFc8p0Yu0nqelTxj5T/2Q==',
}
const EXIF = part(0xe1, ...Buffer.from('Exif GPS here'))
const JPEG = new Uint8Array([0xff, 0xd8, ...APP0, ...FRAME, ...SCAN])
const PHONE_JPEG = new Uint8Array([0xff, 0xd8, ...EXIF, ...APP0, ...part(0xed, 9), ...FRAME, ...part(0xfe, 7), ...SCAN])

const world = ({ storageDown = false } = {}) => {
  const tables = {
    showcase_events: [
      { id: BOYS, slug: 'camp-boys', start_date: '2026-12-29' }, { id: GIRLS, slug: 'camp-girls', start_date: '2026-12-30' }, { id: OTHER, slug: 'other', start_date: '2026-12-31' },
    ],
    showcase_players: [
      { id: id(1), event_id: BOYS, name: 'Test One', created_by: 'registration', jersey_number: 7, payment_status: 'pending', parent_email: 'p1@example.test', parent_name: 'Parent One' },
      { id: id(2), event_id: BOYS, name: 'Test Two', created_by: 'registration', jersey_number: null, payment_status: 'pending', parent_email: null, parent_name: null },
      { id: id(3), event_id: GIRLS, name: 'Test Three', created_by: null, jersey_number: null, payment_status: 'paid', parent_email: null, parent_name: null },
      { id: id(4), event_id: OTHER, name: 'Test Four', created_by: 'invite', jersey_number: 7, payment_status: 'pending' },
      { id: id(5), event_id: OTHER, name: 'Test Five', created_by: 'invite', jersey_number: 8, payment_status: 'pending' },
    ],
    showcase_invites: [
      { id: 'i4', event_id: OTHER, player_id: id(4), status: 'accepted' }, { id: 'i5', event_id: OTHER, player_id: id(5), status: 'declined' },
    ],
  }
  const files = new Map()
  const storageCalls = []
  const hooks = {}
  const query = (table) => {
    const filters = []
    let update = null
    let remove = false
    let columns = '*'
    let single = false
    const run = () => {
      let rows = tables[table].filter((r) => filters.every((f) => f(r)))
      if (update) rows.forEach((r) => Object.assign(r, update))
      if (remove) {
        tables[table] = tables[table].filter((r) => !rows.includes(r))
        hooks.onDelete?.()
      }
      if (columns.includes('player:showcase_players(')) rows = rows.map((r) => ({ player_id: r.player_id, player: tables.showcase_players.find((p) => p.id === r.player_id) ?? null }))
      const data = rows.map((r) => ({ ...r }))
      return { data: single ? data[0] ?? null : data, error: null }
    }
    const chain = {
      select: (c) => { columns = c; return chain },
      update: (v) => { update = v; return chain },
      delete: () => { remove = true; return chain },
      eq: (c, v) => { filters.push((r) => r[c] === v); return chain },
      neq: (c, v) => { filters.push((r) => r[c] !== v); return chain },
      is: (c, v) => { filters.push((r) => (r[c] ?? null) === v); return chain },
      in: (c, list) => { filters.push((r) => list.includes(r[c])); return chain },
      not: (c) => { filters.push((r) => r[c] !== null); return chain },
      or: (expr) => { assert.equal(expr, 'created_by.is.null,created_by.neq.invite'); filters.push((r) => r.created_by !== 'invite'); return chain },
      order: () => chain,
      limit: () => chain,
      maybeSingle: () => { single = true; return chain },
      then: (resolve, reject) => Promise.resolve().then(run).then(resolve, reject),
    }
    return chain
  }
  const client = {
    from: query,
    storage: {
      from(bucket) {
        assert.equal(bucket, 'showcase-checkin')
        const down = async () => ({ data: null, error: { message: 'storage down' } })
        if (storageDown) return { list: down, upload: down, download: down, remove: down }
        return {
          // As Supabase answers: names that begin with the search, a new id per stored file, a taken name is refused
          list: async (folder, { search = '' } = {}) => (hooks.listFails?.() ? down() : { data: [...files].filter(([p]) => p.startsWith(`${folder}/${search}`)).map(([p, f]) => ({ name: p.split('/')[1], id: f.id, created_at: f.id })), error: null }),
          upload: async (path, bytes, options) => {
            await hooks.onUpload?.(path)
            storageCalls.push({ path, options })
            if (files.has(path) && !options.upsert) return { data: null, error: { message: 'The resource already exists' } }
            files.set(path, { bytes, id: `v${storageCalls.length}` })
            return { data: {}, error: null }
          },
          download: async (path) => (files.has(path) ? { data: new Blob([files.get(path).bytes]), error: null } : { data: null, error: { message: 'not found' } }),
          remove: async (paths) => { await hooks.beforeRemove?.(); if (hooks.removeFails?.()) return down(); paths.forEach((p) => files.delete(p)); return { data: [], error: null } },
        }
      },
    },
  }
  const admin = { createAdminClient: () => client }
  const link = loadSource('../src/lib/organizer-link.ts', {
    crypto: require('node:crypto'),
    '@/lib/event-overrides': { getEventOverride: (slug) => (slug.startsWith('camp-') ? { days: [{ slug: 'camp-boys' }, { slug: 'camp-girls' }] } : {}) },
  })
  const photo = loadSource('../src/lib/checkin-photo.ts', { 'next/server': nextServer })
  const roster = loadSource('../src/lib/event-roster.ts', {})
  const access = loadSource('../src/lib/organizer-player.ts', { 'next/server': nextServer, '@/lib/supabase-admin': admin, '@/lib/organizer-link': link, '@/lib/event-roster': roster, '@/lib/checkin': checkin })
  const shared = { 'next/server': nextServer, '@/lib/organizer-player': access, '@/lib/checkin': checkin, '@/lib/checkin-photo': photo, '@/lib/event-roster': roster }
  return Object.assign(hooks, {
    files, storageCalls, tables, client, roster, link, photo, key: link.organizerKey('camp-boys'),
    player: loadSource('../src/app/api/organizer/[slug]/players/[id]/route.ts', shared),
    photoRoute: loadSource('../src/app/api/organizer/[slug]/players/[id]/photo/route.ts', shared),
    list: loadSource('../src/app/api/organizer/[slug]/route.ts', {
      'next/server': nextServer, '@/lib/supabase-admin': admin, '@/lib/organizer-link': link, '@/lib/checkin-photo': photo, '@/lib/event-roster': roster,
      '@/lib/event-overrides': { getEventOverride: () => ({}) },
    }),
    adminPlayer: loadSource('../src/app/api/admin/players/[id]/route.ts', {
      'next/server': nextServer, '@/lib/supabase-admin': admin, '@/lib/admin-auth': { adminAuthError: () => null }, '@/lib/checkin-photo': photo, '@/lib/checkin': checkin,
    }),
    staffPhoto: loadSource('../src/app/api/admin/invites/photo/route.ts', {
      'next/server': nextServer, '@/lib/supabase-admin': admin, '@/lib/event-roster': roster, '@/lib/checkin-photo': photo, '@/lib/checkin': checkin,
      '@/lib/staff-auth': {
        adminOrStaffAuth: async (req) => ({ denied: req.headers.get('authorization') === 'ok' ? null : nextServer.NextResponse.json({}, { status: 401 }), staff: null }),
      },
    }),
  })
}

const ORIGIN = 'https://coordinator.example'
const call = (handler, playerId, key, init = {}, slug = 'camp-boys') =>
  handler(new nextServer.NextRequest(`${ORIGIN}/api/organizer/${slug}/players/${playerId}?key=${key}`, init), { params: Promise.resolve({ slug, id: playerId }) })
// Sends a change as the page does, with what the list shows now, unless the test says what was seen
const patch = (w, playerId, body, key = w.key, seen = undefined) => {
  const row = w.tables.showcase_players.find((p) => p.id === playerId) ?? {}
  const shown = Object.fromEntries(Object.keys(body).map((k) => [k, row[k] ?? null]))
  return call(w.player.PATCH, playerId, key, { method: 'PATCH', body: JSON.stringify({ ...body, seen: seen ?? shown }) })
}
const versionOf = (w, playerId) => [...w.files].find(([p]) => p.includes(`/${playerId}.`))?.[1].id ?? ''
const post = (w, playerId, bytes, key = w.key, seen = versionOf(w, playerId)) => call(w.photoRoute.POST, playerId, `${key}&seen=${seen}`, { method: 'POST', body: bytes })
const remove = (w, playerId, seen = versionOf(w, playerId)) => call(w.photoRoute.DELETE, playerId, `${w.key}&seen=${seen}`, { method: 'DELETE' })
const list = async (w, slug = 'camp-boys') =>
  (await w.list.GET(new nextServer.NextRequest(`${ORIGIN}/api/organizer/${slug}?key=${w.link.organizerKey(slug)}`), { params: Promise.resolve({ slug }) })).json()
const del = (w, playerId) =>
  w.adminPlayer.DELETE(new nextServer.NextRequest(`${ORIGIN}/api/admin/players/${playerId}?event_id=${BOYS}`, { method: 'DELETE' }), { params: Promise.resolve({ id: playerId }) })

test('what the private link may change: paid, shirt number and a complete parent contact, nothing else', () => {
  const seen = { payment_status: 'pending', jersey_number: null, parent_name: null, parent_email: null, parent_phone: null }
  const ok = (body, values) => {
    const parsed = checkin.parseCheckinUpdate({ ...body, seen })
    assert.deepEqual(parsed.values, values)
    assert.deepEqual(Object.keys(parsed.seen).sort(), Object.keys(values).sort())
  }
  const no = (body) => assert.ok('error' in checkin.parseCheckinUpdate(body && !Array.isArray(body) && typeof body === 'object' ? { ...body, seen } : body), JSON.stringify(body))
  ok({ payment_status: 'paid' }, { payment_status: 'paid' })
  ok({ jersey_number: 0 }, { jersey_number: 0 })
  ok({ jersey_number: null }, { jersey_number: null })
  ok({ parent_name: ' A Parent ', parent_email: ' a@example.test ', parent_phone: ' ' }, { parent_name: 'A Parent', parent_email: 'a@example.test', parent_phone: null })
  ok({ parent_name: 'A', parent_email: 'a@example.test' }, { parent_name: 'A', parent_email: 'a@example.test' })
  for (const body of [null, [], {}, 'x', { name: 'New name' }, { payment_status: 'paid', email: 'x@example.test' }, { event_id: OTHER }, { payment_status: 'free' },
    { jersey_number: 100 }, { jersey_number: -1 }, { jersey_number: 1.5 }, { jersey_number: '7' },
    { parent_email: 'a@example.test' }, { parent_name: 'A' }, { parent_name: 'A', parent_email: 'nope' }, { parent_name: ' ', parent_email: 'a@example.test' },
    { parent_phone: '1' }, { parent_name: 'A', parent_email: 'a@example.test', parent_phone: '1'.repeat(41) }, { parent_name: 'A'.repeat(121), parent_email: 'a@example.test' }]) no(body)
  // Without what the phone showed only the paid toggle works (a page opened before the release sends it that way)
  assert.deepEqual(checkin.parseCheckinUpdate({ payment_status: 'paid' }), { values: { payment_status: 'paid' }, seen: {} })
  assert.ok('error' in checkin.parseCheckinUpdate({ jersey_number: 7 }))
  assert.ok('error' in checkin.parseCheckinUpdate({ parent_name: 'A', parent_email: 'a@example.test', seen: { parent_name: null } }))
})

test('typed shirt numbers, the counts above the list and numbers given out twice', () => {
  assert.deepEqual(checkin.parseShirtNumber(' #7 '), { value: 7 })
  assert.deepEqual(checkin.parseShirtNumber(''), { value: null })
  for (const bad of ['100', '7a', '-1', '1.5']) assert.ok('error' in checkin.parseShirtNumber(bad), bad)
  const p = (jersey_number, parent_email, photo) => ({ id: 'x', name: 'x', jersey_number, parent_email, photo })
  const players = [p(7, 'a', 'v1'), p(7, null, null), p(0, null, null), p(null, 'b', null), p(null, null, null)]
  assert.deepEqual(checkin.checkinSummary(players), { photos: 1, numbers: 3, parentsMissing: 3 })
  assert.deepEqual(checkin.doubleNumbers(players), [7])
})

test('who is on an event list: accepted invites and direct sign-ups, not a declined invite, not another event', async () => {
  const w = world()
  const names = async (event) => plain((await w.roster.loadRoster(w.client, event, 'id, name')).players).map((p) => p.name).sort()
  assert.deepEqual(await names(BOYS), ['Test One', 'Test Two'])
  assert.deepEqual(await names(GIRLS), ['Test Three'])
  assert.deepEqual(await names(OTHER), ['Test Four'])
  const on = async (event, player) => (await w.roster.isOnRoster(w.client, event, player)).onRoster
  assert.deepEqual([await on(BOYS, id(1)), await on(GIRLS, id(1)), await on(OTHER, id(4)), await on(OTHER, id(5))], [true, false, true, false])
})

test('the private link reaches only its own events: wrong key, foreign player and bad id are refused, nothing changes', async () => {
  const w = world()
  const before = plain(w.tables)
  for (const key of ['', 'wrong', `${w.key}x`]) {
    assert.equal((await patch(w, id(1), { payment_status: 'paid' }, key)).status, 403)
    assert.equal((await post(w, id(1), JPEG, key)).status, 403)
    assert.equal((await call(w.photoRoute.GET, id(1), key)).status, 403)
    assert.equal((await call(w.photoRoute.DELETE, id(1), key, { method: 'DELETE' })).status, 403)
  }
  assert.equal((await list(w, 'other')).events[0].players.map((p) => p.name).join(), 'Test Four', 'a declined invite is not on the list')
  for (const foreign of [id(4), id(9), 'x', '../secret']) {
    assert.equal((await patch(w, foreign, { payment_status: 'paid' })).status, 404)
    assert.equal((await post(w, foreign, JPEG)).status, 404)
  }
  assert.deepEqual(plain(w.tables), before)
  assert.equal(w.files.size, 0)
})

test('check-in: shirt number once per day, parent contact and paid are saved; other fields are refused', async () => {
  const w = world()
  const row = (n) => w.tables.showcase_players.find((p) => p.id === id(n))
  let res = await patch(w, id(2), { jersey_number: 7 })
  assert.equal(res.status, 409)
  assert.equal((await res.json()).error, 'Number 7 is already taken by Test One')
  assert.equal(row(2).jersey_number, null)
  assert.equal((await patch(w, id(1), { jersey_number: 7 })).status, 200, 'the own number again is fine')
  assert.equal((await patch(w, id(3), { jersey_number: 7 })).status, 200, 'the other day may use 7 as well')
  assert.equal((await patch(w, id(2), { jersey_number: 8 })).status, 200)
  assert.equal(row(2).jersey_number, 8)
  res = await patch(w, id(2), { parent_name: 'Parent Two', parent_email: 'p2@example.test', parent_phone: '' })
  assert.equal((await res.json()).parent_email, 'p2@example.test')
  assert.equal(row(2).parent_name, 'Parent Two')
  assert.equal((await patch(w, id(2), { payment_status: 'paid' })).status, 200)
  assert.equal(row(2).payment_status, 'paid')
  assert.equal((await patch(w, id(2), { name: 'Someone Else' })).status, 400)
  assert.equal(row(2).name, 'Test Two')
})

test('two phones: a change made on an old screen is refused with the stored value; the same change twice is fine', async () => {
  const w = world()
  const row = (n) => w.tables.showcase_players.find((p) => p.id === id(n))
  const empty = { parent_name: null, parent_email: null, parent_phone: null }
  const first = { parent_name: 'Parent Two', parent_email: 'p2@example.test', parent_phone: '555 1' }
  assert.equal((await patch(w, id(2), first, w.key, empty)).status, 200)
  assert.equal((await patch(w, id(2), first, w.key, empty)).status, 200, 'sent again because the answer got lost')
  let res = await patch(w, id(2), { ...first, parent_phone: '' }, w.key, empty)
  assert.equal(res.status, 409)
  assert.equal((await res.json()).current.parent_phone, '555 1')
  assert.equal(row(2).parent_phone, '555 1')
  res = await patch(w, id(1), { jersey_number: 9 }, w.key, { jersey_number: null })
  assert.deepEqual([res.status, (await res.json()).current.jersey_number, row(1).jersey_number], [409, 7, 7])
  assert.equal((await patch(w, id(1), { jersey_number: null }, w.key, { jersey_number: 7 })).status, 200)
  assert.equal(row(1).jersey_number, null)
})

test('two phones: a newer photo is neither replaced nor removed by an old screen', async () => {
  const w = world()
  await post(w, id(1), JPEG)
  let res = await post(w, id(1), JPEG, w.key, '')
  assert.deepEqual([res.status, (await res.json()).current], [409, { photo: 'v1' }])
  assert.equal((await post(w, id(1), JPEG, w.key, 'v1')).status, 200)
  res = await remove(w, id(1), 'v1')
  assert.deepEqual([res.status, (await res.json()).current], [409, { photo: 'v2' }])
  assert.equal(w.files.size, 1)
  assert.equal((await remove(w, id(1), 'v2')).status, 200)
  assert.equal((await remove(w, id(1), 'v2')).status, 200, 'removing twice is fine')
  res = await post(w, id(1), JPEG, w.key, 'v2')
  assert.deepEqual([res.status, await res.json()], [409, { error: 'The photo was removed in the meantime.', current: { photo: null } }])
  assert.equal(w.files.size, 0)
})

test('two phones in the same moment: exactly one photo gets through, the other phone is shown it', async () => {
  for (const start of ['', 'v1']) {
    const w = world()
    if (start) await post(w, id(1), JPEG)
    // both have looked before either stores
    let waiting = 0
    let go
    const both = new Promise((resolve) => { go = resolve })
    w.onUpload = () => { if (++waiting === 2) go(); return both }
    const answers = await Promise.all([post(w, id(1), JPEG, w.key, start), post(w, id(1), JPEG, w.key, start)])
    assert.deepEqual(answers.map((r) => r.status).sort(), [200, 409])
    const [won, lost] = [await answers.find((r) => r.status === 200).json(), await answers.find((r) => r.status === 409).json()]
    assert.equal(lost.current.photo, won.photo)
    assert.deepEqual([w.files.size, versionOf(w, id(1))], [1, won.photo])
    assert.equal((await list(w)).events[0].players[0].photo, won.photo)
  }
})

// Lets one request wait at the upload until the others are through
const slowUpload = (w, meanwhile) => { w.onUpload = async () => { w.onUpload = undefined; await meanwhile() } }

test('a slow phone does not replace a photo taken and retaken meanwhile, and a leftover file does not come back', async () => {
  const w = world()
  slowUpload(w, async () => {
    await post(w, id(1), JPEG, w.key, '')
    await post(w, id(1), JPEG, w.key, versionOf(w, id(1)))
  })
  const res = await post(w, id(1), JPEG, w.key, '')
  assert.equal(res.status, 409)
  assert.deepEqual([w.files.size, versionOf(w, id(1))], [1, (await res.json()).current.photo])
  // the replaced file could not be removed: the new photo counts, and the next change clears both
  let failing = true
  w.removeFails = () => failing
  const { photo } = await (await post(w, id(1), JPEG)).json()
  assert.equal(w.files.size, 2)
  assert.equal((await list(w)).events[0].players[0].photo, photo)
  failing = false
  assert.equal((await remove(w, id(1), photo)).status, 200)
  assert.equal(w.files.size, 0)
})

test('a photo removed on one phone while the other retakes it: never both successful with a photo left', async () => {
  // removed while the retake is on its way: the retake is withdrawn
  const first = world()
  const { photo } = await (await post(first, id(1), JPEG)).json()
  let removed
  slowUpload(first, async () => { removed = await remove(first, id(1), photo) })
  let res = await post(first, id(1), JPEG, first.key, photo)
  assert.deepEqual([removed.status, res.status, (await res.json()).current.photo, first.files.size], [200, 409, null, 0])
  // retaken while the removal is on its way: the photo stays, and the removing phone is shown it
  const second = world()
  const old = (await (await post(second, id(1), JPEG)).json()).photo
  let retaken
  second.beforeRemove = async () => { second.beforeRemove = undefined; retaken = await post(second, id(1), JPEG, second.key, old) }
  res = await remove(second, id(1), old)
  const now = (await retaken.json()).photo
  assert.deepEqual([retaken.status, res.status, (await res.json()).current.photo, versionOf(second, id(1))], [200, 409, now, now])
})

test('when the folder goes silent right after an upload, nothing is lost and the organizer is not told it worked', async () => {
  const w = world()
  await post(w, id(1), JPEG)
  let quiet = false
  w.onUpload = () => { quiet = true }
  w.listFails = () => quiet
  const res = await post(w, id(1), JPEG, w.key, 'v1')
  assert.deepEqual([res.status, (await res.json()).error], [500, 'That was not confirmed. Please try again.'])
  quiet = false
  assert.equal(w.files.size, 2, 'the photo before is still there too')
  assert.equal((await post(w, id(1), JPEG, w.key, 'v1')).status, 409, 'the second try shows the photo that did arrive')
})

test('a photo keeps the picture and loses what the phone wrote into it', async () => {
  const w = world()
  assert.deepEqual([...w.photo.plainJpeg(JPEG)], [...JPEG], 'a browser photo stays as it is')
  assert.deepEqual([...w.photo.plainJpeg(PHONE_JPEG)], [...JPEG])
  for (const cut of [0, 1, 3, 8, JPEG.length - SCAN.length]) assert.equal(w.photo.plainJpeg(JPEG.slice(0, cut)), null, `cut after ${cut}`)
  assert.equal(w.photo.plainJpeg(new Uint8Array([0xff, 0xd8, ...APP0, ...SCAN])), null, 'no picture in it')
  assert.deepEqual([...w.photo.plainJpeg(new Uint8Array([...JPEG, ...Buffer.from('hidden after the end')]))], [...JPEG])
  assert.deepEqual([...w.photo.plainJpeg(new Uint8Array([0xff, 0xd8, 0xff, ...APP0, ...FRAME, ...SCAN]))], [...JPEG], 'a filler before a marker')
  for (const [name, base64] of Object.entries(REAL)) {
    const real = new Uint8Array(Buffer.from(base64, 'base64'))
    assert.deepEqual([...w.photo.plainJpeg(real)], [...real], name)
    assert.deepEqual([...w.photo.plainJpeg(new Uint8Array([...real.slice(0, 2), ...EXIF, ...real.slice(2), ...EXIF]))], [...real], `${name} with extras`)
    for (let cut = 0; cut < real.length; cut++) assert.equal(w.photo.plainJpeg(real.slice(0, cut)), null, `${name} cut after ${cut}`)
  }
  assert.equal((await post(w, id(1), PHONE_JPEG)).status, 200)
  assert.ok(!Buffer.from([...w.files.values()][0].bytes).includes('Exif'))
})

test('the key of the private link stays out of error reports and page statistics', () => {
  assert.ok(isOrganizerPage('/event/camp-boys/organizer') && isOrganizerPage('/event/camp-boys/organizer/'))
  for (const p of ['/', '/event/camp-boys', '/event/camp-boys/organizer/x', '/invites/tests']) assert.ok(!isOrganizerPage(p), p)
  const loop = {}
  loop.self = loop
  const event = {
    request: { url: 'https://c.example/api/organizer/x?key=SECRET-1_a&v=2', query_string: 'v=2&key=SECRET-1_a' },
    spans: [{ data: { 'http.query': '?key=SECRET-1_a', url: 'https://c.example/?next=%3Fkey%3DSECRET-1_a' } }], monkey: 'key', sdkProcessingMetadata: loop,
  }
  const clean = withoutLinkKey(event)
  assert.equal(clean.sdkProcessingMetadata, loop)
  assert.ok(!JSON.stringify({ ...clean, sdkProcessingMetadata: null }).includes('SECRET'))
  assert.equal(clean.request.url, 'https://c.example/api/organizer/x?key=removed&v=2')
  for (const file of ['sentry.server.config.ts', 'sentry.edge.config.ts']) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
    assert.match(source, /beforeSend: withoutLinkKey,\s+beforeSendTransaction: withoutLinkKey/)
  }
  assert.match(readFileSync(new URL('../instrumentation-client.ts', import.meta.url), 'utf8'), /enabled: isMeasured &&[\s\S]+if \(isMeasured && posthogKey\)/)
})

test('photo: saved in the private folder, served only with the key or a staff login, replaced and removed', async () => {
  const w = world()
  const staff = (event, player, headers = { authorization: 'ok' }) =>
    w.staffPhoto.GET(new nextServer.NextRequest(`${ORIGIN}/api/admin/invites/photo?event_id=${event}&player_id=${player}`, { headers }))
  assert.equal((await post(w, id(1), new Uint8Array([1, 2, 3, 4]))).status, 400, 'not a photo')
  assert.equal((await post(w, id(1), new Uint8Array(2 * 1024 * 1024 + 1).fill(0xff))).status, 413)
  assert.equal(w.files.size, 0)

  let res = await post(w, id(1), JPEG)
  assert.deepEqual([res.status, await res.json()], [200, { photo: 'v1' }])
  assert.deepEqual([w.storageCalls[0].path, w.storageCalls[0].options.contentType, w.storageCalls[0].options.upsert], [`${BOYS}/${id(1)}.first.jpg`, 'image/jpeg', false])
  res = await call(w.photoRoute.GET, id(1), w.key)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type'), 'image/jpeg')
  assert.equal(res.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual([...new Uint8Array(await res.arrayBuffer())], [...JPEG])

  assert.equal((await staff(BOYS, id(1), {})).status, 401)
  assert.equal((await staff(BOYS, id(1))).status, 200)
  assert.equal((await staff(OTHER, id(1))).status, 404, 'not on that event')
  assert.equal((await staff(BOYS, id(2))).status, 404, 'no photo yet')
  assert.equal((await staff(BOYS, 'x')).status, 400)

  const shown = await list(w)
  assert.deepEqual(shown.events.map((e) => e.players.map((p) => [p.name, p.photo])), [[['Test One', 'v1'], ['Test Two', null]], [['Test Three', null]]])

  assert.equal(shown.photosFailed, false)

  assert.deepEqual(await (await post(w, id(1), JPEG)).json(), { photo: 'v2' })
  assert.equal(w.files.size, 1, 'a retake replaces the photo')
  assert.equal((await remove(w, id(1))).status, 200)
  assert.equal(w.files.size, 0)
  assert.equal((await call(w.photoRoute.GET, id(1), w.key)).status, 404)
})

test('when the photo folder does not answer, the list still loads and says so', async () => {
  const w = world({ storageDown: true })
  const shown = await list(w)
  assert.equal(shown.photosFailed, true)
  assert.equal(shown.events[0].players.length, 2)
  assert.equal((await post(w, id(1), JPEG)).status, 500)
})

test('deleting a player: the photo goes first, and if it cannot be removed nothing is deleted', async () => {
  const w = world()
  await post(w, id(1), JPEG)
  assert.equal((await del(w, id(1))).status, 200)
  assert.equal(w.files.size, 0)
  assert.ok(!w.tables.showcase_players.some((p) => p.id === id(1)))
  const down = world({ storageDown: true })
  assert.equal((await del(down, id(1))).status, 500)
  assert.ok(down.tables.showcase_players.some((p) => p.id === id(1)))
})

test('a player deleted while a photo is on its way leaves no photo behind, whichever ends first', async () => {
  // the upload is stored after the player is gone
  const late = world()
  late.onUpload = () => del(late, id(1))
  assert.equal((await post(late, id(1), JPEG)).status, 404)
  assert.equal(late.files.size, 0)
  // the photo is stored between the two steps of the delete
  const between = world()
  between.onDelete = () => between.files.set(`${BOYS}/${id(1)}.first.jpg`, { bytes: JPEG, id: 'v9' })
  assert.equal((await del(between, id(1))).status, 200)
  assert.equal(between.files.size, 0)
  // and when that one cannot be removed, the answer says so instead of reporting success
  const stuck = world()
  let gone = false
  stuck.onDelete = () => {
    gone = true
    stuck.files.set(`${BOYS}/${id(1)}.first.jpg`, { bytes: JPEG, id: 'v9' })
  }
  stuck.removeFails = () => gone
  const res = await del(stuck, id(1))
  assert.equal(res.status, 500)
  assert.match((await res.json()).error, /The player is deleted, but a photo may still be there/)
  gone = false
  assert.equal((await del(stuck, id(1))).status, 200, 'deleting once more finishes it')
  assert.equal(stuck.files.size, 0)
})

test('the photo folder is private, small photos only, and opens to nobody but the server', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261227000001_showcase_checkin_photos.sql', import.meta.url), 'utf8')
  const live = sql.split('\n').filter((l) => !l.startsWith('--')).join('\n')
  assert.match(live, /values \('showcase-checkin', 'showcase-checkin', false, 2097152, array\['image\/jpeg'\]\)/)
  assert.doesNotMatch(live, /policy|grant|alter|drop|update|delete/i)
})
