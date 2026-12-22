// Opens the how-to page once, right after a new install (not on updates).
chrome.runtime.onInstalled.addListener(({reason}) => {
  if (reason === 'install') chrome.tabs.create({url: chrome.runtime.getURL('welcome.html')});
});
