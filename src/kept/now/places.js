import {
  Columns3, FolderKanban, History, ListChecks, ListTodo, MoreHorizontal, NotebookPen, Package, Repeat2, Settings, Sparkles, TrendingUp,
} from 'lucide-react'

// Everywhere the tabs and the header used to reach, in one place.
export function nowPlaces(h) {
  return [
    { label: 'Tasks', icon: ListTodo, run: h.tasks },
    { label: 'Loops', icon: Repeat2, run: h.loops },
    { label: 'Lists', icon: ListChecks, run: h.lists },
    { label: 'Notebook', icon: NotebookPen, run: h.notes },
    { label: 'Projects', icon: FolderKanban, run: h.projects },
    { label: 'Packages', icon: Package, run: h.packages },
    { label: 'Quokka', icon: Sparkles, run: h.quokka },
    { label: 'Flight log', icon: TrendingUp, run: h.analytics },
    { label: 'Activity', icon: History, run: h.activity },
    { label: 'Board', icon: Columns3, run: h.board },
    { label: 'More', icon: MoreHorizontal, run: h.more },
    { label: 'Settings', icon: Settings, run: h.settings },
  ]
}
