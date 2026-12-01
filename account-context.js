(() => {
  'use strict';

  const api = globalThis.browser ?? globalThis.chrome;
  const origin = 'https://hamlog.online';

  function isHamlogTab(tab) {
    if (typeof tab?.id !== 'number' || !tab.url) return false;
    const url = new URL(tab.url);
    return url.origin === origin && !url.username && !url.password;
  }

  async function activeTab() {
    const [tab] = await api.tabs.query({active: true, currentWindow: true});
    return isHamlogTab(tab) ? tab : null;
  }

  async function openTab() {
    // The browser only exposes URLs for tabs this extension is allowed to inspect.
    const tabs = await api.tabs.query({currentWindow: true});
    return tabs.filter(isHamlogTab).sort((a, b) =>
      Number(b.active) - Number(a.active) || (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0] ?? null;
  }

  async function read(tab) {
    const target = {tabId: tab.id};
    await api.scripting.executeScript({target, files: ['callsign.js', 'certificate-format.js', 'site-adapter.js']});
    const [reply] = await api.scripting.executeScript({
      target,
      func: async () => {
        try {
          return await globalThis.hamlogSite.readAccount(AbortSignal.timeout(26_000));
        } catch (error) {
          return {error: error?.userMessage || 'Не удалось прочитать кабинет HAMLOG.'};
        }
      }
    });
    if (typeof reply?.result?.signedIn !== 'boolean') {
      const error = new Error('HAMLOG account unavailable');
      error.userMessage = reply?.result?.error;
      throw error;
    }
    return reply.result;
  }

  globalThis.hamlogAccountContext = Object.freeze({
    accountUrl: origin + '/account/', callsignsUrl: origin + '/account/calls.php', activeTab, openTab, read
  });
})();
