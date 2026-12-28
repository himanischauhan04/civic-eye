import { render } from '@testing-library/react'
import App from '../App'

/** Renders the whole app at a given address. The caller must have installed a fake fetch first. */
export function renderApp(path: string) {
  window.history.pushState({}, '', path)
  return render(<App />)
}
