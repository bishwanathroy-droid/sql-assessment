// Paste the Web app URL from Apps Script (it ends in /exec)
const API_URL = 'https://script.google.com/macros/s/AKfycbxDFNunrwcjKIolc_PuAufDTzZH7FFtw-oGsm8PdVS-7BlZhDNgWEbrcEz3Jpg0QOaM/exec';
const SNAPSHOT_SECONDS = 60;

const $ = id => document.getElementById(id);
const show = (id, on = true) => $(id).classList.toggle('hidden', !on);
let screenStream = null, camStream = null, state = null, tick = null, shots = null;
let saveTimer = null, queue = Promise.resolve(), starting = false;

const live = s => !!s && s.getVideoTracks().some(t => t.readyState === 'live');
const camOK = () => live(camStream) && !camStream.getVideoTracks()[0].muted;
const screenOK = () => live(screenStream);
const emailValue = () => $('email').value.trim().toLowerCase();
const emailOK = () => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailValue());

async function api(action, data) {
  // A plain string body avoids a CORS preflight, which Apps Script cannot answer
  let reply;
  try {
    const res = await fetch(API_URL, { method: 'POST', body: JSON.stringify({ action, ...data }) });
    reply = await res.json();
  } catch {
    throw new Error('Cannot reach the server. Check your internet connection.');
  }
  if (!reply.ok) throw Object.assign(new Error(reply.error), { fromServer: true });
  return reply;
}

/* ---------- screen and camera ---------- */
async function shareScreen(errEl) {
  errEl.textContent = '';
  if (!navigator.mediaDevices?.getDisplayMedia) {
    errEl.textContent = 'Screen sharing is not available here. Use desktop Chrome or Edge, over https or localhost.';
    return;
  }
  try {
    const s = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'monitor' }, audio: false, monitorTypeSurfaces: 'include' });
    const track = s.getVideoTracks()[0];
    if (track.getSettings().displaySurface !== 'monitor') {
      track.stop();
      errEl.textContent = 'Please share your ENTIRE screen (not a tab or window). Use Chrome or Edge.';
      return;
    }
    screenStream = s;
    $('screenVideo').srcObject = s;
    track.addEventListener('ended', check);
  } catch {
    errEl.textContent = 'Screen sharing was cancelled or blocked.';
  }
  check();
}

async function startCamera(errEl) {
  errEl.textContent = '';
  try {
    camStream?.getTracks().forEach(t => t.stop());
    camStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    const track = camStream.getVideoTracks()[0];
    ['ended', 'mute', 'unmute'].forEach(e => track.addEventListener(e, check));
    $('preview').srcObject = $('cam').srcObject = camStream;
    show('preview');
  } catch {
    errEl.textContent = 'Camera could not start. Allow camera access and check no other app is using it.';
  }
  check();
}

function check() {
  const s = screenOK(), c = camOK();
  if (!state) {
    for (const [ok, step, btn, label] of [[s, 'stepScreen', 'btnScreen', 'Share'], [c, 'stepCam', 'btnCam', 'Turn on']]) {
      $(step).classList.toggle('done', ok);
      $(btn).textContent = ok ? 'Ready ✓' : label;
      $(btn).disabled = ok;
    }
    $('btnStart').disabled = starting || !(s && c && emailOK() && /^\d{6}$/.test($('code').value) && $('consent').checked);
    return;
  }
  if (state.done) return;
  const blocked = !(s && c), wasBlocked = !$('blocker').classList.contains('hidden');
  if (blocked && !wasBlocked) { state.interruptions++; queueSave(); }
  show('blocker', blocked);
  $('exam').inert = blocked;
  $('blockMsg').textContent = (!s && !c ? 'Screen sharing and camera are off.' : !s ? 'Screen sharing has stopped.' : 'Your camera is off.') + ' The timer is still running.';
  show('fixScreen', !s);
  show('fixCam', !c);
}

/* ---------- exam ---------- */
const mmss = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
const payload = () => ({ token: state.token, answers: state.answers, tabSwitches: state.tabSwitches, interruptions: state.interruptions });

async function sendCode() {
  if (!emailOK()) return void ($('startMsg').textContent = 'Enter a valid email ID.');
  $('btnCode').disabled = true;
  try {
    await api('requestCode', { email: emailValue() });
    $('startMsg').textContent = 'If this email is invited, a code is on its way. Check spam too.';
    setTimeout(() => ($('btnCode').disabled = false), 60000);
  } catch (e) {
    $('startMsg').textContent = e.message;
    $('btnCode').disabled = false;
  }
}

