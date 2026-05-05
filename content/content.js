/**
 * content.js — PDF Page Selector Extension
 *
 * Runs on every page. Two responsibilities:
 *  1. Detect whether the current page is a PDF (FR-1)
 *  2. Proxy PDF bytes back to the popup (popup cannot fetch cross-origin URLs directly)
 */
(function () {
  'use strict';

  function isPDFPage() {
    if (document.contentType === 'application/pdf') return true;
    const url = window.location.href.toLowerCase();
    return url.endsWith('.pdf') || url.includes('.pdf?') || url.includes('.pdf#');
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    switch (message.type) {

      case 'CHECK_PDF':
        sendResponse({ isPDF: isPDFPage(), url: window.location.href });
        break;

      case 'GET_PDF_BYTES':
        // Fetch runs in the page context which has the same-origin cookie/auth access.
        // The extension's host_permissions also allow cross-origin fetches here.
        fetch(window.location.href)
          .then(res => {
            if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
            return res.arrayBuffer();
          })
          .then(buffer => {
            // Convert to plain Array so it survives the message channel serialization.
            sendResponse({ success: true, bytes: Array.from(new Uint8Array(buffer)) });
          })
          .catch(err => {
            sendResponse({ success: false, error: err.message });
          });
        return true; // Keep message channel open for the async response.
    }
  });
})();
