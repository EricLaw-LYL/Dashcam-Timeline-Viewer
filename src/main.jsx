import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

console.log(
  '%cNEVER GONNA GIVE YOU UP',
  'color:#a78bfa;font-size:20px;font-weight:900;font-family:monospace;letter-spacing:4px;'
)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
