// ==UserScript==
// @name         URL Redirector
// @namespace    https://github.com/o-az/userscripts
// @version      1.1
// @description  Redirect configured origins while preserving path, query string, hash, and ?noredirect bypasses. Optional extract regex (capture group 1 = destination). Configure via userscript menu.
// @author       https://github.com/o-az
// @match        *://*/*
// @homepageURL  https://github.com/o-az/userscripts
// @source       https://github.com/o-az/userscripts/blob/main/src/url-redirector.user.js
// @downloadURL  https://github.com/o-az/userscripts/blob/main/src/url-redirector.user.js?raw=true
// @updateURL    https://github.com/o-az/userscripts/blob/main/src/url-redirector.user.js?raw=true
// @supportURL   https://github.com/o-az/userscripts/issues
// @tag          url
// @tag          redirector
// @tag          url-redirect
// @tag          link-redirect
// @license      MIT
// @grant        GM_registerMenuCommand
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addStyle
// @run-at       document-start
// @noframes
// ==/UserScript==

;(() => {
  'use strict'

  const STORAGE_KEY = 'url-redirector.redirects.v1'
  const OVERLAY_ID = 'url-redirector-overlay'

  /**
   * @typedef {{ from: string, to?: string, extract?: string }} RedirectRule
   */

  let stylesInjected = false

  const GLOBAL = /** @type {typeof globalThis & {
    GM_getValue?: (key: string, defaultValue?: string) => string
    GM_setValue?: (key: string, value: string) => void
    GM_registerMenuCommand?: (name: string, fn: () => void) => void
    GM_addStyle?: (css: string) => void
  }} */ (globalThis)

  /**
   * Pathnames that should not be redirected (exact or prefix).
   *
   * @type {ReadonlyArray<string>}
   */
  const EXCLUDED_PATHS = []

  /**
   * Storage
   */

  /**
   * Normalize a user-entered URL/origin to a bare origin, or null if invalid.
   *
   * @param {string} value
   * @returns {string | null}
   */
  function toOrigin(value) {
    const trimmed = value.trim()
    if (!trimmed) return null

    const withScheme = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed)
      ? trimmed
      : `https://${trimmed}`

    if (!URL.canParse(withScheme)) return null

    try {
      return new URL(withScheme).origin
    } catch {
      return null
    }
  }

  /**
   * Validate extract regex source: compiles and has a capturing group.
   *
   * @param {string} source
   * @returns {string | null}
   */
  function normalizeExtract(source) {
    const trimmed = source.trim()
    if (!trimmed) return null
    try {
      new RegExp(trimmed)
    } catch {
      return null
    }
    // Need at least one capturing group — group 1 is the destination URL.
    if (!/\((?!\?)/.test(trimmed)) return null
    return trimmed
  }

  /**
   * @param {unknown} value
   * @returns {RedirectRule | null}
   */
  function normalizeRedirect(value) {
    if (!value || typeof value !== 'object') return null
    const record = /** @type {Record<string, unknown>} */ (value)
    if (typeof record.from !== 'string') return null

    const from = toOrigin(record.from)
    if (!from) return null

    const extract =
      typeof record.extract === 'string'
        ? normalizeExtract(record.extract)
        : null

    if (extract) {
      // extract wins: to is ignored entirely
      return { from, extract }
    }

    if (typeof record.to !== 'string') return null
    const to = toOrigin(record.to)
    if (!to || from === to) return null
    return { from, to }
  }

  /**
   * @param {unknown} item
   * @returns {Array<RedirectRule>}
   */
  function ruleOrEmpty(item) {
    const rule = normalizeRedirect(item)
    return rule ? [rule] : []
  }

  /** @returns {Array<RedirectRule>} */
  function getRedirects() {
    try {
      const raw = GLOBAL.GM_getValue ? GLOBAL.GM_getValue(STORAGE_KEY, '') : ''
      if (!raw) return []
      const parsed = JSON.parse(raw)
      if (!Array.isArray(parsed)) return []
      return parsed.flatMap(ruleOrEmpty)
    } catch {
      return []
    }
  }

  /** @param {Array<RedirectRule>} redirects */
  function setRedirects(redirects) {
    const cleaned = redirects.flatMap(ruleOrEmpty)
    const serialized = JSON.stringify(cleaned)
    if (GLOBAL.GM_setValue) GLOBAL.GM_setValue(STORAGE_KEY, serialized)
    return cleaned
  }

  /**
   * Redirect engine
   */

  /**
   * Build a pattern that matches the origin with optional `www` and http(s).
   *
   * @param {string} originString
   * @returns {URLPattern | undefined}
   */
  function patternFromOrigin(originString) {
    if (!URL.canParse(originString)) return

    const { protocol, hostname } = new URL(originString)
    const bareHost = hostname.replace(/^www\./i, '')
    const scheme =
      protocol === 'http:' || protocol === 'https:'
        ? 'http{s}?'
        : protocol.slice(0, -1)

    return new URLPattern({
      protocol: scheme,
      hostname: `{www.}?${bareHost}`,
    })
  }

  /**
   * @param {RedirectRule} redirect
   * @returns {Array<{ pattern: URLPattern, to?: URL, extract?: RegExp }>}
   */
  function redirectToRule(redirect) {
    const pattern = patternFromOrigin(redirect.from)
    if (!pattern) return []

    if (redirect.extract) {
      try {
        return [{ pattern, extract: new RegExp(redirect.extract) }]
      } catch {
        return []
      }
    }

    if (!redirect.to || !URL.canParse(redirect.to)) return []
    return [{ pattern, to: new URL(redirect.to) }]
  }

  /**
   * @param {URL} current
   * @param {{ pattern: URLPattern, to?: URL, extract?: RegExp }} rule
   * @returns {URL | null}
   */
  function destinationFromRule(current, rule) {
    if (rule.extract) {
      const match = rule.extract.exec(current.href)
      const captured = match?.[1]?.trim()
      if (!captured || !URL.canParse(captured)) return null
      return new URL(captured)
    }

    if (!rule.to) return null
    return new URL(
      `${current.pathname}${current.search}${current.hash}`,
      rule.to,
    )
  }

  /** @param {URL} current */
  function maybeRedirect(current) {
    if (current.searchParams.has('noredirect')) return

    if (
      EXCLUDED_PATHS.some((path) =>
        new URLPattern({ pathname: `${path}{/*}?` }).test(current),
      )
    ) {
      return
    }

    const rules = getRedirects().flatMap(redirectToRule)

    for (const rule of rules) {
      if (!rule.pattern.test(current)) continue

      const destination = destinationFromRule(current, rule)
      if (!destination) continue
      if (destination.href === current.href) return
      if (destination.origin === current.origin) continue

      location.replace(destination.href)
      return
    }
  }

  // Run as early as possible
  maybeRedirect(new URL(location.href))

  /**
   * Settings UI (opened from userscript extension menu)
   */

  function ensureStyles() {
    if (stylesInjected) return
    stylesInjected = true

    const css = /* css */ `
      #${OVERLAY_ID} {
        position: fixed;
        inset: 0;
        z-index: 2147483646;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(0, 0, 0, 0.45);
        font: 14px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif;
        color: #111;
      }
      #${OVERLAY_ID} * { box-sizing: border-box; }
      #${OVERLAY_ID} .urd-dialog {
        width: min(640px, 94vw);
        max-height: 80vh;
        overflow: auto;
        background: #fff;
        border: 1px solid #bbb;
        padding: 14px 16px;
        box-shadow: 0 2px 12px rgba(0, 0, 0, 0.18);
      }
      #${OVERLAY_ID} h2 {
        margin: 0 0 8px;
        font-size: 16px;
        font-weight: 600;
        text-align: left;
      }
      #${OVERLAY_ID} .urd-help {
        margin: 0 0 12px;
        font-size: 12px;
        color: #444;
        text-align: left;
      }
      #${OVERLAY_ID} .urd-rows {
        display: flex;
        flex-direction: column;
        gap: 10px;
        margin-bottom: 12px;
      }
      #${OVERLAY_ID} .urd-row {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding-bottom: 10px;
        border-bottom: 1px solid #eee;
      }
      #${OVERLAY_ID} .urd-row:last-child {
        border-bottom: 0;
        padding-bottom: 0;
      }
      #${OVERLAY_ID} .urd-row-main {
        display: grid;
        grid-template-columns: 1fr auto 1fr auto;
        gap: 6px;
        align-items: center;
      }
      #${OVERLAY_ID} .urd-row input {
        width: 100%;
        padding: 6px 8px;
        border: 1px solid #aaa;
        background: #fff;
        color: #111;
        font: inherit;
      }
      #${OVERLAY_ID} .urd-row input.urd-extract {
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 12px;
      }
      #${OVERLAY_ID} .urd-row input:disabled {
        background: #f0f0f0;
        color: #888;
        cursor: not-allowed;
      }
      #${OVERLAY_ID} .urd-arrow {
        color: #666;
        font-size: 12px;
        user-select: none;
      }
      #${OVERLAY_ID} .urd-remove,
      #${OVERLAY_ID} .urd-add,
      #${OVERLAY_ID} .urd-save,
      #${OVERLAY_ID} .urd-close {
        padding: 6px 10px;
        border: 1px solid #888;
        background: #f4f4f4;
        color: #111;
        font: inherit;
        cursor: pointer;
      }
      #${OVERLAY_ID} .urd-remove:hover,
      #${OVERLAY_ID} .urd-add:hover,
      #${OVERLAY_ID} .urd-save:hover,
      #${OVERLAY_ID} .urd-close:hover {
        background: #e8e8e8;
      }
      #${OVERLAY_ID} .urd-save {
        background: #111;
        color: #fff;
        border-color: #111;
      }
      #${OVERLAY_ID} .urd-save:hover {
        background: #333;
      }
      #${OVERLAY_ID} .urd-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
        margin-bottom: 10px;
      }
      #${OVERLAY_ID} .urd-error {
        min-height: 1.2em;
        margin: 0 0 8px;
        font-size: 12px;
        color: #a00;
        text-align: left;
      }
      #${OVERLAY_ID} footer {
        border-top: 1px solid #ddd;
        padding-top: 8px;
        font-size: 12px;
        text-align: left;
      }
      #${OVERLAY_ID} footer a {
        color: #06c;
      }
    `

    if (GLOBAL.GM_addStyle) {
      GLOBAL.GM_addStyle(css)
      return
    }

    const style = document.createElement('style')
    style.textContent = css
    ;(document.head || document.documentElement).appendChild(style)
  }

  /**
   * @param {HTMLElement} rowsElement
   * @param {string} [from]
   * @param {string} [to]
   * @param {string} [extract]
   */
  function addRow(rowsElement, from = '', to = '', extract = '') {
    const row = document.createElement('div')
    row.className = 'urd-row'

    const main = document.createElement('div')
    main.className = 'urd-row-main'

    const fromInput = document.createElement('input')
    fromInput.type = 'url'
    fromInput.placeholder = 'https://from.example'
    fromInput.value = from
    fromInput.autocomplete = 'off'
    fromInput.spellcheck = false
    fromInput.dataset.field = 'from'

    const arrow = document.createElement('span')
    arrow.className = 'urd-arrow'
    arrow.textContent = '→'

    const hasExtract = Boolean(extract.trim())

    const toInput = document.createElement('input')
    toInput.type = 'url'
    toInput.placeholder = 'https://to.example'
    toInput.value = hasExtract ? '' : to
    toInput.autocomplete = 'off'
    toInput.spellcheck = false
    toInput.dataset.field = 'to'
    toInput.disabled = hasExtract

    const removeButton = document.createElement('button')
    removeButton.type = 'button'
    removeButton.className = 'urd-remove'
    removeButton.textContent = 'Remove'
    removeButton.addEventListener('click', function onRemoveClick() {
      row.remove()
      if (rowsElement.children.length === 0) addRow(rowsElement)
    })

    const extractInput = document.createElement('input')
    extractInput.type = 'text'
    extractInput.className = 'urd-extract'
    extractInput.placeholder =
      'optional extract regex — capture group 1 = destination URL'
    extractInput.value = extract
    extractInput.autocomplete = 'off'
    extractInput.spellcheck = false
    extractInput.dataset.field = 'extract'
    extractInput.addEventListener('input', function onExtractInput() {
      const extractFilled = Boolean(extractInput.value.trim())
      toInput.disabled = extractFilled
      if (extractFilled) toInput.value = ''
    })

    main.append(fromInput, arrow, toInput, removeButton)
    row.append(main, extractInput)
    rowsElement.appendChild(row)
  }

  function closeSettings() {
    document.getElementById(OVERLAY_ID)?.remove()
  }

  function openSettings() {
    function mount() {
      ensureStyles()

      // Toggle if already open
      const existing = document.getElementById(OVERLAY_ID)
      if (existing) {
        closeSettings()
        return
      }

      const overlay = document.createElement('div')
      overlay.id = OVERLAY_ID
      overlay.setAttribute('role', 'dialog')
      overlay.setAttribute('aria-modal', 'true')
      overlay.setAttribute('aria-label', 'URL Redirector settings')

      const dialog = document.createElement('div')
      dialog.className = 'urd-dialog'
      // backdrop / Escape do not close — only Close button

      const title = document.createElement('h2')
      title.textContent = 'URL Redirector'

      const help = document.createElement('p')
      help.className = 'urd-help'
      help.textContent =
        'Map a source origin to a target origin (path/query/hash kept). Or set an extract regex: on a matching from-origin, capture group 1 must be the full destination URL (to is ignored while extract is set). www and http/https match automatically. Add ?noredirect to skip once.'

      const rows = document.createElement('div')
      rows.className = 'urd-rows'

      for (const rule of getRedirects())
        addRow(rows, rule.from, rule.to ?? '', rule.extract ?? '')
      if (rows.children.length === 0) addRow(rows)

      const error = document.createElement('p')
      error.className = 'urd-error'

      const actions = document.createElement('div')
      actions.className = 'urd-actions'

      const addButton = document.createElement('button')
      addButton.type = 'button'
      addButton.className = 'urd-add'
      addButton.textContent = 'Add redirect'
      addButton.addEventListener('click', () => addRow(rows))

      const saveButton = document.createElement('button')
      saveButton.type = 'button'
      saveButton.className = 'urd-save'
      saveButton.textContent = 'Save'
      saveButton.addEventListener('click', function onSaveClick() {
        error.textContent = ''

        /** @type {Array<RedirectRule>} */
        const next = []
        const rowElements = [...rows.querySelectorAll('.urd-row')]

        for (const row of rowElements) {
          const fromRaw =
            row.querySelector('input[data-field="from"]')?.value ?? ''
          const toRaw = row.querySelector('input[data-field="to"]')?.value ?? ''
          const extractRaw =
            row.querySelector('input[data-field="extract"]')?.value ?? ''

          // Allow fully empty rows (ignored)
          if (!fromRaw.trim() && !toRaw.trim() && !extractRaw.trim()) continue

          const rule = normalizeRedirect({
            from: fromRaw,
            // extract populated → to ignored
            to: extractRaw.trim() ? '' : toRaw,
            extract: extractRaw,
          })
          if (!rule) {
            error.textContent = extractRaw.trim()
              ? 'Extract rules need a valid from origin and a regex with capture group 1 (destination URL). to is ignored.'
              : 'Each redirect needs two different valid origins (e.g. https://a.com → https://b.com), or a from + extract regex.'
            return
          }
          next.push(rule)
        }

        setRedirects(next)
        closeSettings()
      })

      const closeButton = document.createElement('button')
      closeButton.type = 'button'
      closeButton.className = 'urd-close'
      closeButton.textContent = 'Close'
      closeButton.addEventListener('click', closeSettings)

      actions.append(addButton, saveButton, closeButton)

      const footer = document.createElement('footer')
      const issueLink = document.createElement('a')
      issueLink.href = 'https://github.com/o-az/userscripts/issues/new'
      issueLink.target = '_blank'
      issueLink.rel = 'noopener noreferrer'
      issueLink.textContent = 'report an issue'
      footer.appendChild(issueLink)

      dialog.append(title, help, rows, error, actions, footer)
      overlay.appendChild(dialog)
      document.body.appendChild(overlay)

      const firstInput = rows.querySelector('input')
      if (firstInput instanceof HTMLInputElement) firstInput.focus()
    }

    if (document.body) {
      mount()
      return
    }

    document.addEventListener('DOMContentLoaded', mount, { once: true })
  }

  if (typeof GLOBAL.GM_registerMenuCommand === 'function')
    GLOBAL.GM_registerMenuCommand('Settings', openSettings)
})()