async function start() {
  starting = true; check();
  $('startMsg').textContent = 'Starting...';
  try {
    const data = await api('start', { email: emailValue(), code: $('code').value, consent: $('consent').checked });
    if (data.report) {
      state = { done: true, sent: true };
      stopMedia();
      show('start', false); show('result');
      return showReport(data.report);
    }
    state = { ...data, current: 0, done: false, deadline: Date.now() + data.secondsLeft * 1000 };
    show('start', false); show('exam'); show('timer');
    render();
    tick = setInterval(timerTick, 500);
    shots = setInterval(takeSnapshot, SNAPSHOT_SECONDS * 1000);
    setTimeout(takeSnapshot, 3000);
    timerTick();
  } catch (e) {
    $('startMsg').textContent = e.message;
  }
  starting = false;
  if (!state) check();
}

function timerTick() {
  const left = Math.max(0, Math.ceil((state.deadline - Date.now()) / 1000));
  $('timer').textContent = mmss(left);
  $('timer').classList.toggle('low', left <= 300);
  if (left === 0) return finish();
  check();
}

// Saves run one after another so an older save never overwrites a newer one
function queueSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    queue = queue.then(() => state.done ? null : api('save', payload())).then(
      () => { $('saveStatus').textContent = 'Answers saved'; },
      e => { $('saveStatus').textContent = e.message; });
  }, 1500);
}

function grab(video, width) {
  if (!video.videoWidth) return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(width, video.videoWidth);
  canvas.height = Math.round(canvas.width * video.videoHeight / video.videoWidth);
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.6).split(',')[1];
}

function takeSnapshot() {
  if (!state || state.done || !(camOK() && screenOK())) return;
  api('snapshot', { token: state.token, camera: grab($('cam'), 640), screen: grab($('screenVideo'), 1280) }).catch(() => {});
}

function render() {
  const n = state.current, q = state.questions[n], total = state.questions.length;
  $('qNum').textContent = `Question ${n + 1} of ${total}`;
  $('qLevel').textContent = q.level;
  $('qTopic').textContent = q.topic;
  $('qText').textContent = q.text;
  $('qCode').textContent = q.code;
  show('qCode', !!q.code);
  $('qOpts').replaceChildren(...q.options.map((text, o) => {
    const label = document.createElement('label');
    label.className = 'opt' + (state.answers[n] === o ? ' sel' : '');
    const input = document.createElement('input');
    input.type = 'radio'; input.name = 'opt'; input.checked = state.answers[n] === o;
    input.onchange = () => { state.answers[n] = o; queueSave(); render(); $('qOpts').querySelector(':checked').focus(); };
    const span = document.createElement('span');
    span.textContent = text;
    label.append(input, span);
    return label;
  }));
  $('btnPrev').disabled = n === 0;
  $('btnNext').disabled = n === total - 1;
  $('progress').textContent = `Answered ${Object.keys(state.answers).length} of ${total}`;
  $('palette').replaceChildren(...state.questions.map((_, i) => {
    const b = document.createElement('button');
    b.textContent = i + 1;
    b.className = (state.answers[i] !== undefined ? 'ans ' : '') + (i === n ? 'cur' : '');
    b.onclick = () => go(i);
    return b;
  }));
}

function go(i) { state.current = i; render(); }

function stopMedia() {
  [screenStream, camStream].forEach(s => s?.getTracks().forEach(t => t.stop()));
}

async function finish() {
  if (state.done) return;
  state.done = true;
  clearInterval(tick); clearInterval(shots); clearTimeout(saveTimer);
  stopMedia();
  ['exam', 'timer', 'blocker', 'confirm'].forEach(id => show(id, false));
  show('result');
  submitAnswers();
}

async function submitAnswers() {
  const box = (title, text) => {
    const h = Object.assign(document.createElement('h2'), { textContent: title });
    const p = Object.assign(document.createElement('p'), { textContent: text });
    $('result').replaceChildren(h, p);
  };
  box('Submitting...', 'Do not close this page.');
  try {
    await queue;
    const { report } = await api('submit', payload());
    state.sent = true;
    showReport(report);
  } catch (e) {
    box('Not submitted yet', e.message);
    const retry = Object.assign(document.createElement('button'), { textContent: 'Try again', onclick: submitAnswers });
    $('result').append(retry);
  }
}

