// ==UserScript==
// @name         Export Claude Chat
// @namespace    https://claude.ai/
// @version      1.5
// @description  Export Claude conversations as TXT, JSON, or printable PDF from a floating in-page menu.
// @author       https://github.com/o-az
// @match        *://claude.ai/*
// @match        *://*.claude.ai/*
// @icon         https://claude.ai/favicon.ico
// @homepageURL  https://github.com/o-az/userscripts
// @source       https://github.com/o-az/userscripts/blob/main/src/export-claude-chat.user.js
// @downloadURL  https://github.com/o-az/userscripts/blob/main/src/export-claude-chat.user.js?raw=true
// @updateURL    https://github.com/o-az/userscripts/blob/main/src/export-claude-chat.user.js?raw=true
// @supportURL   https://github.com/o-az/userscripts/issues
// @tag          claude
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

  const EXPORT_BUTTON_ID = 'export-claude-chat-btn'
  const STYLE_ID = 'export-claude-chat-styles'
  const MENU_ID = 'export-claude-menu'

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
      #${EXPORT_BUTTON_ID} {
        position: fixed;
        bottom: 20px;
        right: 20px;
        z-index: 9999;
        background: #d97757;
        color: white;
        border: none;
        border-radius: 8px;
        padding: 10px 16px;
        font-family: system-ui, -apple-system, sans-serif;
        font-size: 14px;
        font-weight: 500;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 8px;
        box-shadow: 0 4px 12px rgba(217, 119, 87, 0.4);
        transition: all 0.2s ease;
      }
      #${EXPORT_BUTTON_ID}:hover {
        background: #c46a4e;
        transform: translateY(-2px);
        box-shadow: 0 6px 16px rgba(217, 119, 87, 0.5);
      }
      #${EXPORT_BUTTON_ID}:active {
        transform: translateY(0);
      }
      #${EXPORT_BUTTON_ID} svg {
        width: 16px;
        height: 16px;
      }
      .export-claude-menu {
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
      .export-claude-menu.visible {
        display: block;
      }
      .export-claude-menu button {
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
      .export-claude-menu button:hover {
        background: #333;
        color: white;
      }
    `
    document.head.appendChild(styles)
  }

  function createExportMenu() {
    const existing = document.getElementById(MENU_ID)
    if (existing) return existing

    const menu = document.createElement('div')
    Object.assign(menu, {
      id: MENU_ID,
      className: 'export-claude-menu',
    })

    const txtBtn = document.createElement('button')
    txtBtn.textContent = '📄 Export as TXT'
    txtBtn.onclick = () => {
      exportAsText()
      menu.classList.remove('visible')
    }

    const pdfBtn = document.createElement('button')
    pdfBtn.textContent = '📑 Export as PDF'
    pdfBtn.onclick = () => {
      exportAsPDF()
      menu.classList.remove('visible')
    }

    const jsonBtn = document.createElement('button')
    jsonBtn.textContent = '🔧 Export as JSON'
    jsonBtn.onclick = () => {
      exportAsJSON()
      menu.classList.remove('visible')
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

  const USER_MESSAGE_SELECTOR = '[data-testid="user-message"]'
  // claude.ai (late 2025) wraps replies in [data-testid="assistant-message"]; the old
  // `font-claude-response` class now only survives as a CSS variable name, so it is a
  // fallback for older builds only.
  const ASSISTANT_MESSAGE_SELECTOR =
    '[data-testid="assistant-message"], .font-claude-response'
  // Rendered markdown blocks inside a reply. Reading these (instead of the whole
  // message) skips the sr-only "Claude responded:" heading, the collapsed thinking
  // block and the copy/retry action bar.
  const ASSISTANT_TEXT_SELECTOR =
    '[data-perf-reply-text], .standard-markdown, .font-claude-response'
  // Screen-reader headings ("You said: …", "Claude responded: …"), the collapsed
  // thinking/tool status, action bars and icons. None of it is message text.
  const NOISE_SELECTOR = [
    '[data-testid="message-actions"]',
    '[data-testid="user-message-actions"]',
    '[data-cds="TurnStatus"]',
    '[data-cds="Icon"]',
    '[data-find-omitted]',
    '[aria-hidden="true"]',
    '[hidden]',
    '.sr-only',
    'button',
    'svg',
    'style',
    'script',
    'template',
  ].join(', ')
  // Source chips after a cited sentence: `<span data-citations>` holding one
  // `<a href>` per source, labelled with the site name plus an icon-font glyph.
  const CITATIONS_SELECTOR = '[data-citations]'
  // Icon fonts draw glyphs from the Unicode Private Use Area; they are never text.
  const PRIVATE_USE_RE = /[-]/g
  // Marks where citation links start, so tidyMarkdown can merge the space before
  // them with the sentence's own trailing space.
  const CITATION_MARK = '\u0001'

  /** @param {string | null | undefined} text */
  function stripIconGlyphs(text) {
    return (text ?? '').replace(PRIVATE_USE_RE, '')
  }

  /** @param {Element} element */
  function readCitations(element) {
    /** @type {Array<{label: string, href: string}>} */
    const citations = []
    for (const anchor of element.querySelectorAll('a[href]')) {
      const href = /** @type {HTMLAnchorElement} */ (anchor).href
      if (!/^https?:/i.test(href)) continue
      const label =
        stripIconGlyphs(anchor.textContent).replace(/\s+/g, ' ').trim() ||
        new URL(href).hostname
      citations.push({ label, href })
    }
    return citations
  }

  /** @param {string} text */
  function escapeTableCell(text) {
    return text.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ')
  }

  /** @param {string} markdown */
  function tidyMarkdown(markdown) {
    return markdown
      .replace(new RegExp(`[ \\t]*${CITATION_MARK}`, 'g'), ' ')
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  }

  /**
   * Convert rendered message DOM to Markdown by walking its structure. This does not
   * use `innerText`, so it works the same for rows the transcript has scrolled out of
   * view or skipped painting, and it keeps headings, lists, tables, code and links.
   *
   * @param {Node} node
   * @param {{pre: boolean}} [context]
   * @returns {string}
   */
  function toMarkdown(node, context = { pre: false }) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = stripIconGlyphs(node.nodeValue)
      return context.pre ? text : text.replace(/\s+/g, ' ')
    }
    if (
      node.nodeType !== Node.ELEMENT_NODE &&
      node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE
    ) {
      return ''
    }

    const children = () =>
      Array.from(node.childNodes, (child) => toMarkdown(child, context)).join(
        '',
      )
    if (node.nodeType === Node.DOCUMENT_FRAGMENT_NODE) return children()

    const element = /** @type {Element} */ (node)
    if (element.matches(CITATIONS_SELECTOR)) {
      const links = readCitations(element)
        .map(({ label, href }) => `[${label}](${href})`)
        .join(' ')
      return links ? `${CITATION_MARK}${links}` : ''
    }
    if (element.matches(NOISE_SELECTOR)) return ''

    const block = (/** @type {string} */ text) => {
      const trimmed = text.trim()
      return trimmed ? `\n\n${trimmed}\n\n` : ''
    }
    const inline = () =>
      children()
        .replace(/\s*\n\s*/g, ' ')
        .trim()
    const wrap = (/** @type {string} */ marker) => {
      const text = children()
      const trimmed = text.trim()
      if (!trimmed) return text
      // Keep surrounding spaces outside the markers so `**bold**` stays valid.
      const lead = text.match(/^\s*/)?.[0] ?? ''
      const trail = text.match(/\s*$/)?.[0] ?? ''
      return `${lead}${marker}${trimmed}${marker}${trail}`
    }

    const tag = element.tagName.toLowerCase()
    switch (tag) {
      case 'br':
        return '\n'
      case 'hr':
        return '\n\n---\n\n'
      case 'h1':
      case 'h2':
      case 'h3':
      case 'h4':
      case 'h5':
      case 'h6': {
        const text = inline()
        return text ? block(`${'#'.repeat(Number(tag[1]))} ${text}`) : ''
      }
      case 'p':
      case 'div':
      case 'section':
      case 'article':
      case 'figure':
      case 'details':
      case 'summary':
        return block(children())
      case 'strong':
      case 'b':
        return wrap('**')
      case 'em':
      case 'i':
        return wrap('*')
      case 'del':
      case 's':
        return wrap('~~')
      case 'code': {
        if (context.pre) return children()
        const text = stripIconGlyphs(element.textContent)
        if (!text.trim()) return ''
        const fence = text.includes('`') ? '``' : '`'
        return `${fence}${text}${fence}`
      }
      case 'pre': {
        const code = element.querySelector('code') ?? element
        const text = stripIconGlyphs(code.textContent).replace(/\n+$/, '')
        const language =
          /(?:^|\s)language-([\w+#.-]+)/.exec(code.className)?.[1] ?? ''
        const longestRun = Math.max(
          2,
          ...Array.from(text.matchAll(/`+/g), (match) => match[0].length),
        )
        const fence = '`'.repeat(longestRun + 1)
        return `\n\n${fence}${language}\n${text}\n${fence}\n\n`
      }
      case 'a': {
        const text = inline()
        const href = /** @type {HTMLAnchorElement} */ (element).href
        if (!href || !/^(https?|mailto):/i.test(href)) return text
        if (!text || text === href || `${text}/` === href) return href
        return `[${text}](${href})`
      }
      case 'img': {
        const src = /** @type {HTMLImageElement} */ (element).src
        if (!/^https?:/i.test(src)) return ''
        return `![${element.getAttribute('alt') ?? ''}](${src})`
      }
      case 'blockquote': {
        const text = tidyMarkdown(children())
        return text ? block(text.replace(/^/gm, '> ')) : ''
      }
      case 'ul':
      case 'ol': {
        const ordered = tag === 'ol'
        let index = Number(element.getAttribute('start')) || 1
        const items = []
        for (const item of element.children) {
          if (item.tagName !== 'LI') continue
          const marker = ordered ? `${index++}. ` : '- '
          const text = tidyMarkdown(toMarkdown(item, context))
          // Indent continuation lines (nested lists, extra paragraphs) under the marker.
          items.push(
            marker + text.replace(/\n/g, `\n${' '.repeat(marker.length)}`),
          )
        }
        return items.length > 0 ? block(items.join('\n')) : ''
      }
      case 'li':
        return children()
      case 'table': {
        const rows = Array.from(
          /** @type {HTMLTableElement} */ (element).rows,
          (row) =>
            Array.from(row.cells, (cell) =>
              escapeTableCell(tidyMarkdown(toMarkdown(cell, context))),
            ),
        ).filter((cells) => cells.length > 0)
        const [header, ...body] = rows
        if (!header) return ''
        const width = Math.max(...rows.map((cells) => cells.length))
        const line = (/** @type {string[]} */ cells) =>
          `| ${Array.from({ length: width }, (_, i) => cells[i] ?? '').join(' | ')} |`
        return block(
          [
            line(header),
            line(Array.from({ length: width }, () => '---')),
            ...body.map(line),
          ].join('\n'),
        )
      }
      default:
        return children()
    }
  }

  const SAFE_TAGS = new Set([
    'p',
    'br',
    'hr',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'ul',
    'ol',
    'li',
    'a',
    'strong',
    'b',
    'em',
    'i',
    'del',
    's',
    'sub',
    'sup',
    'code',
    'pre',
    'blockquote',
    'table',
    'thead',
    'tbody',
    'tfoot',
    'tr',
    'th',
    'td',
  ])

  /**
   * Copy message DOM into the print document, keeping only formatting tags and
   * http(s) links; claude.ai's classes, scripts and widgets are dropped.
   *
   * @param {Node} source
   * @param {Node} target
   */
  function appendSafeHtml(source, target) {
    const doc = /** @type {Document} */ (target.ownerDocument)
    for (const child of source.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        target.appendChild(doc.createTextNode(stripIconGlyphs(child.nodeValue)))
        continue
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue

      const element = /** @type {Element} */ (child)
      if (element.matches(CITATIONS_SELECTOR)) {
        for (const { label, href } of readCitations(element)) {
          const link = doc.createElement('a')
          Object.assign(link, {
            href,
            className: 'citation',
            textContent: label,
          })
          target.appendChild(doc.createTextNode(' '))
          target.appendChild(link)
        }
        continue
      }
      if (element.matches(NOISE_SELECTOR)) continue

      const tag = element.tagName.toLowerCase()
      if (!SAFE_TAGS.has(tag)) {
        appendSafeHtml(element, target)
        continue
      }
      const copy = doc.createElement(tag)
      if (tag === 'a') {
        const href = /** @type {HTMLAnchorElement} */ (element).href
        if (/^(https?|mailto):/i.test(href)) copy.setAttribute('href', href)
      }
      if (tag === 'ol' && element.hasAttribute('start')) {
        copy.setAttribute('start', element.getAttribute('start') ?? '1')
      }
      appendSafeHtml(element, copy)
      target.appendChild(copy)
    }
  }

  /** @param {Element[]} blocks */
  function toSafeHtml(blocks) {
    const container = document.implementation
      .createHTMLDocument('')
      .createElement('div')
    for (const block of blocks) {
      const wrapper = container.ownerDocument.createElement('div')
      appendSafeHtml(block, wrapper)
      container.appendChild(wrapper)
    }
    return container.innerHTML
  }

  /**
   * The parts of a message that hold its text. For replies these are the rendered
   * markdown blocks, which leaves out the thinking/tool status between them.
   *
   * @param {'You' | 'Claude'} role
   * @param {Element} messageElement
   * @returns {Element[]}
   */
  function getContentBlocks(role, messageElement) {
    if (role === 'You') return [messageElement]
    const blocks = Array.from(
      messageElement.querySelectorAll(ASSISTANT_TEXT_SELECTOR),
    ).filter(
      (block) =>
        // Skip nested matches so the same text is not collected twice
        !block.parentElement?.closest(ASSISTANT_TEXT_SELECTOR) &&
        !block.closest(NOISE_SELECTOR),
    )
    // No markdown blocks (older layout): use the whole message.
    return blocks.length > 0 ? blocks : [messageElement]
  }

  /**
   * @param {Element} element
   * @returns {{role: 'You' | 'Claude', element: Element} | null}
   */
  function classifyMessage(element) {
    if (element.matches(USER_MESSAGE_SELECTOR)) {
      return { role: 'You', element }
    }
    if (element.matches(ASSISTANT_MESSAGE_SELECTOR)) {
      return { role: 'Claude', element }
    }
    const user = element.querySelector(USER_MESSAGE_SELECTOR)
    if (user) return { role: 'You', element: user }
    const assistant = element.querySelector(ASSISTANT_MESSAGE_SELECTOR)
    if (assistant) return { role: 'Claude', element: assistant }
    return null
  }

  /**
   * When the message was sent, from the row's `<time datetime>`, if it shows one.
   *
   * @param {Element} element
   */
  function readTimestamp(element) {
    const row =
      element.closest('[data-testid="transcript-row"]') ?? element.parentElement
    const datetime = row
      ?.querySelector('time[datetime]')
      ?.getAttribute('datetime')
    if (!datetime) return null
    const date = new Date(datetime)
    return Number.isNaN(date.getTime()) ? null : date.toISOString()
  }

  function findMessageElements() {
    // Preferred: transcript rows keep user and assistant turns in display order.
    const rows = document.querySelectorAll('[data-testid="transcript-row"]')
    if (rows.length > 0)
      return { elements: Array.from(rows), isTranscript: true }

    // Fallback: collect both kinds of message and sort them by document position.
    const elements = Array.from(
      document.querySelectorAll(
        `${USER_MESSAGE_SELECTOR}, ${ASSISTANT_MESSAGE_SELECTOR}`,
      ),
    )
    const sorted = elements
      .filter(
        (element) =>
          !element.parentElement?.closest(
            `${USER_MESSAGE_SELECTOR}, ${ASSISTANT_MESSAGE_SELECTOR}`,
          ),
      )
      .sort((a, b) =>
        a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
          ? -1
          : 1,
      )
    return { elements: sorted, isTranscript: false }
  }

  /**
   * @typedef {{role: 'You' | 'Claude', content: string, timestamp: string | null}} ChatMessage
   * @typedef {{title: string, url: string, exportedAt: string, messages: ChatMessage[]}} ChatData
   */

  /**
   * @param {{withHtml?: boolean}} [options]
   * @returns {{data: ChatData, html: string[]}}
   *   `html` holds each message as sanitized HTML, index-aligned with `data.messages`.
   */
  function extractChatContent({ withHtml = false } = {}) {
    /** @type {ChatMessage[]} */
    const messages = []
    /** @type {string[]} */
    const html = []
    const seen = new Set()
    const { elements, isTranscript } = findMessageElements()

    for (const element of elements) {
      const message = classifyMessage(element)
      if (!message) continue

      const blocks = getContentBlocks(message.role, message.element)
      const content = tidyMarkdown(
        blocks.map((block) => toMarkdown(block)).join('\n\n'),
      )
      if (!content) continue

      // Transcript rows are one per turn, so identical turns ("continue") are real
      // repeats. The fallback query can match the same message twice.
      if (!isTranscript) {
        const key = `${message.role}\u0000${content}`
        if (seen.has(key)) continue
        seen.add(key)
      }

      messages.push({
        role: message.role,
        content,
        timestamp: readTimestamp(message.element),
      })
      if (withHtml) html.push(toSafeHtml(blocks))
    }

    const data = {
      title:
        document.title.replace(/\s+-\s+Claude$/, '').trim() || 'Claude Chat',
      url: window.location.href,
      exportedAt: new Date().toISOString(),
      messages,
    }
    return { data, html }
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

  function exportAsText() {
    const { data } = extractChatContent()
    const text = formatAsText(data)
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const fileBaseName = getExportFileBaseName(data.title)

    const a = document.createElement('a')
    Object.assign(a, {
      href: url,
      download: `${fileBaseName}.txt`,
    })
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  function exportAsJSON() {
    const { data } = extractChatContent()
    const json = JSON.stringify(data, null, 2)
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const fileBaseName = getExportFileBaseName(data.title)

    const a = document.createElement('a')
    Object.assign(a, {
      href: url,
      download: `${fileBaseName}.json`,
    })
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  /** @param {string} title */
  function getExportFileBaseName(title) {
    try {
      const normalizedTitle = title
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-_]/g, '')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')

      if (!normalizedTitle) {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
        return `claude-chat-${timestamp}`
      }

      return normalizedTitle.startsWith('claude-')
        ? normalizedTitle
        : `claude-${normalizedTitle}`
    } catch {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
      return `claude-chat-${timestamp}`
    }
  }

  function exportAsPDF() {
    const { data, html } = extractChatContent({ withHtml: true })
    const fileBaseName = getExportFileBaseName(data.title)

    // Create a printable window
    const printWindow = window.open('', '_blank')
    if (!printWindow) {
      alert('Please allow popups to export as PDF')
      return
    }

    printWindow.document.write(/* html */ `
      <!DOCTYPE html>
      <html>
      <head>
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
            border-bottom: 2px solid #d97757;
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
            background: #f8f8f8;
            border-radius: 8px;
            border-left: 4px solid #d97757;
          }
          .message.user {
            border-left-color: #4a90d9;
            background: #f0f7ff;
          }
          .role {
            font-weight: 600;
            color: #d97757;
            margin-bottom: 8px;
            font-size: 14px;
            text-transform: uppercase;
          }
          .message.user .role {
            color: #4a90d9;
          }
          .content > div > :first-child { margin-top: 0; }
          .content > div > :last-child { margin-bottom: 0; }
          .content > div + div { margin-top: 1em; }
          .content h1, .content h2, .content h3,
          .content h4, .content h5, .content h6 {
            border: none;
            line-height: 1.3;
            margin: 1.2em 0 0.5em;
            padding: 0;
          }
          .content h1 { font-size: 1.5em; }
          .content h2 { font-size: 1.3em; }
          .content h3 { font-size: 1.15em; }
          .content h4, .content h5, .content h6 { font-size: 1em; }
          .content a { color: #2a6fb8; word-break: break-word; }
          .content a.citation {
            display: inline-block;
            padding: 0 6px;
            border: 1px solid #ddd;
            border-radius: 9px;
            font-size: 11px;
            line-height: 16px;
            color: #666;
            text-decoration: none;
            vertical-align: 1px;
          }
          .content code {
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: 0.9em;
            background: #ececec;
            border-radius: 4px;
            padding: 1px 4px;
          }
          .content pre {
            white-space: pre-wrap;
            word-break: break-word;
            background: #ececec;
            border-radius: 6px;
            padding: 10px 12px;
          }
          .content pre code { background: none; padding: 0; }
          .content blockquote {
            margin: 0.8em 0;
            padding-left: 12px;
            border-left: 3px solid #ccc;
            color: #555;
          }
          .content table {
            border-collapse: collapse;
            margin: 0.8em 0;
            font-size: 0.9em;
          }
          .content th, .content td {
            border: 1px solid #ccc;
            padding: 4px 8px;
            text-align: left;
            vertical-align: top;
          }
          .content th { background: #ececec; }
          .message { break-inside: auto; }
          .content pre, .content tr, .content blockquote { break-inside: avoid; }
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
          background: #d97757;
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
            (msg, index) => /* html */ `
          <div class="message ${msg.role === 'You' ? 'user' : ''}">
            <div class="role">${escapeHtml(msg.role)}</div>
            <div class="content">${html[index]}</div>
          </div>
        `,
          )
          .join('')}
      </body>
      </html>
    `)
    printWindow.document.close()
  }

  // Initialize
  function init() {
    // Wait for the conversation to load
    const checkInterval = setInterval(() => {
      // Look for conversation container or messages
      const hasConversation =
        document.querySelector('[data-testid="user-message"]') ||
        document.querySelector('.font-claude-response') ||
        document.querySelector('[data-is-streaming]') ||
        (document.querySelector('main')?.querySelectorAll('div')?.length ?? 0) >
          5

      if (hasConversation || document.querySelector('main')) {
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
