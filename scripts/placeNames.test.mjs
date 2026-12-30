// One name per place, on the phone and on desktop (BOOM-85).
//
// The desktop sidebar said "Arcs" and "Analytics" while the phone said
// "Projects" and "Flight log", and the pages themselves carried the old names
// on both. The owner: "Use phone branding for desktop." These pin that the
// desktop builds its sidebar from the phone's list, and that the old names are
// not written anywhere a person reads them.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
// Comments may say what a thing used to be called; only code is checked.
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

test('the phone list of places names Projects and Flight log', () => {
  const src = code(read('src/kept/now/places.js'))
  const labels = [...src.matchAll(/label: '([^']+)'/g)].map(m => m[1])
  assert.deepEqual(labels, ['Home', 'Tasks', 'Loops', 'Lists', 'Notebook', 'Projects', 'Packages', 'Reminders', 'Flight log', 'Activity', 'Board', 'Settings'])
})

test('the desktop sidebar is built from that list and opens on the home screen', () => {
  const src = code(read('src/kept/KeptDesktop.jsx'))
  assert.match(src, /import \{ nowPlaces \} from '\.\/now\/places'/)
  assert.match(src, /nowPlaces\(\{/)
  assert.match(src, /<NowHome\b/)
  // No place label is written by hand in the sidebar.
  for (const name of ['Arcs', 'Analytics', 'Projects', 'Flight log', 'Notebook', 'Packages']) {
    assert.ok(!new RegExp(`label: '${name}'`).test(src), `the desktop names "${name}" itself instead of reading places.js`)
  }
})

test('no page a person reads is titled Arcs or Analytics', () => {
  for (const p of ['src/AppV2.jsx', 'src/components/AnalyticsModal.jsx', 'src/components/Header.jsx', 'src/components/SystemMenu.jsx', 'src/kept/TodayKept2.jsx', 'src/kept/TodayView.jsx', 'src/kept/KeptDesktop.jsx', 'src/kept/MainBoard.jsx']) {
    const src = code(read(p))
    assert.ok(!/(title|label)=["{']+\s*(Arcs|Analytics)\b/.test(src), `${p} still titles something Arcs or Analytics`)
    assert.ok(!/['"]Arcs['"]/.test(src), `${p} still writes "Arcs"`)
    assert.ok(!/label: 'Analytics'|>Open Analytics</.test(src), `${p} still names the Flight log "Analytics"`)
  }
  assert.match(read('src/components/AnalyticsModal.jsx'), /title="Flight log"/)
})

test('the older theme is a switch, not one of two equal choices', () => {
  const src = code(read('src/components/SettingsModal.jsx'))
  assert.match(src, /label="Old theme"/)
  assert.ok(!/label: 'Standard'/.test(src), 'Settings still offers Standard as a theme choice')
})
