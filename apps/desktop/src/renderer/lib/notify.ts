/** Fire an OS notification (renderer → Electron → macOS Notification Center).
 *  No-ops unless the user granted permission (Settings → Notifications).
 *
 *  `whenUnfocused` (default true): suppress the notification while Renegade's
 *  window is focused — if you're already looking at it, a banner is just noise.
 *  The point of these is to ping you AFTER you've stepped away. Clicking the
 *  notification brings the window back. */
export function notify(
  body: string,
  opts: { title?: string; whenUnfocused?: boolean } = {},
): void {
  const { title = 'Renegade', whenUnfocused = true } = opts
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  if (whenUnfocused && document.hasFocus()) return
  try {
    const n = new Notification(title, { body })
    n.onclick = () => {
      window.focus()
      n.close()
    }
  } catch {
    /* notifications unavailable — ignore */
  }
}
