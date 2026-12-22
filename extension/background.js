// Opens the how-to page once, right after a new install (not on updates).
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') });
});

// The My career page (career.html) is the options page, so this goes to its tab if it's already open.
const openCareerPage = () => chrome.runtime.openOptionsPage();

chrome.action.onClicked.addListener(openCareerPage);

// Saving My career reads everything, changes it and writes it all back, so two tabs saving at once could undo each other.
// A page opens a "save-career" connection and waits for "go"; closing the connection (or the tab) lets the next one in.
chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'save-career') return;
  let isOpen = true;
  const closed = new Promise(resolve =>
    port.onDisconnect.addListener(() => {
      isOpen = false;
      resolve();
    }),
  );

  navigator.locks.request('save-career', () => {
    if (!isOpen) return;
    port.postMessage('go');
    return closed;
  });
});

chrome.runtime.onMessage.addListener(message => {
  if (message === 'open-career') openCareerPage();
});
