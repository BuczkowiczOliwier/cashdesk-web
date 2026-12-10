import { useEffect } from 'react'
import { Route, Routes } from 'react-router-dom'
import { Layout } from './app/Layout'
import { CallModePage } from './pages/CallMode'
import { CarePage } from './pages/Care'
import { ClientsPage } from './pages/Clients'
import { DashboardPage } from './pages/Dashboard'
import { PipelinePage } from './pages/Pipeline'
import { RealizationsPage } from './pages/Realizations'
import { SettingsPage } from './pages/Settings'
import { StatisticsPage } from './pages/Statistics'
import { TemplatesPage } from './pages/Templates'
import { useStore } from './store/store'

export function App() {
  const loaded = useStore((s) => s.loaded)
  const theme = useStore((s) => s.db.settings.theme)

  useEffect(() => { void useStore.getState().load() }, [])
  useEffect(() => {
    if (theme === 'system') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  if (!loaded) return null
  return (
    <Routes>
      <Route path="/dzwonienie" element={<CallModePage />} />
      <Route element={<Layout />}>
        <Route index element={<DashboardPage />} />
        <Route path="/lejek" element={<PipelinePage />} />
        <Route path="/klienci" element={<ClientsPage />} />
        <Route path="/statystyki" element={<StatisticsPage />} />
        <Route path="/szablony" element={<TemplatesPage />} />
        <Route path="/realizacje" element={<RealizationsPage />} />
        <Route path="/opieka" element={<CarePage />} />
        <Route path="/ustawienia" element={<SettingsPage />} />
        <Route path="*" element={<DashboardPage />} />
      </Route>
    </Routes>
  )
}
