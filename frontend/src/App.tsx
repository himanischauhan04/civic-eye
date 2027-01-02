import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import { I18nProvider } from './i18n/I18nProvider'
import { ThemeProvider } from './theme/ThemeProvider'
import { Layout } from './components/Layout'
import { PageMessage } from './components/PageMessage'
import { ProtectedRoute } from './components/ProtectedRoute'
import { Account } from './pages/Account'
import { Contact } from './pages/Contact'
import { Faq } from './pages/Faq'
import { Home } from './pages/Home'
import { ForgotPassword } from './pages/ForgotPassword'
import { Login } from './pages/Login'
import { MapPage } from './pages/MapPage'
import { ModerationPage } from './pages/ModerationPage'
import { NewReport } from './pages/NewReport'
import { NotFound } from './pages/NotFound'
import { Register } from './pages/Register'
import { ResetPassword } from './pages/ResetPassword'
import { VerifyEmail } from './pages/VerifyEmail'
import { ReportDetail } from './pages/ReportDetail'
import { ReportsList } from './pages/ReportsList'

// The admin page is the only one that needs the chart library (Recharts), so it loads on demand.
const AdminDashboard = lazy(() => import('./pages/AdminDashboard').then((m) => ({ default: m.AdminDashboard })))

export default function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <BrowserRouter>
          <AuthProvider>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<Home />} />
                <Route path="login" element={<Login />} />
                <Route path="register" element={<Register />} />
                <Route path="verify-email" element={<VerifyEmail />} />
                <Route path="forgot-password" element={<ForgotPassword />} />
                <Route path="reset-password" element={<ResetPassword />} />
                {/* Anyone can browse reports */}
                <Route path="reports" element={<ReportsList />} />
                <Route path="reports/:id" element={<ReportDetail />} />
                <Route path="map" element={<MapPage />} />
                <Route path="faq" element={<Faq />} />
                <Route path="contact" element={<Contact />} />
                {/* Everything inside needs a login */}
                <Route element={<ProtectedRoute />}>
                  <Route path="reports/new" element={<NewReport />} />
                  <Route path="my-reports" element={<ReportsList mine />} />
                  <Route path="account" element={<Account />} />
                </Route>
                <Route element={<ProtectedRoute minimumRole="moderator" />}>
                  <Route path="moderation" element={<ModerationPage />} />
                </Route>
                <Route element={<ProtectedRoute minimumRole="admin" />}>
                  <Route
                    path="admin"
                    element={
                      <Suspense fallback={<PageMessage title="Loading..." />}>
                        <AdminDashboard />
                      </Suspense>
                    }
                  />
                </Route>
                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
          </AuthProvider>
        </BrowserRouter>
      </I18nProvider>
    </ThemeProvider>
  )
}
