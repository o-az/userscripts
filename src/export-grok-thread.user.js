// ==UserScript==
// @name         Export Grok Thread
// @namespace    https://grok.com/
// @version      1.1
// @description  Export Grok conversations as TXT, JSON, or printable PDF from a floating in-page menu.
// @author       https://github.com/o-az
// @match        *://grok.com/*
// @match        *://*.grok.com/*
// @icon         https://grok.com/favicon.ico
// @homepageURL  https://github.com/o-az/userscripts
// @source       https://github.com/o-az/userscripts/blob/main/src/export-grok-thread.user.js
// @downloadURL  https://github.com/o-az/userscripts/blob/main/src/export-grok-thread.user.js?raw=true
// @updateURL    https://github.com/o-az/userscripts/blob/main/src/export-grok-thread.user.js?raw=true
// @supportURL   https://github.com/o-az/userscripts/issues
// @tag          grok
// @tag          xai
// @tag          export
// @tag          chat
// @tag          pdf
// @tag          json
// @license      MIT
// @grant        none
// @run-at       document-idle
// @noframes
// ==/UserScript==

;(() => {
  'use strict'

  const EXPORT_BUTTON_ID = 'export-grok-thread-btn'
  const STYLE_ID = 'export-grok-thread-styles'
  const MENU_ID = 'export-grok-menu'
  const OPEN_PDF_BUTTON_ID = 'export-grok-open-pdf-btn'

  /** @param {string} str */
  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;')
  }

  function addStyles() {
    if (document.getElementById(STYLE_ID)) return

    const styles = document.createElement('style')
    styles.id = STYLE_ID
    styles.textContent = /* css */ `
      #${EXPORT_BUTTON_ID}, #${OPEN_PDF_BUTTON_ID} {
        position: fixed;
        bottom: 20px;
        right: 20px;
        z-index: 9999;
        background: #f5f5f5;
        color: #0a0a0a;
        border: 1px solid #d4d4d4;
        border-radius: 8px;
        padding: 10px 16px;
        font-family: system-ui, -apple-system, sans-serif;
        font-size: 14px;
        font-weight: 500;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 8px;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
        transition: all 0.2s ease;
      }
      #${OPEN_PDF_BUTTON_ID} {
        bottom: 70px;
      }
      /* Same spot as the menu: step aside while it is open so every row stays clickable */
      #${MENU_ID}.visible ~ #${OPEN_PDF_BUTTON_ID} {
        display: none;
      }
      #${EXPORT_BUTTON_ID}:hover, #${OPEN_PDF_BUTTON_ID}:hover {
        background: #ffffff;
        transform: translateY(-2px);
        box-shadow: 0 6px 16px rgba(0, 0, 0, 0.45);
      }
      #${EXPORT_BUTTON_ID}:active {
        transform: translateY(0);
      }
      #${EXPORT_BUTTON_ID}:disabled {
        opacity: 0.7;
        cursor: progress;
      }
      #${EXPORT_BUTTON_ID} svg {
        width: 16px;
        height: 16px;
      }
      #${MENU_ID} {
        position: fixed;
        bottom: 70px;
        right: 20px;
        background: #1a1a1a;
        border: 1px solid #333;
        border-radius: 8px;
        padding: 8px 0;
        min-width: 140px;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.4);
        z-index: 9998;
        display: none;
      }
      #${MENU_ID}.visible {
        display: block;
      }
      #${MENU_ID} button {
        display: block;
        width: 100%;
        padding: 10px 16px;
        background: transparent;
        border: none;
        color: #e0e0e0;
        font-family: system-ui, -apple-system, sans-serif;
        font-size: 13px;
        text-align: left;
        cursor: pointer;
        transition: background 0.15s;
      }
      #${MENU_ID} button:hover {
        background: #333;
        color: white;
      }
    `
    document.head.appendChild(styles)
  }

  /** @param {() => Promise<void>} exporter */
  async function runExport(exporter) {
    const button = /** @type {HTMLButtonElement | null} */ (
      document.getElementById(EXPORT_BUTTON_ID)
    )
    if (button?.disabled) return
    if (button) button.disabled = true
    try {
      await exporter()
    } catch (error) {
      console.error('[export-grok-thread]', error)
      alert('Export failed. See the console for details.')
    } finally {
      if (button) button.disabled = false
    }
  }

  function createExportMenu() {
    const existing = document.getElementById(MENU_ID)
    if (existing) return existing

    const menu = document.createElement('div')
    menu.id = MENU_ID

    const txtBtn = document.createElement('button')
    txtBtn.textContent = '📄 Export as TXT'
    txtBtn.onclick = () => {
      menu.classList.remove('visible')
      runExport(exportAsText)
    }

    const pdfBtn = document.createElement('button')
    pdfBtn.textContent = '📑 Export as PDF'
    pdfBtn.onclick = () => {
      menu.classList.remove('visible')
      runExport(exportAsPDF)
    }

    const jsonBtn = document.createElement('button')
    jsonBtn.textContent = '🔧 Export as JSON'
    jsonBtn.onclick = () => {
      menu.classList.remove('visible')
      runExport(exportAsJSON)
    }

    menu.appendChild(txtBtn)
    menu.appendChild(pdfBtn)
    menu.appendChild(jsonBtn)
    document.body.appendChild(menu)
    return menu
  }

  function addExportButton() {
    if (document.getElementById(EXPORT_BUTTON_ID)) return

    addStyles()
    const menu = createExportMenu()

    const button = document.createElement('button')
    button.id = EXPORT_BUTTON_ID
    button.innerHTML = /* html */ `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
        <polyline points="7 10 12 15 17 10"/>
        <line x1="12" y1="15" x2="12" y2="3"/>
      </svg>
      Export Chat
    `

    button.onclick = (e) => {
      e.stopPropagation()
      menu.classList.toggle('visible')
    }

    document.body.appendChild(button)
  }

  // Single global click listener to dismiss the menu — registered once
  document.addEventListener('click', (event) => {
    const target = /** @type {Node|null} */ (event.target)
    const button = document.getElementById(EXPORT_BUTTON_ID)
    const menu = document.getElementById(MENU_ID)
    if (button && menu && !button.contains(target) && !menu.contains(target)) {
      menu.classList.remove('visible')
    }
  })

  // grok.com (late 2026) renders the transcript with its "plane" renderer: every turn
  // is an absolutely positioned [data-plane-row="gateway:<id>"] row inside the
  // scroller, wrapping a #response-<id> element that holds one message bubble.
  const SCROLLER_SELECTOR = '[data-testid="chat-transcript-scroller"]'
  const USER_MESSAGE_SELECTOR = '[data-testid="user-message"]'
  const ASSISTANT_MESSAGE_SELECTOR = '[data-testid="assistant-message"]'
  // Reading these (instead of the whole bubble) skips the sr-only "You"/"Grok"
  // heading, the thinking trace slot and the copy/edit/rate action bars.
  const USER_TEXT_SELECTOR = '[data-bubble-text]'
  const ASSISTANT_TEXT_SELECTOR = '[data-response-markdown]'

  /** @typedef {{role: 'You' | 'Grok', content: string}} Message */

  // innerText, not textContent: grok.com's markup has no whitespace between blocks,
  // so textContent runs paragraphs, list items and <br> lines together.
  /** @param {Element} element */
  function readText(element) {
    // Icon-font glyphs (Unicode Private Use Area) are never message text.
    return (
      /** @type {HTMLElement} */ (element).innerText
        ?.replace(/[-]/g, '')
        .trim() ?? ''
    )
  }

  /**
   * @param {Element} bubble
   * @param {string} textSelector
   */
  function readBubbleText(bubble, textSelector) {
    const parts = Array.from(bubble.querySelectorAll(textSelector))
      .filter((block) => !block.parentElement?.closest(textSelector))
      .map(readText)
      .filter(Boolean)
    return parts.join('\n\n')
  }

  /**
   * Messages currently in the DOM, in visual order.
   * @returns {Array<{key: string, message: Message}>}
   */
  function snapshotMessages() {
    const bubbles = Array.from(
      document.querySelectorAll(
        `${USER_MESSAGE_SELECTOR}, ${ASSISTANT_MESSAGE_SELECTOR}`,
      ),
    )
    // Rows are positioned with transforms, so DOM order need not match visual order.
    bubbles.sort(
      (a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top,
    )

    const snapshot = []
    for (const bubble of bubbles) {
      const isUser = bubble.matches(USER_MESSAGE_SELECTOR)
      /** @type {Message} */
      const message = {
        role: isUser ? 'You' : 'Grok',
        content: readBubbleText(
          bubble,
          isUser ? USER_TEXT_SELECTOR : ASSISTANT_TEXT_SELECTOR,
        ),
      }
      if (!message.content) message.content = readText(bubble)
      if (!message.content) continue

      const id =
        bubble.closest('[id^="response-"]')?.id ??
        bubble.closest('[data-plane-row]')?.getAttribute('data-plane-row')
      snapshot.push({
        key: id ?? `${message.role}\u0000${message.content}`,
        message,
      })
    }
    return snapshot
  }

  /**
   * Merges a snapshot into the ordered result: new messages go right after the
   * message that preceded them on screen.
   * @param {Array<{key: string, message: Message}>} ordered
   * @param {Array<{key: string, message: Message}>} snapshot
   */
  function mergeSnapshot(ordered, snapshot) {
    let insertAt = 0
    for (const entry of snapshot) {
      const index = ordered.findIndex((known) => known.key === entry.key)
      if (index === -1) {
        ordered.splice(insertAt, 0, entry)
        insertAt += 1
      } else {
        ordered[index] = entry
        insertAt = index + 1
      }
    }
  }

  // A timer rather than requestAnimationFrame, which never fires while the tab is in
  // the background and would stall the export.
  const waitForRender = () => new Promise((resolve) => setTimeout(resolve, 150))

  /**
   * The transcript is virtualized, so long threads only mount the rows near the
   * viewport. Scroll it from top to bottom to collect every message, then put the
   * scroll position back.
   * @returns {Promise<Message[]>}
   */
  async function collectMessages() {
    /** @type {Array<{key: string, message: Message}>} */
    const ordered = []
    const scroller = document.querySelector(SCROLLER_SELECTOR)

    if (!scroller || scroller.scrollHeight <= scroller.clientHeight + 1) {
      mergeSnapshot(ordered, snapshotMessages())
      return ordered.map((entry) => entry.message)
    }

    const originalScrollTop = scroller.scrollTop
    try {
      let position = 0
      for (;;) {
        scroller.scrollTop = position
        await waitForRender()
        mergeSnapshot(ordered, snapshotMessages())
        // Re-read every pass: row heights are measured lazily and can grow.
        const maxScrollTop = scroller.scrollHeight - scroller.clientHeight
        if (position >= maxScrollTop) break
        position = Math.min(
          position + Math.max(scroller.clientHeight * 0.7, 200),
          maxScrollTop,
        )
      }
    } finally {
      scroller.scrollTop = originalScrollTop
    }
    return ordered.map((entry) => entry.message)
  }

  function getTitle() {
    const sidebarTitle = document.querySelector(
      '[data-testid="conversation-title"]',
    )
    const title =
      (sidebarTitle && readText(sidebarTitle)) ||
      document.title.replace(/\s+-\s+Grok$/, '').trim()
    return title || 'Grok Chat'
  }

  /** @typedef {{title: string, url: string, exportedAt: string, messages: Message[]}} ChatData */

  /** @returns {Promise<ChatData | null>} null (after telling the user) when there is nothing to export */
  async function extractChatContent() {
    const messages = await collectMessages()
    if (messages.length === 0) {
      alert('No messages found. Open a Grok conversation and try again.')
      return null
    }
    return {
      title: getTitle(),
      url: window.location.href,
      exportedAt: new Date().toISOString(),
      messages,
    }
  }

  /** @param {ChatData} data */
  function formatAsText(data) {
    let output = `${data.title}\n`
    output += `${'='.repeat(data.title.length)}\n\n`
    output += `URL: ${data.url}\n`
    output += `Exported: ${new Date(data.exportedAt).toLocaleString()}\n\n`
    output += `${'-'.repeat(50)}\n\n`

    for (const msg of data.messages) {
      output += `[${msg.role}]\n`
      output += `${msg.content}\n\n`
    }

    return output
  }

  /**
   * @param {string} content
   * @param {string} type
   * @param {string} fileName
   */
  function download(content, type, fileName) {
    const blob = new Blob([content], { type })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    Object.assign(a, { href: url, download: fileName })
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  async function exportAsText() {
    const data = await extractChatContent()
    if (!data) return
    download(
      formatAsText(data),
      'text/plain;charset=utf-8',
      `${getExportFileBaseName(data.title)}.txt`,
    )
  }

  async function exportAsJSON() {
    const data = await extractChatContent()
    if (!data) return
    download(
      JSON.stringify(data, null, 2),
      'application/json;charset=utf-8',
      `${getExportFileBaseName(data.title)}.json`,
    )
  }

  /** @param {string} title */
  function getExportFileBaseName(title) {
    const normalizedTitle = title
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-_]/g, '')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')

    if (!normalizedTitle) {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
      return `grok-chat-${timestamp}`
    }

    return normalizedTitle.startsWith('grok-')
      ? normalizedTitle
      : `grok-${normalizedTitle}`
  }

  async function exportAsPDF() {
    // Collect before opening the print window: once it takes focus this tab is in
    // the background and the virtualized transcript stops rendering rows.
    const data = await extractChatContent()
    if (!data) return
    const html = buildPrintHtml(data)

    // A long scan can outlast the click's popup permission (transient user
    // activation), so a blocked window gets a fresh click from an in-page button.
    if (!openPrintWindow(html)) showOpenPdfButton(html)
  }

  /** @param {string} html */
  function openPrintWindow(html) {
    const printWindow = window.open('', '_blank')
    if (!printWindow) return false
    printWindow.document.write(html)
    printWindow.document.close()
    return true
  }

  /** @param {string} html */
  function showOpenPdfButton(html) {
    document.getElementById(OPEN_PDF_BUTTON_ID)?.remove()

    const button = document.createElement('button')
    button.id = OPEN_PDF_BUTTON_ID
    button.textContent = '📑 Open PDF'
    button.onclick = () => {
      if (!openPrintWindow(html)) {
        alert('Please allow popups to export as PDF')
        return
      }
      button.remove()
    }
    document.body.appendChild(button)
  }

  /** @param {ChatData} data */
  function buildPrintHtml(data) {
    const fileBaseName = getExportFileBaseName(data.title)
    return /* html */ `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>${escapeHtml(fileBaseName)}</title>
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            line-height: 1.6;
            max-width: 800px;
            margin: 40px auto;
            padding: 20px;
            color: #333;
          }
          h1 {
            border-bottom: 2px solid #111;
            padding-bottom: 10px;
            margin-bottom: 20px;
          }
          .meta {
            color: #666;
            font-size: 14px;
            margin-bottom: 30px;
          }
          .message {
            margin: 20px 0;
            padding: 15px;
            background: #f6f6f6;
            border-radius: 8px;
            border-left: 4px solid #111;
          }
          .message.user {
            border-left-color: #4a90d9;
            background: #f0f7ff;
          }
          .role {
            font-weight: 600;
            color: #111;
            margin-bottom: 8px;
            font-size: 14px;
            text-transform: uppercase;
          }
          .message.user .role {
            color: #4a90d9;
          }
          .content {
            white-space: pre-wrap;
          }
          @media print {
            body { margin: 0; }
            .no-print { display: none; }
          }
        </style>
      </head>
      <body>
        <button class="no-print" onclick="window.print()" style="
          position: fixed;
          top: 20px;
          right: 20px;
          padding: 10px 20px;
          background: #111;
          color: white;
          border: none;
          border-radius: 6px;
          cursor: pointer;
          font-size: 14px;
        ">Print / Save as PDF</button>
        <h1>${escapeHtml(data.title)}</h1>
        <div class="meta">
          <strong>URL:</strong> ${escapeHtml(data.url)}<br>
          <strong>Exported:</strong> ${new Date(data.exportedAt).toLocaleString()}
        </div>
        <hr>
        ${data.messages
          .map(
            (msg) => /* html */ `
          <div class="message ${msg.role === 'You' ? 'user' : ''}">
            <div class="role">${escapeHtml(msg.role)}</div>
            <div class="content">${escapeHtml(msg.content)}</div>
          </div>
        `,
          )
          .join('')}
      </body>
      </html>
    `
  }

  // Initialize
  function init() {
    // Wait for the app shell to load
    const checkInterval = setInterval(() => {
      if (
        document.querySelector(SCROLLER_SELECTOR) ||
        document.querySelector('main')
      ) {
        clearInterval(checkInterval)
        addExportButton()
      }
    }, 1_000)

    // Stop checking after 30 seconds
    setTimeout(() => clearInterval(checkInterval), 30_000)
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init)
  } else {
    init()
  }

  // Re-add button if removed by page navigation (SPA)
  const observer = new MutationObserver(() => {
    if (!document.getElementById(EXPORT_BUTTON_ID)) {
      addExportButton()
    }
  })
  observer.observe(document.body, { childList: true, subtree: true })
})()
