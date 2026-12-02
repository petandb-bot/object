// Keep the breakpoint aligned with the compact studio layout in style.css.
const compact = matchMedia(
  '(max-width: 800px), (pointer: coarse) and (max-height: 500px) and (max-width: 1024px)',
)

export function initMobileLayout() {
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('#control-tabs [role="tab"]')]
  const panels = tabs.map((tab) => document.getElementById(tab.getAttribute('aria-controls')!)!)
  const controls = document.getElementById('panel-controls')!
  const actions = document.getElementById('primary-actions')!
  const source = document.getElementById('source-card')!
  const classic = document.getElementById('classic-form') as HTMLSelectElement
  const classicLabel = classic.labels![0]
  const classicHome = classic.nextElementSibling!
  const desktopSource = source.parentElement!
  const desktopActions = actions.parentElement!
  const mobileActions = document.getElementById('mobile-actions')!
  const mobileSource = document.getElementById('mobile-source')!
  const mobileClassic = document.getElementById('mobile-classic')!
  const mobileEngine = document.getElementById('mobile-engine')!
  let selected = 0

  function showTab(index: number, resetScroll = true) {
    selected = index
    for (const [i, tab] of tabs.entries()) {
      const active = i === index
      tab.setAttribute('aria-selected', String(active))
      tab.tabIndex = active ? 0 : -1
      panels[i].hidden = compact.matches && !active
    }
    if (resetScroll) controls.scrollTop = 0
  }

  for (const [index, tab] of tabs.entries()) {
    tab.addEventListener('click', () => showTab(index))
    tab.addEventListener('keydown', (event) => {
      const last = tabs.length - 1
      const target =
        event.key === 'ArrowRight'
          ? (index + 1) % tabs.length
          : event.key === 'ArrowLeft'
            ? (index + last) % tabs.length
            : event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? last
                : undefined
      if (target === undefined) return
      event.preventDefault()
      showTab(target)
      tabs[target].focus()
    })
  }

  function layout() {
    const focused = document.activeElement as HTMLElement | null
    if (compact.matches) {
      mobileActions.append(actions)
      mobileSource.append(source)
      mobileClassic.append(classicLabel, classic)
    } else {
      desktopActions.append(actions)
      desktopSource.append(source)
      classicHome.before(classicLabel, classic)
    }
    for (const [i, panel] of panels.entries()) {
      if (compact.matches) {
        panel.setAttribute('role', 'tabpanel')
        panel.setAttribute('aria-labelledby', tabs[i].id)
      } else {
        panel.removeAttribute('role')
        panel.removeAttribute('aria-labelledby')
      }
    }
    showTab(selected, false)
    if (focused && focused !== document.body) {
      if (focused.getClientRects().length && focused !== document.activeElement)
        focused.focus({ preventScroll: true })
      else if (!focused.getClientRects().length && compact.matches)
        mobileEngine.focus({ preventScroll: true })
    }
  }

  layout()
  compact.addEventListener('change', layout)
  return compact
}
