// Opens the how-to page once, right after a new install (not on updates).
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') });
});

// The My career page (career.html) is the options page, so this goes to its tab if it's already open.
const openCareerPage = () => chrome.runtime.openOptionsPage();

chrome.action.onClicked.addListener(openCareerPage);

chrome.runtime.onMessage.addListener(message => {
  if (message === 'open-career') openCareerPage();
});
