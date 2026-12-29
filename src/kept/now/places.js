import {
  AlarmClock, Columns3, FolderKanban, History, House, ListChecks, ListTodo, NotebookPen, Package, Repeat2, Settings, TrendingUp,
} from 'lucide-react'

// Everywhere the tabs, the header and the old More screen used to reach, in one
// place. Quokka is not here: it sits in the top bar of every screen.
export function nowPlaces(h) {
  return [
    { id: 'home', label: 'Home', icon: House, run: h.home },
    { id: 'tasks', label: 'Tasks', icon: ListTodo, run: h.tasks },
    { id: 'loops', label: 'Loops', icon: Repeat2, run: h.loops },
    { label: 'Lists', icon: ListChecks, run: h.lists },
    { label: 'Notebook', icon: NotebookPen, run: h.notes },
    { label: 'Projects', icon: FolderKanban, run: h.projects },
    { label: 'Packages', icon: Package, run: h.packages },
    { label: 'Reminders', icon: AlarmClock, run: h.reminders },
    { label: 'Flight log', icon: TrendingUp, run: h.analytics },
    { label: 'Activity', icon: History, run: h.activity },
    { id: 'board', label: 'Board', icon: Columns3, run: h.board },
    { label: 'Settings', icon: Settings, run: h.settings },
  ]
}
