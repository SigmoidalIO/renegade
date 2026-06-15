import React from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/newsreader'
// Italic faces are a SEPARATE entrypoint — the bare import above only ships the
// roman (normal) faces, so `font-style: italic` would otherwise synthesize a
// faux oblique. wght-italic matches the active wght (weight-axis) normal faces.
import '@fontsource-variable/newsreader/wght-italic.css'
import '@fontsource-variable/hanken-grotesk'
import 'streamdown/styles.css'
import 'katex/dist/katex.min.css'
import { App } from './App.js'
import './index.css'

const container = document.getElementById('root')
if (!container) throw new Error('#root not found')

createRoot(container).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
