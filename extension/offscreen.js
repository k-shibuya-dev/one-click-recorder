// 画面に出ない裏ページ。マイクから録音し、止めたら録音データを background.js に渡す。
let recorder = null;
let stream = null;
let chunks = [];
let startedAt = null;
let pending = null; // 保存前の録音（保存に失敗しても、もう一度押せば保存し直せる）

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.target !== "offscreen") return;
  const job = msg.type === "start" ? start() : stop();
  job.then(reply, (e) => reply({ ok: false, error: String(e?.message || e) }));
  return true;
});

async function start() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) {
    return { ok: false, needMic: true, error: `マイクを使えません（${e.name}）` };
  }
  // m4a(AAC) を優先：webm は再生時間・シーク情報を持たないため。使えない Chrome では webm
  const mime = ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t)) || "";
  recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : {});
  chunks = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.start(1000);
  startedAt = new Date();
  return { ok: true };
}

function fileName(d, type) {
  const p = (n) => String(n).padStart(2, "0");
  const ext = type.startsWith("audio/mp4") ? "m4a" : "webm";
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${ext}`;
}

async function stop() {
  if (recorder) {
    // マイクが抜けた等でトラックが終わると、recorder は自分で inactive になり onstop も発火済み。
    // そこで stop() を待つと永久に返らないので、inactive ならそのまま保存へ進む
    if (recorder.state !== "inactive") {
      await new Promise((resolve) => {
        recorder.onstop = resolve;
        recorder.stop();
      });
    }
    stream.getTracks().forEach((t) => t.stop());
    const type = recorder.mimeType || "audio/webm";
    pending = { blob: new Blob(chunks, { type }), name: fileName(startedAt, type) };
    recorder = null;
    stream = null;
    chunks = [];
  }
  if (!pending) return { ok: false, notRecording: true, error: "録音していません" };
  return { ok: true, blobUrl: URL.createObjectURL(pending.blob), name: pending.name };
}
