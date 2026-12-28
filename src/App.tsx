import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import { Layout } from './components/Layout'
import { ProtectedRoute } from './components/ProtectedRoute'
import { Account } from './pages/Account'
import { Home } from './pages/Home'
import { Login } from './pages/Login'
import { MapPage } from './pages/MapPage'
import { NewReport } from './pages/NewReport'
import { NotFound } from './pages/NotFound'
import { Register } from './pages/Register'
import { ReportDetail } from './pages/ReportDetail'
import { ReportsList } from './pages/ReportsList'

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="login" element={<Login />} />
            <Route path="register" element={<Register />} />
            {/* Anyone can browse reports */}
            <Route path="reports" element={<ReportsList />} />
            <Route path="reports/:id" element={<ReportDetail />} />
            <Route path="map" element={<MapPage />} />
            {/* Everything inside needs a login */}
            <Route element={<ProtectedRoute />}>
              <Route path="reports/new" element={<NewReport />} />
              <Route path="my-reports" element={<ReportsList mine />} />
              <Route path="account" element={<Account />} />
            </Route>
            {/* Ready for Step 6: <Route element={<ProtectedRoute minimumRole="moderator" />}> ... */}
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
