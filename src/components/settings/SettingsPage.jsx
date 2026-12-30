import './settings.css'

// One page in the settings stack (§6).
//
// A page draws no title and no back control of its own. The surface's one
// header names the page you are on and carries the way up a level
// (`ModalShell`'s `title` and `onBack`). This used to render a second back pill
// and a second title under the surface's "Settings", so every sub-page opened
// with two of each (BOOM-86).
export default function SettingsPage({ children }) {
  return <div className="v2-set-page">{children}</div>
}
