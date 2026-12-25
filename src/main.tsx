import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';

// --- Anti-zoom guards -------------------------------------------------------
// iOS Safari ignores `user-scalable=no` / `maximum-scale` (since iOS 10), so
// a double tap or a pinch could zoom the page mid-fight and leave the game
// unplayable. Block the gestures themselves; pointer events (joystick,
// buttons, multitouch) are untouched, and menu scrolling still works because
// touchmove is never prevented.
const prevent = (e: Event) => e.preventDefault();
// Pinch zoom on iOS Safari fires proprietary gesture events.
document.addEventListener('gesturestart', prevent, { passive: false });
document.addEventListener('gesturechange', prevent, { passive: false });
document.addEventListener('gestureend', prevent, { passive: false });
// Double-tap zoom: swallow the second tap's touchend when it lands fast and
// near the first. Pointer events for that tap already fired, so rapid-fire
// buttons keep working; only the synthetic click/zoom is suppressed.
let lastTapEnd = 0;
let lastTapX = 0;
let lastTapY = 0;
document.addEventListener(
  'touchend',
  (e: TouchEvent) => {
    const t = e.changedTouches[0];
    if (!t) return;
    const now = performance.now();
    const near = Math.hypot(t.clientX - lastTapX, t.clientY - lastTapY) < 48;
    if (now - lastTapEnd < 350 && near) e.preventDefault();
    lastTapEnd = now;
    lastTapX = t.clientX;
    lastTapY = t.clientY;
  },
  { passive: false },
);
document.addEventListener('dblclick', prevent, { passive: false });
// Trackpad pinch (ctrl+wheel) zoom on desktop; plain wheel still zooms camera.
document.addEventListener(
  'wheel',
  (e: WheelEvent) => {
    if (e.ctrlKey) e.preventDefault();
  },
  { passive: false },
);

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
