// One header per screen (BOOM-86).
//
// Every Settings sub-page opened with a back arrow, the title "Settings", a
// second back pill and then the page's real name. Lists and Quokka's chat
// history did a smaller version. The page frame (`ModalShell`) now carries the
// current page's title and the one way up a level; a surface with pages inside
// it never draws its own. These pin that.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')

test('the page frame carries the way up a level', () => {
  const src = code(read('src/components/ModalShell.jsx'))
  assert.match(src, /onBack/)
  // On a phone the corner arrow goes up a level and closes only from the top.
  assert.match(src, /onClick=\{backNav && onBack \? onBack : onClose\}/)
  // Where the corner control closes, exactly one "up" control is drawn.
  assert.equal((src.match(/className="v2-modal-up"/g) || []).length, 1)
})

test('a Settings page draws no title and no back control of its own', () => {
  const page = code(read('src/components/settings/SettingsPage.jsx'))
  assert.ok(!/<h[1-6]\b/.test(page), 'SettingsPage draws a heading')
  assert.ok(!/<button\b/.test(page), 'SettingsPage draws a button')
  const modal = code(read('src/components/SettingsModal.jsx'))
  assert.match(modal, /title=\{page === 'index' \? 'Settings' : \(PAGE_TITLES\[page\] \|\| page\)\}/)
  assert.match(modal, /onBack=\{page === 'index' \? undefined : /)
  assert.ok(!/<SettingsPage\s+title=/.test(modal), 'SettingsModal still hands a page its own title')
})

test('Lists and Quokka use the same header for their inner pages', () => {
  const lists = code(read('src/components/ListsModal.jsx'))
  assert.match(lists, /title=\{current \? current\.name : 'Lists'\}/)
  assert.match(lists, /onBack=\{current \? /)
  assert.ok(!/title="All lists"/.test(lists), 'the open list still draws its own back arrow')
  const quokka = code(read('src/components/AdviserModal.jsx'))
  assert.match(quokka, /title=\{showHistory \? 'Chats' : 'Quokka'\}/)
  assert.match(quokka, /onBack=\{showHistory \? /)
  assert.ok(!/Back to chat/.test(quokka), 'chat history still draws its own Back button')
})

test('the retired second header has no styles left to come back through', () => {
  for (const p of ['src/components/settings/settings.css', 'src/kept/settings.css', 'src/kept/look.css']) {
    assert.ok(!/\.v2-set-back\b|\.v2-set-page-title\b|\.v2-set-page-head\b/.test(read(p)), `${p} still styles the second header`)
  }
})
