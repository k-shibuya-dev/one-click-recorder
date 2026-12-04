const $ = (id) => document.getElementById(id);

const NOTICES = {
  welcome: "インストールありがとうございます。下の 1 を設定すると使えるようになります（2 は必要なときだけ）。",
  mic: "マイクの使用が許可されていないため、録音を始められませんでした。「マイクを許可する」を押してください。",
};

const reason = new URLSearchParams(location.search).get("reason");
if (NOTICES[reason]) {
  $("notice").textContent = NOTICES[reason];
  $("notice").style.display = "block";
}

function setStatus(el, text, ok) {
  el.textContent = text;
  el.className = "status " + (ok ? "ok" : "ng");
}

// --- 1. マイク ---
async function refreshMic() {
  let state = "prompt";
  try {
    state = (await navigator.permissions.query({ name: "microphone" })).state;
  } catch {}
  if (state === "granted") {
    setStatus($("micStatus"), "✓ 許可されています", true);
    $("micBtn").hidden = true;
  } else if (state === "denied") {
    setStatus($("micStatus"), "✕ ブロックされています。アドレスバー左のアイコンからマイクを「許可」に変えてください。", false);
    $("micBtn").hidden = false;
  } else {
    setStatus($("micStatus"), "まだ許可されていません", false);
    $("micBtn").hidden = false;
  }
}

$("micBtn").onclick = async () => {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
  } catch (e) {
    alert("マイクを許可できませんでした（" + e.name + "）");
  }
  refreshMic();
};

// --- 2. 保存先フォルダ名 ---
// Windows・Mac で使えない文字を除き、「..」や空の区切りは捨てる
function cleanFolder(text) {
  return text
    .split(/[\\/]+/)
    .map((part) => part.replace(/[<>:"|?*\u0000-\u001f]/g, "").trim().replace(/^\.+|\.+$/g, ""))
    .filter((part) => part && part !== "..")
    .join("/");
}

async function refreshFolder() {
  const { folder } = await chrome.storage.local.get("folder");
  $("folder").value = folder || "";
  setStatus($("folderStatus"), `✓ 保存先：ダウンロード / ${folder || "ボイスメモ"}`, true);
}

$("saveBtn").onclick = async () => {
  const folder = cleanFolder($("folder").value);
  if (folder) await chrome.storage.local.set({ folder });
  else await chrome.storage.local.remove("folder");
  refreshFolder();
};
$("folder").addEventListener("keydown", (e) => {
  if (e.key === "Enter") $("saveBtn").click();
});

refreshMic();
refreshFolder();
