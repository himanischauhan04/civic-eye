import { Outlet } from 'react-router-dom'
import { Navbar } from './Navbar'

export function Layout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Navbar />
      {/* flex-col so a page can use flex-1 to fill exactly the space below the navbar */}
      <main className="flex flex-1 flex-col">
        <Outlet />
      </main>
    </div>
  )
}