/* ---------- result and answer key ---------- */
const el = (tag, text = '', cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });

function buildReport(r) {
  const root = el('div');
  const passed = r.result === 'Pass';
  root.append(
    el('h2', 'Your result'),
    el('p', `${r.score} / ${r.total}`, 'score'),
    el('p', `${Math.round(r.score / r.total * 100)}% - ${passed ? 'PASSED' : 'NOT PASSED'} (pass mark ${r.passPercent}%)`, passed ? 'good' : 'bad')
  );
  const table = el('table');
  [['Email', r.email], ['Submitted', new Date(r.submittedAt).toLocaleString()],
   ['Basic', r.basic], ['Intermediate', r.intermediate]].forEach(([k, v]) => {
    const tr = el('tr');
    tr.append(el('th', k), el('td', v));
    table.append(tr);
  });
  root.append(table, el('h2', 'Answer key'));
  r.review.forEach((q, i) => {
    const box = el('div', '', 'item ' + (q.isCorrect ? 'right' : 'wrong'));
    box.append(el('p', `${i + 1}. ${q.text}`, 'qtext'));
    if (q.code) box.append(el('pre', q.code));
    const mark = q.isCorrect ? 'Correct' : q.yours === null ? 'Not answered' : 'Incorrect';
    box.append(
      el('p', mark, q.isCorrect ? 'good' : 'bad'),
      el('p', 'Your answer: ' + (q.yours === null ? '-' : q.yours)),
      el('p', 'Correct answer: ' + q.correct),
      el('p', 'Why: ' + q.explanation, 'why')
    );
    root.append(box);
  });
  return root;
}

// A self-contained page the candidate can keep, open offline or print
function download(report) {
  const css = 'body{font-family:system-ui,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;line-height:1.5}' +
    '.score{font-size:40px;font-weight:800;margin:0}.good{color:#13795b;font-weight:700}.bad{color:#b42318;font-weight:700}' +
    'table{border-collapse:collapse}th,td{border:1px solid #ccc;padding:4px 10px;text-align:left}' +
    '.item{border:1px solid #ccc;border-radius:8px;padding:12px;margin:12px 0;break-inside:avoid}' +
    '.qtext{font-weight:700}pre{background:#f1f3f7;padding:10px;white-space:pre-wrap}p{margin:6px 0}';
  const html = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    `<title>SQL assessment result</title><style>${css}</style></head><body>${buildReport(report).innerHTML}</body></html>`;
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(new Blob([html], { type: 'text/html' })), download: 'sql-assessment-result.html'
  });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function showReport(report) {
  const bar = el('div', '', 'actions');
  const save = el('button', 'Download result and answer key');
  save.onclick = () => download(report);
  const print = el('button', 'Print / Save as PDF', 'alt');
  print.onclick = () => window.print();
  bar.append(save, print);
  $('result').replaceChildren(bar, buildReport(report));
  window.scrollTo(0, 0);
}

/* ---------- events ---------- */
['email', 'code', 'consent'].forEach(id => $(id).addEventListener('input', check));
$('btnCode').onclick = sendCode;
$('btnScreen').onclick = () => shareScreen($('startMsg'));
$('btnCam').onclick = () => startCamera($('startMsg'));
$('fixScreen').onclick = () => shareScreen($('blockErr'));
$('fixCam').onclick = () => startCamera($('blockErr'));
$('btnStart').onclick = start;
$('btnPrev').onclick = () => go(state.current - 1);
$('btnNext').onclick = () => go(state.current + 1);
$('btnClear').onclick = () => { delete state.answers[state.current]; queueSave(); render(); };
$('btnSubmit').onclick = () => {
  const left = state.questions.length - Object.keys(state.answers).length;
  $('confirmMsg').textContent = left ? `${left} question(s) are still unanswered.` : 'All questions are answered.';
  show('confirm');
};
$('yes').onclick = finish;
$('no').onclick = () => show('confirm', false);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state && !state.done) { state.tabSwitches++; queueSave(); }
});
window.addEventListener('beforeunload', e => {
  if (state && !state.sent) { e.preventDefault(); e.returnValue = ''; }
});
