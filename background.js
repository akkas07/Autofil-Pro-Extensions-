// Background Service Worker (Manifest V3) — Autofill Pro v3.1
chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'OPEN_SIDE_PANEL') {
    chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
      try {
        if (tabs[0] && chrome.sidePanel && chrome.sidePanel.open) {
          await chrome.sidePanel.open({ windowId: tabs[0].windowId });
          sendResponse({ ok: true });
        } else {
          sendResponse({ ok: false, error: 'Side panel API unavailable' });
        }
      } catch (err) {
        sendResponse({ ok: false, error: err.message });
      }
    });
    return true;
  }

  if (message.type === 'OPEN_VISA_PORTAL') {
    chrome.tabs.create({ url: message.url || 'https://indianvisa-bangladesh.nic.in/visa/Registration' }, () => {
      sendResponse({ ok: true });
    });
    return true;
  }
});
