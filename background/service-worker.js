/**
 * service-worker.js — PDF Page Selector Extension
 *
 * Minimal MV3 service worker. Holds no persistent state (MV3 workers are ephemeral).
 * Logs installation and acts as a passive message relay if needed in future versions.
 */
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') {
    console.log('[PDF Page Selector] Installed successfully.');
  } else if (reason === 'update') {
    console.log('[PDF Page Selector] Updated to', chrome.runtime.getManifest().version);
  }
});
