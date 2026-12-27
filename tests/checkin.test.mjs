import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import { test } from 'node:test'
import ts from 'typescript'
import * as checkin from '../src/lib/checkin.ts'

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
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])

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
  const query = (table) => {
    const filters = []
    let update = null
    let remove = false
    let columns = '*'
    let single = false
    const run = () => {
      let rows = tables[table].filter((r) => filters.every((f) => f(r)))
      if (update) rows.forEach((r) => Object.assign(r, update))
      if (remove) tables[table] = tables[table].filter((r) => !rows.includes(r))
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
          list: async (folder) => ({ data: [...files].filter(([p]) => p.startsWith(`${folder}/`)).map(([p, f]) => ({ name: p.split('/')[1], updated_at: f.at })), error: null }),
          upload: async (path, bytes, options) => { storageCalls.push({ path, options }); files.set(path, { bytes, at: `v${storageCalls.length}` }); return { data: {}, error: null } },
          download: async (path) => (files.has(path) ? { data: new Blob([files.get(path).bytes]), error: null } : { data: null, error: { message: 'not found' } }),
          remove: async (paths) => { paths.forEach((p) => files.delete(p)); return { data: [], error: null } },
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
  const access = loadSource('../src/lib/organizer-player.ts', { 'next/server': nextServer, '@/lib/supabase-admin': admin, '@/lib/organizer-link': link, '@/lib/checkin': checkin })
  const shared = { 'next/server': nextServer, '@/lib/organizer-player': access, '@/lib/checkin': checkin, '@/lib/checkin-photo': photo }
  return {
    tables, files, storageCalls, client, roster, key: link.organizerKey('camp-boys'),
    player: loadSource('../src/app/api/organizer/[slug]/players/[id]/route.ts', shared),
    photoRoute: loadSource('../src/app/api/organizer/[slug]/players/[id]/photo/route.ts', shared),
    list: loadSource('../src/app/api/organizer/[slug]/route.ts', {
      'next/server': nextServer, '@/lib/supabase-admin': admin, '@/lib/organizer-link': link, '@/lib/checkin-photo': photo,
      '@/lib/event-overrides': { getEventOverride: () => ({}) },
    }),
    adminPlayer: loadSource('../src/app/api/admin/players/[id]/route.ts', {
      'next/server': nextServer, '@/lib/supabase-admin': admin, '@/lib/admin-auth': { adminAuthError: () => null }, '@/lib/checkin-photo': photo,
    }),
    staffPhoto: loadSource('../src/app/api/admin/invites/photo/route.ts', {
      'next/server': nextServer, '@/lib/supabase-admin': admin, '@/lib/event-roster': roster, '@/lib/checkin-photo': photo, '@/lib/checkin': checkin,
      '@/lib/staff-auth': {
        adminOrStaffAuth: async (req) => ({ denied: req.headers.get('authorization') === 'ok' ? null : nextServer.NextResponse.json({}, { status: 401 }), staff: null }),
      },
    }),
  }
}

const ORIGIN = 'https://coordinator.example'
const call = (handler, playerId, key, init = {}, slug = 'camp-boys') =>
  handler(new nextServer.NextRequest(`${ORIGIN}/api/organizer/${slug}/players/${playerId}?key=${key}`, init), { params: Promise.resolve({ slug, id: playerId }) })
const patch = (w, playerId, body, key = w.key) => call(w.player.PATCH, playerId, key, { method: 'PATCH', body: JSON.stringify(body) })
const post = (w, playerId, bytes, key = w.key) => call(w.photoRoute.POST, playerId, key, { method: 'POST', body: bytes })

test('what the private link may change: paid, shirt number and a complete parent contact, nothing else', () => {
  const ok = (body, values) => assert.deepEqual(checkin.parseCheckinUpdate(body), { values })
  const no = (body) => assert.ok('error' in checkin.parseCheckinUpdate(body), JSON.stringify(body))
  ok({ payment_status: 'paid' }, { payment_status: 'paid' })
  ok({ jersey_number: 0 }, { jersey_number: 0 })
  ok({ jersey_number: null }, { jersey_number: null })
  ok({ parent_name: ' A Parent ', parent_email: ' a@example.test ', parent_phone: ' ' }, { parent_name: 'A Parent', parent_email: 'a@example.test', parent_phone: null })
  ok({ parent_name: 'A', parent_email: 'a@example.test' }, { parent_name: 'A', parent_email: 'a@example.test' })
  for (const body of [null, [], {}, 'x', { name: 'New name' }, { payment_status: 'paid', email: 'x@example.test' }, { event_id: OTHER }, { payment_status: 'free' },
    { jersey_number: 100 }, { jersey_number: -1 }, { jersey_number: 1.5 }, { jersey_number: '7' },
    { parent_email: 'a@example.test' }, { parent_name: 'A' }, { parent_name: 'A', parent_email: 'nope' }, { parent_name: ' ', parent_email: 'a@example.test' },
    { parent_phone: '1' }, { parent_name: 'A', parent_email: 'a@example.test', parent_phone: '1'.repeat(41) }, { parent_name: 'A'.repeat(121), parent_email: 'a@example.test' }]) no(body)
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

test('photo: saved in the private folder, served only with the key or a staff login, replaced and removed', async () => {
  const w = world()
  const staff = (event, player, headers = { authorization: 'ok' }) =>
    w.staffPhoto.GET(new nextServer.NextRequest(`${ORIGIN}/api/admin/invites/photo?event_id=${event}&player_id=${player}`, { headers }))
  assert.equal((await post(w, id(1), new Uint8Array([1, 2, 3, 4]))).status, 400, 'not a photo')
  assert.equal((await post(w, id(1), new Uint8Array(2 * 1024 * 1024 + 1).fill(0xff))).status, 413)
  assert.equal(w.files.size, 0)

  let res = await post(w, id(1), JPEG)
  assert.deepEqual([res.status, await res.json()], [200, { photo: 'v1' }])
  assert.deepEqual([w.storageCalls[0].path, w.storageCalls[0].options.contentType, w.storageCalls[0].options.upsert], [`${BOYS}/${id(1)}.jpg`, 'image/jpeg', true])
  res = await call(w.photoRoute.GET, id(1), w.key)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type'), 'image/jpeg')
  assert.match(res.headers.get('cache-control'), /^private/)
  assert.deepEqual([...new Uint8Array(await res.arrayBuffer())], [...JPEG])

  assert.equal((await staff(BOYS, id(1), {})).status, 401)
  assert.equal((await staff(BOYS, id(1))).status, 200)
  assert.equal((await staff(OTHER, id(1))).status, 404, 'not on that event')
  assert.equal((await staff(BOYS, id(2))).status, 404, 'no photo yet')
  assert.equal((await staff(BOYS, 'x')).status, 400)

  const list = await (await w.list.GET(new nextServer.NextRequest(`${ORIGIN}/api/organizer/camp-boys?key=${w.key}`), { params: Promise.resolve({ slug: 'camp-boys' }) })).json()
  assert.deepEqual(list.events.map((e) => e.players.map((p) => [p.name, p.photo])), [[['Test One', 'v1'], ['Test Two', null]], [['Test Three', null]]])

  assert.equal(list.photosFailed, false)

  assert.deepEqual(await (await post(w, id(1), JPEG)).json(), { photo: 'v2' })
  assert.equal(w.files.size, 1, 'a retake replaces the photo')
  assert.equal((await call(w.photoRoute.DELETE, id(1), w.key, { method: 'DELETE' })).status, 200)
  assert.equal(w.files.size, 0)
  assert.equal((await call(w.photoRoute.GET, id(1), w.key)).status, 404)
})

test('when the photo folder does not answer, the list still loads and says so', async () => {
  const w = world({ storageDown: true })
  const list = await (await w.list.GET(new nextServer.NextRequest(`${ORIGIN}/api/organizer/camp-boys?key=${w.key}`), { params: Promise.resolve({ slug: 'camp-boys' }) })).json()
  assert.equal(list.photosFailed, true)
  assert.equal(list.events[0].players.length, 2)
  assert.equal((await post(w, id(1), JPEG)).status, 500)
})

test('deleting a player: the photo goes first, and if it cannot be removed nothing is deleted', async () => {
  const del = (w) => w.adminPlayer.DELETE(new nextServer.NextRequest(`${ORIGIN}/api/admin/players/${id(1)}`, { method: 'DELETE' }), { params: Promise.resolve({ id: id(1) }) })
  const w = world()
  await post(w, id(1), JPEG)
  assert.equal((await del(w)).status, 200)
  assert.equal(w.files.size, 0)
  assert.ok(!w.tables.showcase_players.some((p) => p.id === id(1)))
  const down = world({ storageDown: true })
  assert.equal((await del(down)).status, 500)
  assert.ok(down.tables.showcase_players.some((p) => p.id === id(1)))
})

test('the photo folder is private, small photos only, and opens to nobody but the server', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261227000001_showcase_checkin_photos.sql', import.meta.url), 'utf8')
  const live = sql.split('\n').filter((l) => !l.startsWith('--')).join('\n')
  assert.match(live, /values \('showcase-checkin', 'showcase-checkin', false, 2097152, array\['image\/jpeg'\]\)/)
  assert.doesNotMatch(live, /policy|grant|alter|drop|update|delete/i)
})
