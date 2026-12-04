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
  const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "";
  recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : {});
  chunks = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  recorder.start(1000);
  startedAt = new Date();
  return { ok: true };
}

function fileName(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.webm`;
}

async function stop() {
  if (recorder) {
    await new Promise((resolve) => {
      recorder.onstop = resolve;
      recorder.stop();
    });
    stream.getTracks().forEach((t) => t.stop());
    pending = { blob: new Blob(chunks, { type: "audio/webm" }), name: fileName(startedAt) };
    recorder = null;
    stream = null;
    chunks = [];
  }
  if (!pending) return { ok: false, error: "録音していません" };
  return { ok: true, blobUrl: URL.createObjectURL(pending.blob), name: pending.name };
}
