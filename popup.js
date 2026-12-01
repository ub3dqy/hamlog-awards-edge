"use strict";

const extensionApi = globalThis.browser ?? globalThis.chrome;
const scanButton = document.getElementById("scan");
const claimButton = document.getElementById("claim");
const skipIssued = document.getElementById("skip-issued");
const downloadButton = document.getElementById("download");
const settingsLink = document.getElementById("settings");
const callsignLine = document.getElementById("callsign");
const statusLine = document.getElementById("status");
const accountLogin = document.getElementById("account-login");
const updateNotice = document.getElementById("update-notice");
const updateLink = document.getElementById("update-link");
const updates = globalThis.hamlogUpdates;
const issued = globalThis.hamlogIssuedProgress;
const accountContext = globalThis.hamlogAccountContext;
const { get: getFormat } = globalThis.hamlogCertificateFormat;
let launchPending = false;
let currentTab;

function setButtonsEnabled(enabled) {
  scanButton.disabled = !enabled;
  claimButton.disabled = !enabled;
  skipIssued.disabled = !enabled;
  downloadButton.disabled = !enabled;
}

async function getContext() {
  const [preferences, tab] = await Promise.all([
    extensionApi.storage.local.get(["callsign", "certificateFormat"]), accountContext.activeTab()
  ]);
  const account = tab ? await accountContext.read(tab) : null;
  const callsign = account?.callsign || globalThis.hamlogCallsign.normalize(preferences.callsign);
  return { callsign, tab, account, format: getFormat(preferences.certificateFormat) };
}

function showContext({callsign, tab, account, format}) {
  const ready = Boolean(account?.signedIn && callsign);
  callsignLine.textContent = ready ? `${callsign} · ${format.label}` : format.label;
  accountLogin.hidden = ready;
  accountLogin.href = account?.signedIn ? accountContext.callsignsUrl : accountContext.accountUrl;
  accountLogin.textContent = account?.signedIn ? "Мои позывные на HAMLOG" : "Открыть кабинет HAMLOG";
  setButtonsEnabled(ready);
  if (!tab) {
    statusLine.textContent = "Откройте HAMLOG и войдите в свой кабинет.";
  } else if (!account?.signedIn) {
    statusLine.textContent = "Войдите на HAMLOG. Расширение само подставит позывной.";
  } else if (!callsign) {
    statusLine.textContent = "Выберите текущий позывной в HAMLOG или укажите его в настройках.";
  } else {
    statusLine.textContent = "Ход работы появится на странице HAMLOG.";
  }
}

async function initialize() {
  try {
    const context = await getContext();
    currentTab = context.tab;
    showContext(context);
  } catch (error) {
    statusLine.textContent = error?.userMessage || "Не удалось проверить кабинет. Обновите вкладку HAMLOG и попробуйте ещё раз.";
  }
}

async function launch(mode) {
  if (launchPending) return;
  launchPending = true;
  setButtonsEnabled(false);
  statusLine.textContent = "Открываю панель на странице HAMLOG…";

  let canRetry = false;
  try {
    const durable = mode === "download" && !currentTab?.incognito;
    if (durable && !await extensionApi.permissions.request(issued.access).catch(() => false)) {
      statusLine.textContent = "Разрешите доступ к HAMLOG и загрузкам, чтобы расширение могло сохранять прогресс.";
      setButtonsEnabled(true);
      return;
    }
    const context = await getContext();
    const { callsign, tab, account, format } = context;
    if (!callsign || !tab || !account?.signedIn) {
      showContext(context);
      return;
    }
    canRetry = true;
    currentTab = tab;
    callsignLine.textContent = `${callsign} · ${format.label}`;
    if (durable && !tab.incognito) {
      await issued.send("launch", {tabId: tab.id, callsign, format: format.id});
      window.close();
      return;
    }

    const target = { tabId: tab.id };
    await extensionApi.scripting.executeScript({
      target,
      files: ["certificate-archive.js", "issued-progress.js", "runner.js"]
    });
    const [{ result }] = await extensionApi.scripting.executeScript({
      target,
      args: [mode, callsign, skipIssued.checked, format.id],
      func: (operation, selectedCallsign, skipIssued, format) => {
        if (typeof globalThis.hamlogAwards?.run !== "function") return false;
        return globalThis.hamlogAwards.run(operation, selectedCallsign, undefined, undefined, {skipIssued, format})?.ok === true;
      }
    });

    if (!result) throw new Error("HAMLOG panel unavailable");
    window.close();
  } catch (error) {
    setButtonsEnabled(canRetry);
    statusLine.textContent = error?.userMessage ||
      "Не удалось запустить помощник. Обновите вкладку HAMLOG и попробуйте ещё раз.";
  } finally {
    launchPending = false;
  }
}

async function openSettings(event) {
  event.preventDefault();
  try {
    await extensionApi.runtime.openOptionsPage();
  } catch {
    statusLine.textContent = "Не удалось открыть настройки расширения.";
  }
}

function showUpdate(state) {
  const release = updates.view(state);
  updateNotice.hidden = !(release.available && release.download);
  if (!updateNotice.hidden) updateLink.textContent = `Доступна версия ${release.version}`;
}

document.getElementById("developer-link").href = updates.developer;
document.getElementById("project-link").href = updates.project;
settingsLink.addEventListener("click", openSettings);
updateLink.addEventListener("click", openSettings);
scanButton.addEventListener("click", () => void launch("scan"));
claimButton.addEventListener("click", () => void launch("claim"));
downloadButton.addEventListener("click", () => void launch("download"));
extensionApi.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && updates.cacheKey in changes) showUpdate(changes[updates.cacheKey].newValue);
});
void extensionApi.storage.local.get(updates.cacheKey).then(data => showUpdate(data[updates.cacheKey]), () => {});
void initialize();
