// An action grants access to this tab. The panel never follows normal browsing.
chrome.action.onClicked.addListener(tab => {
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
  chrome.storage.session.set({
    ['read:' + tab.windowId]: { tabId: tab.id, at: Date.now() }
  });
});
