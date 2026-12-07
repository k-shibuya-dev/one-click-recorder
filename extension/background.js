// ツールバーのボタン。録音そのものは offscreen.html（画面に出ない裏ページ）で行う。
const OFFSCREEN = "offscreen.html";
let busy = false;

function drawMic(size, color) {
  const c = new OffscreenCanvas(size, size);
  const g = c.getContext("2d");
  const s = size / 32;
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineCap = "round";
  g.lineWidth = 2.6 * s;
  g.beginPath();
  g.roundRect(11 * s, 3 * s, 10 * s, 17 * s, 5 * s);
  g.fill();
  g.beginPath();
  g.arc(16 * s, 15 * s, 9 * s, 0.1 * Math.PI, 0.9 * Math.PI);
  g.stroke();
  g.beginPath();
  g.moveTo(16 * s, 24 * s);
  g.lineTo(16 * s, 28.5 * s);
  g.moveTo(11 * s, 28.5 * s);
  g.lineTo(21 * s, 28.5 * s);
  g.stroke();
  return g.getImageData(0, 0, size, size);
}

// state: idle / rec / busy / err
async function ui(state, title) {
  const rec = state === "rec";
  const color = rec ? "#E0245E" : "#5F6368";
  await chrome.action.setIcon({
    imageData: { 16: drawMic(16, color), 32: drawMic(32, color), 48: drawMic(48, color) },
  });
  await chrome.action.setBadgeBackgroundColor({ color: rec ? "#E0245E" : "#888888" });
  await chrome.action.setBadgeText({ text: { idle: "", rec: "REC", busy: "…", err: "ERR" }[state] });
  await chrome.action.setTitle({ title: title || (rec ? "録音中 — クリックで停止" : "クリックで録音開始") });
}

async function hasOffscreen() {
  const ctx = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] });
  return ctx.length > 0;
}

function toOffscreen(type) {
  return chrome.runtime.sendMessage({ target: "offscreen", type });
}

// 保存先：「ダウンロード」フォルダの中の、設定画面で決めたフォルダ（既定は「ボイスメモ」）
async function saveFolder() {
  const { folder } = await chrome.storage.local.get("folder");
  return folder || "ボイスメモ";
}

function openSetup(reason) {
  chrome.tabs.create({ url: chrome.runtime.getURL("setup.html" + (reason ? "?reason=" + reason : "")) });
}

function downloadAndWait(url, filename) {
  return new Promise((resolve, reject) => {
    chrome.downloads.download({ url, filename, conflictAction: "uniquify", saveAs: false }, (id) => {
      if (chrome.runtime.lastError || id === undefined) {
        reject(new Error(chrome.runtime.lastError?.message || "保存できませんでした"));
        return;
      }
      const listener = (d) => {
        if (d.id !== id || !d.state) return;
        if (d.state.current === "complete") {
          chrome.downloads.onChanged.removeListener(listener);
          resolve();
        } else if (d.state.current === "interrupted") {
          chrome.downloads.onChanged.removeListener(listener);
          reject(new Error("保存が中断されました"));
        }
      };
      chrome.downloads.onChanged.addListener(listener);
    });
  });
}

async function start() {
  await ui("busy");
  await chrome.offscreen.createDocument({
    url: OFFSCREEN,
    reasons: ["USER_MEDIA"],
    justification: "マイクの音声を録音するため",
  });
  let res;
  try {
    res = await toOffscreen("start");
  } catch (e) {
    // 裏ページを残すと、次のクリックが stop() に入って復帰できなくなる
    await chrome.offscreen.closeDocument();
    throw e;
  }
  if (!res?.ok) {
    await chrome.offscreen.closeDocument();
    await ui("err", res?.error || "録音を開始できませんでした");
    if (res?.needMic) openSetup("mic");
    return;
  }
  await ui("rec");
}

async function stop() {
  await ui("busy");
  const res = await toOffscreen("stop");
  if (res?.notRecording) {
    // 録音も未保存データも無い裏ページだけが残っている → 片付けて最初の状態に戻す
    await chrome.offscreen.closeDocument();
    await ui("idle");
    return;
  }
  if (!res?.ok) {
    // 録音データを失わないよう、裏ページは閉じずに残す（もう一度押すと再試行）
    await ui("err", res?.error || "停止できませんでした。もう一度押してください");
    return;
  }
  const folder = await saveFolder();
  try {
    await downloadAndWait(res.blobUrl, `${folder}/${res.name}`);
  } catch (e) {
    await ui("err", e.message + "。もう一度押すと保存し直します");
    return;
  }
  await chrome.offscreen.closeDocument();
  await ui("idle", `保存しました: ダウンロード/${folder}/${res.name}`);
}

chrome.action.onClicked.addListener(async () => {
  if (busy) return;
  busy = true;
  try {
    if (await hasOffscreen()) await stop();
    else await start();
  } catch (e) {
    await ui("err", String(e?.message || e));
  } finally {
    busy = false;
  }
});

chrome.runtime.onInstalled.addListener(async (details) => {
  await ui("idle");
  if (details.reason === "install") openSetup("welcome");
});
chrome.runtime.onStartup.addListener(() => ui("idle"));

// 拡張を無効→有効に戻したとき等、onInstalled/onStartup が来ない場合もアイコンを実際の状態に合わせる
hasOffscreen().then((rec) => {
  if (!busy) ui(rec ? "rec" : "idle"); // クリック処理中なら、そちらの表示を優先
});
