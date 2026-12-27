// Apply the saved appearance before the first paint, even on a slow connection.
(() => {
  const key = 'pinpoint.site.theme'
  const system = matchMedia('(prefers-color-scheme: dark)')
  const themeColor = document.querySelector('meta[name="theme-color"]')
  let choice
  try {
    const saved = localStorage.getItem(key)
    if (saved === 'light' || saved === 'dark') choice = saved
  } catch { /* The toggle still works with storage disabled. */ }

  function apply() {
    const theme = choice ?? (system.matches ? 'dark' : 'light')
    document.documentElement.dataset.theme = theme
    themeColor.content = theme === 'dark' ? '#121316' : '#f6f4ef'
    for (const button of document.querySelectorAll('.appearance button')) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === theme))
    }
  }

  apply()
  system.addEventListener('change', () => { if (!choice) apply() })
  document.addEventListener('DOMContentLoaded', () => {
    const control = document.querySelector('.appearance')
    for (const button of control.querySelectorAll('button')) {
      button.addEventListener('click', () => {
        choice = button.dataset.mode
        apply()
        try { localStorage.setItem(key, choice) } catch { /* Session-only preference. */ }
      })
    }
    apply()
    control.hidden = false
  }, { once: true })
})()
