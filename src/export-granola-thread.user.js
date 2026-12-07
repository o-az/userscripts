// ==UserScript==
// @name         Export
// @namespace    https://granola.ai
// @version      1.0
// @description  Export Granola conversations as TXT, JSON, or printable PDF from a floating in-page menu.
// @author       https://github.com/o-az
// @match        *://granola.ai/*
// @match        *://*.granola.ai/*
// @icon         https://granola.ai/favicon.ico
// @homepageURL  https://github.com/o-az/userscripts
// @source       https://github.com/o-az/userscripts/blob/main/src/export-granola-thread.user.js
// @downloadURL  https://github.com/o-az/userscripts/blob/main/src/export-granola-thread.user.js?raw=true
// @updateURL    https://github.com/o-az/userscripts/blob/main/src/export-granola-thread.user.js?raw=true
// @supportURL   https://github.com/o-az/userscripts/issues
// @tag          granola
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

  observer.observe(document.body, { childList: true, subtree: true })
})()
