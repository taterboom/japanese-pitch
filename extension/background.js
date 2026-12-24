/*
 * Selected text -> the panel, on the page the text is on.
 *
 * Started by the reader only: the icon beside the selection (icon.js, which needs access to every
 * site), the context menu, the shortcut or the toolbar button. The last three work without that
 * access too (activeTab), for a reader who has limited it in the browser.
 * Where nothing may be injected (chrome://, the Web Store) or shown (isolated pages) the panel
 * opens in a small window of its own.
 *
 * The text goes from here to the panel in messages, never in an address: the browser writes
 * addresses down, in its history and for restoring tabs.
 */
const LIMIT = 1000; // characters; more than anyone reads in a panel

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  chrome.contextMenus.create({ id: "look", title: chrome.i18n.getMessage("menu"), contexts: ["selection"] });
  if (reason === "install") chrome.runtime.openOptionsPage(); // how to open the panel, and the icon's switch
  // The browser puts icon.js on pages that load from now on. These are open already.
  for (const { id } of await chrome.tabs.query({ discarded: false, url: "*://*/*" })) {
    chrome.scripting.executeScript({ target: { tabId: id, allFrames: true }, files: ["icon.js"] }).catch(() => {});
  }
});
chrome.contextMenus.onClicked.addListener((info, tab) => look(tab, info.frameId, info.selectionText));
chrome.action.onClicked.addListener((tab) => look(tab));

async function look(tab, frameId, known = "") {
  const tabId = tab?.id;
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["overlay.js"] });
    const text = (await selectedText(tabId, frameId)) || known;
    if (!tab.incognito) remember(given(text).text);
    await chrome.tabs.sendMessage(tabId, { open: given(text) }, { frameId: 0 });
    chrome.tabs.sendMessage(tabId, { opened: true }).catch(() => {}); // the icon has done its part
  } catch {
    if (!tab?.incognito) remember(given(known).text);
    await openWindow(given(known));
  }
}
const given = (text) => ({ text: text.slice(0, LIMIT), cut: text.length > LIMIT });

const forWindows = []; // texts whose window has not asked for them yet
function openWindow(text) {
  forWindows.push(text);
  return chrome.windows.create({ url: "panel.html", type: "popup", width: 420, height: 580 });
}

async function selectedText(tabId, frameId) {
  const target = frameId === undefined ? { tabId, allFrames: true } : { tabId, frameIds: [frameId] };
  // A frame from another site may refuse: then the browser's own copy of the text has to do.
  const results = await chrome.scripting.executeScript({ target, func: readSelection }).catch(() => []);
  // Several frames can each have a selection: the one the reader is in counts.
  return results.map((r) => r.result).filter((r) => r?.text).sort((a, b) => b.here - a.here)[0]?.text || "";
}

// Runs in the page. Furigana that the page already has is left out: 漢字 with かんじ above it
// would otherwise come out as 漢字かんじ and be read twice.
function readSelection() {
  let field = document.activeElement;
  while (field?.shadowRoot?.activeElement) field = field.shadowRoot.activeElement;
  const here = (document.hasFocus() ? 2 : 0) + (/^I?FRAME$/.test(field?.tagName) ? 0 : 1);
  if (field && /^(TEXTAREA|INPUT)$/.test(field.tagName)) {
    if (field.type === "password") return null;
    if (typeof field.selectionStart === "number") {
      const part = field.value.slice(field.selectionStart, field.selectionEnd).trim();
      if (part) return { text: part, here };
    }
  }
  const selection = getSelection();
  let text = selection.toString();
  if (selection.rangeCount) {
    const copy = selection.getRangeAt(0).cloneContents();
    const furigana = copy.querySelectorAll("rt, rp");
    if (furigana.length) {
      furigana.forEach((el) => el.remove());
      copy.querySelectorAll("br, p, div, li, h1, h2, h3, h4, h5, h6, tr").forEach((el) => el.after("\n"));
      copy.querySelectorAll("script, style").forEach((el) => el.remove());
      text = copy.textContent;
    }
  }
  return { text: text.replace(/[ \t]*\n\s*/g, "\n").trim(), here };
}

// The history: the texts and nothing else, newest first, each once. All of it is written here,
// one change after the other. Text typed in the panel is kept as it grows: `instead` is what was
// kept of it before.
const JAPANESE = /[ぁ-ゖァ-ヺｦ-ﾝ\p{Script=Han}]/u;
const KEEP = 2000; // well within what the browser lets an extension store
let writing = Promise.resolve();
function rewrite(change) {
  writing = writing.then(async () => {
    const kept = await chrome.storage.local.get(["history", "keep"]);
    const next = change(kept.history || [], kept.keep !== false);
    if (next) await chrome.storage.local.set({ history: next });
  }).catch((e) => console.error("history:", e));
}
function remember(text, instead) {
  text = text.trim();
  if (JAPANESE.test(text)) rewrite((texts, on) => on && [text, ...texts.filter((t) => t !== text && t !== instead)].slice(0, KEEP));
}
async function openHistory() {
  const [open] = await chrome.runtime.getContexts({ contextTypes: ["TAB"], documentUrls: [chrome.runtime.getURL("history.html")] });
  if (!open) return chrome.tabs.create({ url: "history.html" });
  await chrome.tabs.update(open.tabId, { active: true });
  await chrome.windows.update(open.windowId, { focused: true });
}

// The engine and the dictionary live in one offscreen document, shared by every panel.
let creating = null;
async function ensureOffscreen() {
  const url = chrome.runtime.getURL("offscreen.html");
  const open = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"], documentUrls: [url] });
  if (open.length) return;
  creating ||= chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: ["WORKERS"],
    justification: "Runs the reading and pitch model and the dictionary in workers, once for all tabs.",
  }).finally(() => { creating = null; });
  await creating;
}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message.window) openWindow(message.window);
  if (message.look) look(sender.tab, sender.frameId);
  if (message.typed && !sender.tab?.incognito) remember(message.typed, message.instead);
  if (message.forget) rewrite((texts) => (message.forget === true ? [] : texts.filter((t) => t !== message.forget)));
  if (message.history) openHistory();
  if (message.need === "text") reply(forWindows.shift() || null);
  if (message.need !== "offscreen") return;
  ensureOffscreen().then(() => reply({ ok: true }), (e) => reply({ error: e.message }));
  return true;
});
