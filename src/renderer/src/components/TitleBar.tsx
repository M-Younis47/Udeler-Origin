import React from 'react'
import { BrandMark } from './ui/BrandMark'

/** The window's title bar. On Windows the app draws it and Windows keeps only its
 *  caption buttons at the right; the strip moves the window when dragged. */
export const TitleBar: React.FC = () => (
  <header className="titlebar">
    <BrandMark size={16} />
    <span>Udeler Origin</span>
  </header>
)
