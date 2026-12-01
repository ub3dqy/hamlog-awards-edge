"use strict";

const extensionApi = globalThis.browser ?? globalThis.chrome;
const form = document.querySelector("form");
const callsignInput = document.getElementById("callsign");
const manualCallsign = document.getElementById("manual-callsign");
const accountStatus = document.getElementById("account-status");
const accountLink = document.getElementById("account-link");
const formatInput = document.getElementById("certificate-format");
const saveButton = document.getElementById("save");
const statusLine = document.getElementById("save-status");
const updateButton = document.getElementById("check-updates");
const updateStatus = document.getElementById("update-status");
const downloadLink = document.getElementById("download-update");
const releaseLink = document.getElementById("release-link");
const updateHelp = document.getElementById("update-help");
const updates = globalThis.hamlogUpdates;
const accountContext = globalThis.hamlogAccountContext;
const { get: getFormat } = globalThis.hamlogCertificateFormat;
let accountRequest = 0;

async function showAccount() {
  const attempt = ++accountRequest;
  let tab;
  let account;
  try {
    tab = await accountContext.openTab();
    if (tab) account = await accountContext.read(tab);
  } catch {
    // The toolbar on a HAMLOG tab can grant access after its temporary permission expires.
  }
  if (attempt !== accountRequest) return;
  const detected = account?.callsign;
  manualCallsign.hidden = Boolean(detected);
  callsignInput.disabled = Boolean(detected);
  accountLink.hidden = Boolean(detected);
  accountLink.href = account?.signedIn ? accountContext.callsignsUrl : accountContext.accountUrl;
  accountLink.textContent = account?.signedIn ? "Мои позывные на HAMLOG" : "Открыть кабинет HAMLOG";
  if (detected) {
    accountStatus.textContent = `Позывной из кабинета HAMLOG: ${detected}.`;
  } else if (account?.signedIn) {
    accountStatus.textContent = "Выберите текущий позывной в HAMLOG.";
  } else if (account) {
    accountStatus.textContent = "Войдите на HAMLOG, чтобы получить позывной автоматически.";
  } else {
    accountStatus.textContent = "Для определения позывного откройте настройки через значок расширения на вкладке HAMLOG.";
  }
}

async function load() {
  try {
    const { callsign, certificateFormat } = await extensionApi.storage.local.get(["callsign", "certificateFormat"]);
    callsignInput.value = globalThis.hamlogCallsign.normalize(callsign) || "";
    formatInput.value = getFormat(certificateFormat).id;
    statusLine.textContent = "";
  } catch {
    statusLine.textContent = "Не удалось прочитать настройки. Попробуйте сохранить их ещё раз.";
  } finally {
    formatInput.disabled = false;
    saveButton.disabled = false;
  }
}

async function save(event) {
  event.preventDefault();
  if (saveButton.disabled) return;

  const input = callsignInput.value.trim();
  const callsign = globalThis.hamlogCallsign.normalize(input);
  if (!manualCallsign.hidden && input && !callsign) {
    callsignInput.setAttribute("aria-invalid", "true");
    statusLine.textContent = "Проверьте позывной. Можно использовать латинские буквы, цифры, пробелы, косую черту и дефис.";
    callsignInput.focus();
    return;
  }

  callsignInput.removeAttribute("aria-invalid");
  const format = getFormat(formatInput.value);
  const preferences = { certificateFormat: format.id };
  if (!manualCallsign.hidden) preferences.callsign = callsign || "";
  saveButton.disabled = true;
  callsignInput.readOnly = true;
  formatInput.disabled = true;
  try {
    await extensionApi.storage.local.set(preferences);
    if (preferences.callsign) callsignInput.value = preferences.callsign;
    statusLine.textContent = `Формат ${format.label} сохранён.`;
  } catch {
    statusLine.textContent = "Не удалось сохранить настройки. Повторите попытку.";
  } finally {
    callsignInput.readOnly = false;
    formatInput.disabled = false;
    saveButton.disabled = false;
  }
}

callsignInput.addEventListener("input", () => {
  callsignInput.removeAttribute("aria-invalid");
  statusLine.textContent = "";
});
form.addEventListener("submit", event => void save(event));
void load();
void showAccount();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void showAccount();
});

function showUpdate(state) {
  const release = updates.view(state);
  releaseLink.hidden = !release.available;
  downloadLink.hidden = !(release.available && release.download);
  updateHelp.hidden = downloadLink.hidden;
  if (!releaseLink.hidden) releaseLink.href = release.release;
  if (!downloadLink.hidden) downloadLink.href = release.download;

  if (release.status === "error") {
    updateStatus.textContent = release.available
      ? `GitHub сейчас недоступен. Последняя известная версия ${release.version}.`
      : "Не удалось проверить обновления на GitHub. Попробуйте ещё раз позже.";
    return;
  }
  if (release.available) {
    updateStatus.textContent = release.download
      ? `Доступна версия ${release.version}.`
      : `Доступна версия ${release.version}. ${updates.packageFormat} для этого браузера пока отсутствует.`;
  } else if (release.status === "release" && release.version) {
    updateStatus.textContent = "У вас актуальная версия.";
  } else if (release.status === "empty") {
    updateStatus.textContent = "Последний выпуск пока недоступен на GitHub.";
  } else {
    updateStatus.textContent = "Расширение проверяет обновления раз в сутки, пока браузер открыт.";
  }
}

async function readUpdateState() {
  const { [updates.cacheKey]: state } = await extensionApi.storage.local.get(updates.cacheKey);
  showUpdate(state);
}

document.getElementById("installed-version").textContent = updates.view().installed;
document.getElementById("developer-link").href = updates.developer;
document.getElementById("project-link").href = updates.project;
downloadLink.textContent = `Скачать ${updates.packageFormat}`;
updateHelp.textContent = updates.instructions;
extensionApi.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && updates.cacheKey in changes) showUpdate(changes[updates.cacheKey].newValue);
});
updateButton.addEventListener("click", async () => {
  if (updateButton.disabled) return;
  updateButton.disabled = true;
  updateStatus.textContent = "Проверяю GitHub…";
  try {
    const result = await extensionApi.runtime.sendMessage({ type: updates.checkMessage });
    if (!result?.ok) throw new Error("Update check unavailable");
    await readUpdateState();
  } catch {
    updateStatus.textContent = "Не удалось проверить обновления. Попробуйте ещё раз позже.";
  } finally {
    updateButton.disabled = false;
  }
});
void readUpdateState().catch(() => {
  updateStatus.textContent = "Не удалось прочитать сведения об обновлениях.";
});
