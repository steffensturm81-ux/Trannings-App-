'use strict';

const STORAGE_KEY = 'rb-plan-v1';
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);
const numberValue = value => Number(String(value ?? '').replace(',', '.'));
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const numericText = (value, max = 100000) => {
  const text = String(value ?? '').trim();
  return /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text) && Number.isFinite(numberValue(text)) && numberValue(text) >= 0 && numberValue(text) <= max;
};
const safeNumber = (value, max = 100000) => numericText(value, max) ? numberValue(value) : 0;
const massValue = value => numericText(value, 300) && numberValue(value) >= 30 ? numberValue(value) : null;
const isRepExercise = exercise => !/Sek|sec|\bm\b/i.test(exercise[2]);
const trainingKey = key => /^\d{1,5}\|[0-3]$/.test(key);
const logKey = key => /^\d{1,5}\|[0-3]\|(?:w\d+|(?:v2-)?\d+\|\d+)$/.test(key);
const finiteNonnegative = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const optional = (value, check) => value === undefined || value === null || check(value);
const validCardioChoice = (mode, plan) => ['run','treadmill','row','bike','air','step','cross','field'].includes(mode) && (mode === 'field' ? ['speed','repeat'] : ['easy','recovery','interval']).includes(plan);
const CARDIO_FIELDS = ['cardioMinutes','cardioDistance','cardioPulse','cardioRpe','cardioNote','cardioKcal'];
const roundToPlate = value => Math.round(value / 2.5) * 2.5;
const formatTime = seconds => {
  const value = Math.max(0, Math.floor(seconds));
  return Math.floor(value / 60) + ':' + String(value % 60).padStart(2, '0');
};

const SEASON_PHASES = ['off', 'pre', 'in'];
function seasonGuidance(phase, week, deload) {
  const blockWeek = (week - 1) % 4;
  const labels = ['Off-Season', 'Pre-Season', 'In-Season'];
  const label = labels[SEASON_PHASES.indexOf(phase)] || labels[0];
  if (deload) return {label, title: 'Deload aktiv', text: 'Kraftübungen: RPE 5–6 · etwa 4–5 Wiederholungen Reserve. Sprünge und explosive Übungen nur frisch und technisch sauber.', recommend: false};
  if (phase === 'pre') return {label, title: 'Saisonvorbereitung', text: '2–3 Krafteinheiten pro Woche als Orientierung · RPE 6–8 · 2–4 Wiederholungen Reserve. Umfang an Platztraining und Erholung anpassen.', recommend: false};
  if (phase === 'in') return {label, title: 'Krafterhalt & Frische', text: '1–2 Krafteinheiten pro Woche als Orientierung · RPE 6–8 · 2–4 Wiederholungen Reserve. Vor Spielen Ermüdung vermeiden; bei hoher Belastung reduzieren oder auslassen.', recommend: false};
  const titles = ['Basis · Blockstart', 'Aufbau', 'Intensivierung', 'Erholung empfohlen'];
  const texts = ['RPE 7 · 3 Wiederholungen Reserve. 3–4 Einheiten pro Woche als Orientierung.', 'RPE 8 · 2 Wiederholungen Reserve. Nur bei sauberer Technik steigern.', 'RPE 8–9 · 1–2 Wiederholungen Reserve. Keine erzwungenen Wiederholungen.', 'RPE 5–6 · 4–5 Wiederholungen Reserve. Deload für diese Woche empfohlen; freiwillig aktivieren.'];
  return {label, title: titles[blockWeek], text: texts[blockWeek], recommend: blockWeek === 3};
}
const defaultState = () => ({phase: 'off', week: 1, day: 0, log: {}, mx: {}, dur: {}, sessions: [], cardioEnabled: false, cardioSessions: [], sound: true});
let S = defaultState();
let storageReadFailed = false;

function validState(value) {
  if (!isRecord(value) || !isRecord(value.log)) return false;
  const scalar = x => typeof x === 'string' || finiteNonnegative(x);
  const fieldsAre = (obj, keys, check) => keys.every(key => optional(obj[key], check));
  const mapOf = (obj, keyCheck, valCheck) => isRecord(obj) && Object.entries(obj).every(([key, val]) => keyCheck(key) && valCheck(val));
  if (!mapOf(value.log, logKey, x => isRecord(x) && fieldsAre(x, ['w','r'], scalar) && optional(x.d, v => typeof v === 'boolean' || v === 0 || v === 1) && optional(x.completedAt, finiteNonnegative))) return false;
  if (!optional(value.mx, x => mapOf(x, k => ['bp','pp'].includes(k), scalar))) return false;
  if (!optional(value.dur, x => mapOf(x, trainingKey, finiteNonnegative))) return false;
  if (!optional(value.deload, x => mapOf(x, k => /^\d{1,5}$/.test(k), v => typeof v === 'boolean'))) return false;
  if (!optional(value.mass, x => massValue(x) !== null)) return false;
  if (!optional(value.sessions, x => Array.isArray(x) && x.every(e => isRecord(e) && typeof e.key === 'string' && trainingKey(e.key) && finiteNonnegative(e.end) && finiteNonnegative(e.seconds) && optional(e.start, finiteNonnegative) && optional(e.report, r => isRecord(r) && fieldsAre(r, ['sets','reps','volume','met','recommendedMet','density','performanceScore','kcal'], finiteNonnegative) && optional(r.mass, m => massValue(m) !== null))))) return false;
  if (!optional(value.cardioSessions, x => Array.isArray(x) && x.every(e => isRecord(e) && validCardioChoice(e.mode,e.plan) && finiteNonnegative(e.end) && finiteNonnegative(e.minutes) && e.minutes > 0 && fieldsAre(e,['distance','pulse','rpe','kcal'],finiteNonnegative) && optional(e.note, n => typeof n === 'string')))) return false;
  if (!optional(value.cardioDraft, d => isRecord(d) && validCardioChoice(d.mode,d.plan) && isRecord(d.fields) && CARDIO_FIELDS.every(k => optional(d.fields[k], x => typeof x === 'string')) && optional(d.end,finiteNonnegative))) return false;
  if (!optional(value.cardioRunning, r => isRecord(r) && validCardioChoice(r.mode,r.plan) && finiteNonnegative(r.start) && Array.isArray(r.stages) && r.stages.length > 0 && r.stages.every(x => isRecord(x) && typeof x.label === 'string' && Number.isFinite(x.sec) && x.sec > 0))) return false;
  if (!optional(value.running, r => isRecord(r) && typeof r.key === 'string' && trainingKey(r.key) && finiteNonnegative(r.start) && optional(r.before, b => Array.isArray(b) && b.every(k => typeof k === 'string' && logKey(k))))) return false;
  if (!optional(value.rest, r => isRecord(r) && finiteNonnegative(r.end) && finiteNonnegative(r.seconds))) return false;
  if (!optional(value.t, finiteNonnegative)) return false;
  return true;
}

function loadState(value) {
  if (!validState(value)) throw new Error('Ungültiges Backup');
  S = {...defaultState(), ...value};
  if (!SEASON_PHASES.includes(S.phase)) S.phase = 'off';
  S.week = Math.min(10000, Math.max(1, Math.floor(Number(S.week) || 1)));
  S.day = Math.min(D.length - 1, Math.max(0, Math.floor(Number(S.day) || 0)));
  S.mx = S.mx || {};
  S.dur = S.dur || {};
  S.sessions = Array.isArray(S.sessions) ? S.sessions : [];
  S.sound = S.sound !== false;
  S.cardioEnabled = S.cardioEnabled === true;
  S.cardioSessions = Array.isArray(S.cardioSessions) ? S.cardioSessions.filter(x => x && typeof x === 'object') : [];
  if (!S.cardioRunning || !Number.isFinite(S.cardioRunning.start) || S.cardioRunning.start <= 0 || S.cardioRunning.start > Date.now() || !Array.isArray(S.cardioRunning.stages) || !S.cardioRunning.stages.length || S.cardioRunning.stages.some(x => !x || typeof x.label !== 'string' || !Number.isFinite(x.sec) || x.sec <= 0)) delete S.cardioRunning;
  if (S.cardioRunning) S.cardioEnabled = true;
  if (S.t && !S.running) S.running = {key: S.week + '|' + S.day, start: S.t};
  delete S.t;
  if (S.running) {
    const [week, day] = String(S.running.key).split('|').map(Number);
    if (Number.isSafeInteger(week) && week > 0 && week <= 10000 && Number.isInteger(day) && day >= 0 && day < D.length && Number.isFinite(S.running.start) && S.running.start > 0 && S.running.start <= Date.now()) {
      S.week = week;
      S.day = day;
      if (!Array.isArray(S.running.before)) S.running.before = Object.keys(S.log).filter(key => S.log[key]?.d && !(S.log[key].completedAt >= S.running.start));
    } else delete S.running;
  }
}

try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) loadState(JSON.parse(saved));
} catch {
  storageReadFailed = true;
  alert('Alte Daten konnten nicht geladen werden. Sie bleiben unverändert. Bitte zuerst Backup exportieren oder ein gültiges Backup importieren.');
}

function saveState() {
  let saved = false;
  try {
    if (storageReadFailed) throw new Error('Altdaten geschützt');
    localStorage.setItem(STORAGE_KEY, JSON.stringify(S));
    saved = true;
    if ($('#storageStatus')) $('#storageStatus').textContent = 'Lokal gespeichert.';
  } catch {
    if ($('#storageStatus')) $('#storageStatus').textContent = storageReadFailed ? 'Altdaten geschützt. Bitte Backup exportieren oder gültiges Backup importieren.' : 'Speichern fehlgeschlagen. Bitte Backup exportieren.';
  }
  updateHome();
  return saved;
}

const readLog = key => Object.hasOwn(S.log,key) ? S.log[key] : {};
const currentPrefix = () => S.week + '|' + S.day;
const exerciseKey = (week, day, exercise, set) => `${week}|${day}|${D[day].e[exercise][6] ? 'v2-' : ''}${exercise}|${set}`;

let view = 'home';
let restEnd = Number(S.rest?.end) || 0;
let restSeconds = Number(S.rest?.seconds) || 90;
let lastRestSecond = null;
let restFinishedAnnounced = restEnd > 0 && restEnd <= Date.now();
let audioContext;
let wakeLock;
let wakeLockPending = false;

function targetWeight(exercise, exerciseIndex, setIndex) {
  for (let week = S.week - 1; week >= 1; week--) {
    const previous = readLog(exerciseKey(week, S.day, exerciseIndex, setIndex));
    const weight = safeNumber(previous.w, 2000);
    if (weight > 0 && previous.d) return S.deload?.[S.week] ? Math.round(weight * .8 * 2) / 2 : weight;
  }
  const max = safeNumber(S.mx[exercise[4]], 2000);
  return exercise[4] && max > 0 ? roundToPlate(max * (S.deload?.[S.week] ? .6 : .725)) : '';
}

function exerciseFigure(name) {
  const art = ART[name];
  if (!art) return '';
  return `<svg class="exerciseFig" viewBox="0 0 240 122" role="img" aria-label="${escapeHtml(name)}: schematische Start- und Endposition">${art.slice(0, 2).map((poseName, index) => {
    const pose = POSES[poseName];
    const offset = index * 120 + 10;
    const point = joint => [pose[joint * 2] + offset, pose[joint * 2 + 1] + 14];
    const line = (start, end) => `<line x1="${point(start)[0]}" y1="${point(start)[1]}" x2="${point(end)[0]}" y2="${point(end)[1]}"/>`;
    const equipment = art[2] || '';
    let gear = '';
    if (equipment.includes('box')) gear += `<rect x="${offset + 70}" y="91" width="25" height="19"/>`;
    if (equipment.includes('bench')) gear += `<path d="M${offset + 10} 83h44v27 M${offset + 15} 83v27"/>`;
    if (equipment.includes('bar')) gear += `<path d="M${offset + 20} 22h60"/>`;
    if (equipment.includes('dip')) gear += `<path d="M${offset + 30} 74h45v36"/>`;
    if (equipment.includes('press')) gear += `<path d="M${offset + 70} 45l25 22 M${offset + 8} 75l35 25"/>`;
    if (equipment.includes('sled')) gear += `<path d="M${offset + 92} 59v51h-25"/>`;
    if (equipment.includes('weight') || equipment.includes('ball')) gear += `<circle cx="${point(6)[0]}" cy="${point(6)[1]}" r="5" fill="#c99a2e"/>`;
    return `<g><text x="${offset + 50}" y="10" text-anchor="middle" fill="#aaa79f" stroke="none" font-size="9">${index ? 'ENDE' : 'START'}</text><g stroke="#74664a" stroke-width="2">${gear}<path d="M${offset} 110h100"/></g><g stroke="#e7c15a" stroke-width="3.5">${line(1, 2) + line(2, 3) + line(3, 4) + line(1, 5) + line(5, 6) + (pose.length > 14 ? line(2, 7) + line(7, 8) : '')}<circle cx="${point(0)[0]}" cy="${point(0)[1]}" r="6"/></g></g>`;
  }).join('')}<path d="M116 58h8l-3 -3m3 3l-3 3" stroke="#c99a2e"/></svg>`;
}

function techniqueLink(name) {
  const query = encodeURIComponent(name + ' exercise technique');
  return `<a class="technique-link" target="_blank" rel="noopener noreferrer" href="https://www.youtube.com/results?search_query=${query}">Technikvideo</a>`;
}

function hideReport() {
  const element = $('#report');
  element.hidden = true;
  element.innerHTML = '';
}

const warmupOpen = new Map();
function renderTraining({preserveReport = false} = {}) {
  if (!preserveReport) hideReport();
  $('#weeks').innerHTML = `
    <button data-week="${Math.max(1, S.week - 1)}" aria-label="Vorherige Trainingswoche">Zurück</button>
    <button class="active" id="weekJump">Woche ${S.week}</button>
    <button data-week="${Math.min(10000, S.week + 1)}" aria-label="Nächste Trainingswoche">Weiter</button>
    <button id="deload" aria-pressed="${Boolean(S.deload?.[S.week])}" aria-describedby="deloadInfo" class="${S.deload?.[S.week] ? 'active' : ''}">${S.deload?.[S.week] ? 'Deload aktiv · ausschalten' : 'Deload für diese Woche'}</button>
    <details class="deload-info"><summary>Was ist ein Deload?</summary><p id="deloadInfo"> Eine bewusst leichtere Trainingswoche zur Erholung, z. B. nach mehreren intensiven Wochen oder bei hoher Trainingsbelastung. Aktiviert für die ausgewählte Woche: maximal 2 Sätze je Übung und leichtere Gewichtsvorschläge (bei bisherigen Trainingsgewichten ca. 20 % weniger). Eingetragene Gewichte bleiben unverändert. Trainiere sauber und mit deutlich mehr Wiederholungen in Reserve. Erneut tippen schaltet den Deload aus.</p></details>`;
  $('#days').innerHTML = D.map((day, index) => `<button data-day="${index}" aria-pressed="${index === S.day}" class="${index === S.day ? 'active' : ''}">${day.t}<small>${day.n}</small></button>`).join('');

  const day = D[S.day];
  const guidance = seasonGuidance(S.phase, S.week, Boolean(S.deload?.[S.week]));
  $('#quickSeasonPhase').value = S.phase;
  $('#phaseSummary').textContent = guidance.title;
  $('#phaseSummary').classList.toggle('deload-recommended', guidance.recommend);
  $('#hint').textContent = guidance.text + ' Schnellkraft: Bewegungsgeschwindigkeit und Technik gehen vor Ermüdung. Satz beenden, sobald Geschwindigkeit oder Technik nachlassen; kein Muskelversagen.';
  $('#hint').classList.toggle('deload-recommended', guidance.recommend);
  $('#dayname').textContent = day.n;
  let html = day.note ? `<aside class="card plan-note">${escapeHtml(day.note)}</aside>` : '';
  const warmup = S.day === 0 || S.day === 3 ? lower : upper;
  const warmFocus = [
    'Glute Bridge, Band Walk und dynamische Beinbewegungen bereiten Gesäß, Hüfte und Beine auf Sprünge, Beinpresse und weitere Kraftübungen vor.',
    'Armkreisen, Band Pull-Apart, Schulterblatt-Liegestütze und Brustwirbel-Rotation bereiten Schultergürtel, Brust und Rücken auf Drück- und Zugbewegungen vor.',
    'Das Oberkörper-Warm-up bereitet Schultern, Schulterblätter und Brustwirbelsäule auf schnelle Drückbewegungen vor. Für Push Press zusätzlich den Beinantrieb mit leichten Vorbereitungssätzen üben.',
    'Die dynamischen Beinübungen bereiten Hüfte, Beine und Bewegungskoordination auf explosive Sprünge und Landungen vor. Beginne kontrolliert und steigere das Tempo erst bei guter Technik.'
  ][S.day];
  const warmDone = warmup.filter((_, index) => readLog(currentPrefix() + '|w' + index).d).length;
  const warmOpen = warmupOpen.get(currentPrefix()) ?? (warmDone < warmup.length);
  html += `<details id="warmupMenu" class="card warmup-menu" ${warmOpen ? 'open' : ''}><summary><span id="warmupTitle">Warm-up</span><small id="warmupCount">${warmDone}/${warmup.length}</small></summary><div class="warm-list"><details class="warmup-explanation release-notes"><summary>Warum dieses Warm-up?</summary><div class="warmup-explanation-body"><strong>Gezielte Vorbereitung statt nur Cardio</strong><p>${escapeHtml(warmFocus)}</p><p>Das gezielte Aufwärmen unterstützt Beweglichkeit, Muskelaktivierung und Leistungsbereitschaft. Geeignete Aufwärmprogramme können das Verletzungsrisiko senken, garantieren aber keine Verletzungsfreiheit.</p><strong>Optional: allgemeines Aufwärmen</strong><p>5–10 Minuten lockeres Laufband, Fahrrad oder Rudern können die Körpertemperatur erhöhen, ersetzen aber nicht die gezielte Vorbereitung. Vor schweren Kraftsätzen zusätzlich mit leichteren Vorbereitungssätzen beginnen. Intensives Cardio besser separat einplanen.</p><button type="button" class="warmup-knowledge-link" data-warmup-knowledge>Mehr dazu · Trainingswissen &amp; Quellen</button></div></details>`;
  const warmupOrder = warmup === upper ? UPPER_WARMUP_DISPLAY_ORDER : warmup.map((_, index) => index);
  warmupOrder.forEach(index => {
    const exercise = warmup[index];
    const key = currentPrefix() + '|w' + index;
    html += `<div class="warm"><input id="warm-${index}" type="checkbox" data-k="${key}" data-f="d" ${readLog(key).d ? 'checked' : ''}><label class="warm-copy" for="warm-${index}"><strong>${escapeHtml(exercise[0])}</strong><br><small>${escapeHtml(exercise[1])}</small>${exerciseFigure(exercise[0])}</label>${techniqueLink(exercise[0])}</div>`;
  });
  html += '</div></details><h2>Workout</h2>';

  EXERCISE_DISPLAY_ORDER[S.day].forEach(exerciseIndex => {
    const exercise = day.e[exerciseIndex];
    const setCount = S.deload?.[S.week] ? Math.min(2, exercise[1]) : exercise[1];
    html += `<article><div class="flex spread exercise-head"><div><h3>${escapeHtml(exercise[0])}</h3><p class="muted">${setCount} × ${escapeHtml(exercise[2])} · ${exercise[3]} s Pause</p></div>${techniqueLink(exercise[0])}</div>${exerciseFigure(exercise[0])}${exercise[5] ? `<p>${escapeHtml(exercise[5])}</p>` : ''}<div class="set muted"><small>Satz</small><small>Gewicht</small><small>Wdh / Zeit / m</small></div>`;
    for (let setIndex = 0; setIndex < setCount; setIndex++) {
      const key = exerciseKey(S.week, S.day, exerciseIndex, setIndex);
      const value = readLog(key);
      const target = targetWeight(exercise, exerciseIndex, setIndex);
      html += `<div class="set"><label><input type="checkbox" data-k="${key}" data-f="d" data-rest="${exercise[3]}" ${value.d ? 'checked' : ''}> Satz ${setIndex + 1}</label><input aria-label="Gewicht Satz ${setIndex + 1}" inputmode="decimal" data-k="${key}" data-f="w" value="${escapeHtml(value.w)}" placeholder="${target || 'kg'}"><input aria-label="Leistung Satz ${setIndex + 1}" inputmode="decimal" data-k="${key}" data-f="r" value="${escapeHtml(value.r)}" placeholder="${escapeHtml(exercise[2])}"></div>`;
    }
    html += `<button data-pause="${exercise[3]}">Satzpause · ${exercise[3]} Sekunden</button></article>`;
  });

  $('#work').innerHTML = html;
  const warmMenu = $('#warmupMenu');
  warmMenu.querySelector('[data-warmup-knowledge]').addEventListener('click', () => {
    setView('home');
    const knowledge = $('#trainingKnowledge');
    const topic = $('#knowledgeWarmup');
    knowledge.open = true;
    topic.open = true;
    requestAnimationFrame(() => { topic.querySelector('summary').focus({preventScroll:true}); topic.scrollIntoView({block:'start',behavior:'smooth'}); });
  });
  const warmKey = currentPrefix();
  warmMenu.addEventListener('toggle', () => warmupOpen.set(warmKey, warmMenu.open));
  updateProgress();
  updateTimers();
  updateHome();
}

function visibleProgress() {
  const inputs = $$('#work input[type="checkbox"]');
  return {done: inputs.filter(input => input.checked).length, total: inputs.length};
}

function updateWarmupProgress(autoClose = false) {
  const menu = $('#warmupMenu');
  if (!menu) return;
  const inputs = [...menu.querySelectorAll('input[type="checkbox"]')];
  const done = inputs.filter(input => input.checked).length;
  const complete = inputs.length > 0 && done === inputs.length;
  $('#warmupTitle').textContent = complete ? 'Warm-up abgeschlossen' : 'Warm-up';
  $('#warmupCount').textContent = done + '/' + inputs.length;
  menu.classList.toggle('warmup-complete', complete);
  if (autoClose && complete) {
    menu.open = false;
    warmupOpen.set(currentPrefix(), false);
    menu.querySelector('summary').focus({preventScroll: true});
  }
}

function updateProgress() {
  updateWarmupProgress();
  const progress = visibleProgress();
  $('#progressText').textContent = `${progress.done} von ${progress.total} Einträgen erledigt`;
  const ratio = progress.total ? progress.done / progress.total : 0;
  $('#progressBar').style.width = ratio * 100 + '%';
  $('#sessionRing').style.setProperty('--progress', ratio * 360 + 'deg');
  $$('#work article').forEach(article => {
    const inputs = [...article.querySelectorAll('[type="checkbox"]')];
    article.classList.toggle('done', inputs.length > 0 && inputs.every(input => input.checked));
  });
  updateHome();
}

function expectedDayProgress() {
  const day = D[S.day];
  const warmupKeys = Array.from({length: (S.day === 0 || S.day === 3 ? lower : upper).length}, (_, index) => currentPrefix() + '|w' + index);
  const setKeys = day.e.flatMap((exercise, exerciseIndex) => {
    const count = S.deload?.[S.week] ? Math.min(2, exercise[1]) : exercise[1];
    return Array.from({length: count}, (_, setIndex) => exerciseKey(S.week, S.day, exerciseIndex, setIndex));
  });
  const keys = [...warmupKeys, ...setKeys];
  return {done: keys.filter(key => readLog(key).d).length, total: keys.length};
}

function weekVolume() {
  let volume = 0;
  D.forEach((day, dayIndex) => day.e.forEach((exercise, exerciseIndex) => {
    if (!isRepExercise(exercise)) return;
    for (let setIndex = 0; setIndex < exercise[1]; setIndex++) {
      const value = readLog(exerciseKey(S.week, dayIndex, exerciseIndex, setIndex));
      const weight = safeNumber(value.w, 2000);
      const reps = safeNumber(value.r, 500);
      if (value.d && weight > 0 && reps > 0) volume += weight * reps;
    }
  }));
  return volume;
}

function updateHome() {
  if (!$('#homeDay')) return;
  const day = D[S.day];
  const progress = expectedDayProgress();
  $('#headerWeek').textContent = S.week;
  $('#homeDay').textContent = day.n;
  $('#homeStatus').textContent = `Woche ${S.week} · ${day.t}`;
  $('#homeProgressText').textContent = `${progress.done} von ${progress.total} Einträgen erledigt`;
  $('#homeProgressBar').style.width = (progress.total ? progress.done / progress.total * 100 : 0) + '%';
  $('#homeSessions').textContent = S.sessions.length;
  $('#homeVolume').textContent = Math.round(weekVolume()).toLocaleString('de-DE') + ' kg';
  $('#openWorkout').textContent = S.running ? 'Training fortsetzen' : 'Training öffnen';
  $('#activeSessionStatus').textContent = S.running ? 'Training läuft' : 'Bereit';
}

function renderStats() {
  const completed = Object.values(S.log).filter(value => value?.d).length;
  let html = `<div class="grid"><div class="panel card"><div class="stat">${completed}</div><small>Erledigte Einträge inklusive Warm-up</small></div><div class="panel card"><div class="stat">${S.sessions.length}</div><small>Abgeschlossene Sessions</small></div></div><h2>Gewichtsentwicklung</h2>`;
  D.forEach((day, dayIndex) => day.e.forEach((exercise, exerciseIndex) => {
    const weeks = [...new Set(Object.keys(S.log).map(key => Number(key.split('|')[0])).filter(week => week > 0))].sort((a, b) => a - b);
    const values = weeks.map(week => Math.max(0, ...Array.from({length: exercise[1]}, (_, setIndex) => {
      const value = readLog(exerciseKey(week, dayIndex, exerciseIndex, setIndex));
      return value.d ? safeNumber(value.w, 2000) : 0;
    })));
    const max = Math.max(...values);
    if (!Number.isFinite(max) || !max) return;
    html += `<div class="panel card"><b>${escapeHtml(exercise[0])} · ${day.t}</b>${values.map((value, index) => `<div class="flex"><small>W${weeks[index]}</small><div style="flex:1"><div class="bar" style="width:${100 * value / max}%"></div></div><small>${value ? value + ' kg' : '–'}</small></div>`).join('')}</div>`;
  }));
  html += '<h2>Historie</h2>';
  if (!S.sessions.length) html += '<p class="muted">Noch keine beendeten Sessions.</p>';
  S.sessions.slice().reverse().forEach(session => {
    const [week, day] = String(session.key).split('|');
    html += `<div class="panel card"><b>Woche ${escapeHtml(week)} · ${escapeHtml(D[day]?.n || 'Training')}</b><br><small>${escapeHtml(new Date(session.end).toLocaleString('de-DE'))} · ${formatTime(session.seconds)}</small>${session.report ? `<div><button data-report="${escapeHtml(session.end)}">YAZIO-Bericht anzeigen</button></div>` : ''}</div>`;
  });
  const oldDurations = Object.entries(S.dur).filter(([key]) => !S.sessions.some(session => session.key === key));
  if (oldDurations.length) {
    html += '<h3>Frühere Zeitmessungen</h3>';
    oldDurations.forEach(([key, seconds]) => {
      const [week, day] = key.split('|');
      html += `<p>Woche ${escapeHtml(week)} · ${escapeHtml(D[day]?.n || 'Training')} · ${formatTime(seconds)}</p>`;
    });
  }
  $('#historyContent').innerHTML = html;
}

document.getElementById('openCardioKnowledge').addEventListener('click', () => {
  setView('home');
  const knowledge = document.getElementById('trainingKnowledge');
  const topic = document.getElementById('knowledgeCardio');
  knowledge.open = true;
  topic.open = true;
  requestAnimationFrame(() => { topic.querySelector('summary').focus({preventScroll:true}); topic.scrollIntoView({block:'start',behavior:'smooth'}); });
});
function setView(nextView) {
  const views = ['home', 'train', 'history', 'settings', ...(S.cardioEnabled ? ['cardio'] : [])];
  if (!S.cardioEnabled) $('#cardio').hidden = true;
  const previousView = view;
  view = views.includes(nextView) ? nextView : 'home';
  if (previousView !== view) hideReport();
  views.forEach(name => $('#' + name).hidden = name !== view);
  $$('.bottom-nav [data-view]').forEach(button => {
    const active = button.dataset.view === view;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  $('#restDock').hidden = view !== 'train' || !restEnd;
  if (view === 'history') renderStats();
  if (view === 'cardio') renderCardio();
  updateHome();
  window.scrollTo({top: 0, behavior: 'smooth'});
}

function unlockAudio() {
  if (!S.sound) return;
  try {
    // Ambient audio can mix with music from another app on iOS.
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
  } catch {
    // Audio Session support varies by browser.
  }
  try {
    audioContext ??= new (window.AudioContext || window.webkitAudioContext)();
    void audioContext.resume().catch(() => {});
  } catch {
    audioContext = null;
  }
}

function playTone(frequency = 660, duration = .16) {
  if (!S.sound || audioContext?.state !== 'running') return;
  const now = audioContext.currentTime;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(.14, now);
  gain.gain.exponentialRampToValueAtTime(.001, now + duration);
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start(now);
  oscillator.stop(now + duration + .02);
}

function announce(message, options = {}) {
  if (!S.sound) return;
  unlockAudio();
  playTone(options.frequency || 660, options.duration || .16);
  if (options.vibrate && navigator.vibrate) navigator.vibrate(options.vibrate);
  if (options.speak === false || !('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const speech = new SpeechSynthesisUtterance(message);
  speech.lang = 'de-DE';
  const voice = speechSynthesis.getVoices().find(candidate => candidate.lang === 'de-DE');
  if (voice) speech.voice = voice;
  speechSynthesis.speak(speech);
}

async function keepAwake() {
  const active = Boolean(S.running || S.cardioRunning || restEnd > Date.now());
  if (!active || wakeLockPending || wakeLock && !wakeLock.released || document.hidden || !navigator.wakeLock) return;
  wakeLockPending = true;
  try {
    const acquired = await navigator.wakeLock.request('screen');
    if (S.running || S.cardioRunning || restEnd > Date.now()) wakeLock = acquired;
    else await acquired.release();
  } catch {
    wakeLock = null;
  } finally {
    wakeLockPending = false;
  }
}

function releaseWakeLockIfIdle() {
  if (S.running || S.cardioRunning || restEnd > Date.now()) return;
  if (wakeLock) void wakeLock.release().catch(() => {});
  wakeLock = null;
}

function startRest(seconds) {
  if (S.cardioRunning) { alert('Bitte zuerst Cardio beenden.'); return; }
  unlockAudio();
  restSeconds = seconds;
  restEnd = Date.now() + seconds * 1000;
  lastRestSecond = seconds;
  restFinishedAnnounced = false;
  S.rest = {end: restEnd, seconds};
  saveState();
  announce(`Satzpause. ${seconds} Sekunden.`, {frequency: 540, vibrate: 35});
  void keepAwake();
  updateTimers();
}

function stopRest() {
  restEnd = 0;
  lastRestSecond = null;
  restFinishedAnnounced = false;
  delete S.rest;
  saveState();
  updateTimers();
  releaseWakeLockIfIdle();
}

function updateTimers() {
  const now = Date.now();
  const restRemaining = restEnd ? Math.max(0, Math.ceil((restEnd - now) / 1000)) : 0;
  if (restEnd && restRemaining === 10 && lastRestSecond !== 10) announce('Noch zehn Sekunden.', {frequency: 620});
  if (restEnd && restRemaining > 0 && restRemaining <= 3 && lastRestSecond !== restRemaining) playTone(720 + (3 - restRemaining) * 80, .1);
  if (restEnd && restRemaining === 0 && !restFinishedAnnounced) {
    restFinishedAnnounced = true;
    announce('Pause beendet. Nächster Satz.', {frequency: 880, duration: .24, vibrate: [70, 45, 70]});
    releaseWakeLockIfIdle();
  }
  lastRestSecond = restRemaining;
  $('#restTime').textContent = formatTime(restRemaining);
  $('#restLabel').textContent = restEnd && restRemaining === 0 ? 'Pause beendet' : 'Satzpause';
  $('#restStart').textContent = restSeconds + ' s Pause';
  $('#restDock').hidden = view !== 'train' || !restEnd;

  const running = S.running;
  $('#session').textContent = running ? 'Training beenden' : 'Training starten';
  $('#sessionTime').textContent = running ? formatTime((now - running.start) / 1000) : formatTime(S.dur[currentPrefix()] || 0);
  $('#activeSessionStatus').textContent = running ? 'Training läuft' : 'Bereit';
}

function activeSelectionBlocked() {
  if (S.cardioRunning) { alert('Bitte zuerst Cardio beenden.'); return true; }
  if (!S.running) return false;
  alert('Beende zuerst das laufende Training, bevor du Woche oder Trainingstag wechselst.');
  return true;
}

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.view) {
    setView(button.dataset.view);
  } else if (button.id === 'weekJump') {
    if (activeSelectionBlocked()) return;
    const week = Number(prompt('Zu welcher Trainingswoche wechseln?', S.week));
    if (Number.isSafeInteger(week) && week > 0 && week <= 10000) {
      if (week === S.week) return;
      S.week = week;
      stopRest();
      renderTraining();
    }
  } else if (button.id === 'deload') {
    if (activeSelectionBlocked()) return;
    S.deload = S.deload || {};
    S.deload[S.week] = !S.deload[S.week];
    saveState();
    renderTraining();
  } else if (button.dataset.week || button.dataset.day !== undefined) {
    if (activeSelectionBlocked()) return;
    const week = button.dataset.week ? Number(button.dataset.week) : S.week;
    const day = button.dataset.day !== undefined ? Number(button.dataset.day) : S.day;
    if (!Number.isSafeInteger(week) || week < 1 || week > 10000 || !Number.isInteger(day) || !D[day]) return;
    if (week === S.week && day === S.day) return;
    S.week = week;
    S.day = day;
    stopRest();
    saveState();
    renderTraining();
  } else if (button.dataset.pause) {
    startRest(Number(button.dataset.pause));
  } else if (button.dataset.report) {
    const entry = S.sessions.find(session => String(session.end) === button.dataset.report);
    if (entry) {
      if (S.running) {
        alert('Beende zuerst das laufende Training.');
        return;
      }
      const [week, day] = String(entry.key).split('|').map(Number);
      if (!Number.isSafeInteger(week) || week < 1 || !D[day]) return;
      S.week = week;
      S.day = day;
      stopRest();
      renderTraining();
      setView('train');
      showReport(entry);
    }
  }
});

function inputLimit(target) {
  if (target.dataset.m || target.dataset.f === 'w') return 2000;
  const match = /\|(?:v2-)?(\d+)\|\d+$/.exec(target.dataset.k || '');
  const exercise = match && D[S.day].e[Number(match[1])];
  if (!exercise) return 500;
  return isRepExercise(exercise) ? 500 : /Sek|sec/i.test(exercise[2]) ? 3600 : 10000;
}
function validateTrainingInput(target) {
  const ok = target.value.trim() === '' || numericText(target.value, inputLimit(target));
  target.setCustomValidity(ok ? '' : 'Bitte eine gültige Zahl zwischen 0 und ' + inputLimit(target) + ' eingeben.');
  target.setAttribute('aria-invalid', String(!ok));
  return ok;
}
document.addEventListener('input', event => {
  const target = event.target;
  if (target.dataset.m) {
    if (!validateTrainingInput(target)) return;
    S.mx[target.dataset.m] = target.value;
    saveState();
    return;
  }
  if (!target.dataset.k) return;
  if (target.type !== 'checkbox' && !validateTrainingInput(target)) return;
  if (target.type === 'checkbox' && target.checked && target.dataset.rest) {
    const invalid = [...target.closest('.set').querySelectorAll('input:not([type="checkbox"])')].find(input => !validateTrainingInput(input));
    if (invalid) { target.checked = false; invalid.reportValidity(); return; }
  }
  const value = S.log[target.dataset.k] || (S.log[target.dataset.k] = {});
  if (target.dataset.f === 'd') {
    if (target.checked) value.completedAt = Date.now();
    else delete value.completedAt;
  }
  value[target.dataset.f] = target.type === 'checkbox' ? target.checked : target.value;
  saveState();
  updateProgress();
  if (target.checked && target.closest('#warmupMenu')) updateWarmupProgress(true);
  if (target.checked && target.dataset.rest) startRest(Number(target.dataset.rest));
});
document.addEventListener('change', event => {
  const target = event.target;
  if (target.dataset && (target.dataset.m || target.dataset.k && target.type !== 'checkbox') && !validateTrainingInput(target)) target.reportValidity();
});

$('#session').onclick = () => {
  if (S.cardioRunning) { alert('Bitte zuerst Cardio beenden.'); return; }
  unlockAudio();
  if (S.running) {
    const running = S.running;
    const end = Date.now();
    const seconds = Math.max(1, Math.round((end - running.start) / 1000));
    const report = measurePerformance(running, seconds);
    if (!report.sets && !confirm('Keine absolvierten Kraftsätze erfasst. Training trotzdem ohne Kalorienschätzung speichern?')) return;
    S.dur[running.key] = seconds;
    const entry = {key: running.key, start: running.start, end, seconds, report};
    S.sessions.push(entry);
    delete S.running;
    restEnd = 0;
    delete S.rest;
    showReport(entry);
    saveState();
    announce('Training abgeschlossen. Starke Arbeit.', {frequency: 920, duration: .28, vibrate: [90, 60, 90]});
    releaseWakeLockIfIdle();
  } else {
    hideReport();
    S.running = {key: currentPrefix(), start: Date.now(), before: Object.keys(S.log).filter(key => S.log[key]?.d)};
    saveState();
    announce(`Training gestartet. ${D[S.day].n}.`, {frequency: 720, vibrate: 45});
    void keepAwake();
  }
  updateTimers();
};

$('#restStart').onclick = () => startRest(restSeconds);
$('#quickRest').onclick = () => startRest(90);
$('#restStop').onclick = stopRest;
$('#reset').onclick = () => {
  if (S.running || S.cardioRunning) {
    alert('Beende zuerst das laufende Training.');
    return;
  }
  if (!confirm('Alle Übungseinträge, Zeitmessungen und gespeicherten Berichte dieses Trainingstags endgültig löschen? Exportiere vorher ein Backup.')) return;
  const key = currentPrefix();
  Object.keys(S.log).filter(k => k.startsWith(key + '|')).forEach(k => delete S.log[k]);
  delete S.dur[key];
  S.sessions = S.sessions.filter(entry => entry.key !== key);
  stopRest();
  warmupOpen.delete(currentPrefix());
  saveState();
  renderTraining();
};

function renderMaxes() {
  $('#maxes').innerHTML = [['bp', 'Bankdrücken'], ['pp', 'Push Press']].map(([key, name]) => `<label class="set"><span>${name}</span><input class="rm" data-m="${key}" inputmode="decimal" value="${escapeHtml(S.mx[key])}" placeholder="kg"><span>kg</span></label>`).join('');
}

$('#export').onclick = () => {
  const link = document.createElement('a');
  const backup = storageReadFailed ? localStorage.getItem(STORAGE_KEY) : JSON.stringify(S, null, 2);
  const url = URL.createObjectURL(new Blob([backup ?? ''], {type: 'application/json'}));
  link.href = url;
  link.download = 'gridiron-training-backup.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

$('#import').onclick = () => {
  if (activeSelectionBlocked()) return;
  $('#file').click();
};
$('#file').onchange = async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const value = JSON.parse(await file.text());
    if (!validState(value)) throw new Error('Ungültiges Backup');
    if (S.running || S.cardioRunning) throw new Error('Training läuft');
    if (confirm('Lokale Daten durch dieses Backup ersetzen?')) {
      const previous = S;
      try {
        loadState(value);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(S));
      } catch (error) { S = previous; throw error; }
      storageReadFailed = false;
      warmupOpen.clear();
      syncRestFromState();
      saveState();
      syncSettings();
      renderMaxes();
      renderTraining();
    }
  } catch {
    alert('Backup konnte nicht gelesen werden.');
  } finally {
    $('#file').value = '';
  }
};

function recommendIntensity(report, seconds) {
  const minutes = Math.max(seconds / 60, 1);
  const density = report.volume / minutes;
  const repRate = report.reps / minutes;
  const setRate = report.sets / minutes;
  const mass = massValue(report.mass);
  const score = (mass ? density / mass : 0) + repRate * .15 + setRate * .8;
  const met = score >= 3.2 ? 6 : score >= 1.7 ? 5 : 3.5;
  return {met, density, repRate, score};
}

function syncRestFromState() {
  restEnd = Number(S.rest?.end) || 0;
  restSeconds = Number(S.rest?.seconds) || 90;
  lastRestSecond = null;
  restFinishedAnnounced = restEnd > 0 && restEnd <= Date.now();
  updateTimers();
  if (S.running || S.cardioRunning || restEnd > Date.now()) void keepAwake();
  else releaseWakeLockIfIdle();
}

function measurePerformance(running, seconds) {
  const [week, day] = running.key.split('|').map(Number);
  let sets = 0;
  let reps = 0;
  let volume = 0;
  D[day].e.forEach((exercise, exerciseIndex) => {
    const setCount = S.deload?.[week] ? Math.min(2, exercise[1]) : exercise[1];
    for (let setIndex = 0; setIndex < setCount; setIndex++) {
      const key = exerciseKey(week, day, exerciseIndex, setIndex);
      const value = readLog(key);
      if (!value.d || running.before?.includes(key) && !(value.completedAt >= running.start)) continue;
      sets++;
      const recordedReps = safeNumber(value.r, 500);
      const weight = safeNumber(value.w, 2000);
      if (isRepExercise(exercise) && recordedReps > 0) {
        reps += recordedReps;
        if (weight > 0 && Number.isFinite(weight)) volume += weight * recordedReps;
      }
    }
  });
  const report = {sets, reps, volume, mass: massValue(S.mass)};
  const recommendation = recommendIntensity(report, seconds);
  return {...report, met: recommendation.met, recommendedMet: recommendation.met, density: recommendation.density, performanceScore: recommendation.score};
}

function showReport(entry) {
  const report = {sets: 0, reps: 0, volume: 0, mass: null, ...entry.report};
  report.mass = massValue(report.mass);
  entry.report = report;
  const recommendation = recommendIntensity(report, entry.seconds);
  report.recommendedMet = [3.5, 5, 6].includes(Number(report.recommendedMet)) ? Number(report.recommendedMet) : recommendation.met;
  report.met = [3.5, 5, 6].includes(Number(report.met)) ? Number(report.met) : report.recommendedMet;
  report.density = Number.isFinite(Number(report.density)) ? Number(report.density) : recommendation.density;
  const minutes = Math.max(1, Math.round(entry.seconds / 60));
  const intensityName = value => ({'3.5': 'Normal', '5': 'Anstrengend', '6': 'Sehr intensiv'})[String(value)] || 'Normal';
  const element = $('#report');
  element.hidden = false;
  element.innerHTML = `
    <p class="eyebrow">POST GAME REPORT</p>
    <h2>Training abgeschlossen</h2>
    <p class="muted">Woche ${escapeHtml(String(entry.key).split('|')[0])} · ${escapeHtml(D[String(entry.key).split('|')[1]]?.n || 'Training')}</p>
    <button id="closeReport" type="button">Bericht schließen</button>
    <strong id="kcal"></strong>
    <p class="muted" id="range"></p>
    <div id="reportMassPanel" hidden><label>Gewicht für diese Einheit (kg)<input id="reportMass" type="number" min="30" max="300" step="0.1" inputmode="decimal" placeholder="z. B. 85"></label><button id="saveReportMass" type="button">Gewicht übernehmen</button></div>
    <div class="report-stats">
      <div class="report-stat"><strong>${minutes}</strong><span>Minuten</span></div>
      <div class="report-stat"><strong>${escapeHtml(report.sets)}</strong><span>Sätze</span></div>
      <div class="report-stat"><strong>${escapeHtml(report.reps)}</strong><span>Wdh.</span></div>
      <div class="report-stat"><strong>${Math.round(report.volume).toLocaleString('de-DE')}</strong><span>kg Last</span></div>
    </div>
    <label>Intensität inklusive Pausen
      <select id="met">
        <option value="3.5">Normal · 3,5 MET</option>
        <option value="5">Anstrengend · 5 MET</option>
        <option value="6">Sehr intensiv · 6 MET</option>
      </select>
    </label>
    <p class="muted" id="performanceHint"></p>
    <textarea id="yazio" readonly aria-label="Kopierbarer YAZIO-Bericht"></textarea>
    <div class="button-row"><button class="primary" id="copyReport">Für YAZIO kopieren</button><button id="copyKcal">Nur kcal kopieren</button></div>
    <p id="copyStatus" role="status"></p>`;
  $('#closeReport').onclick = hideReport;
  $('#met').value = String(report.met);

  const update = () => {
    report.met = Number($('#met').value);
    const canEstimate = report.sets > 0 && massValue(report.mass) !== null;
    const caloriesFor = met => Math.round(Math.max(0, met - 1) * 3.5 * report.mass / 200 * entry.seconds / 60);
    report.kcal = canEstimate ? caloriesFor(report.met) : null;
    $('#reportMassPanel').hidden = !report.sets || massValue(report.mass) !== null;
    $('#kcal').textContent = canEstimate ? '≈ ' + report.kcal + ' aktive kcal' : 'Keine Kalorienschätzung';
    $('#range').textContent = !report.sets ? 'Keine absolvierten Kraftsätze erfasst.' : !massValue(report.mass) ? 'Bitte dein Gewicht für diese Einheit eintragen.' : 'Orientierung · ' + caloriesFor(3.5) + ' bis ' + caloriesFor(6) + ' kcal';
    $('#performanceHint').textContent = canEstimate ? 'Vorschlag aus Gewichten, Wiederholungen und Zeit: ' + intensityName(report.recommendedMet) + '. Trainingsdichte ' + Math.round(report.density).toLocaleString('de-DE') + ' kg pro Minute. Die Berechnung bleibt eine Schätzung.' : '';
    $('#yazio').value = 'GRIDIRON Krafttraining | ' + minutes + ' Min. | ' + (canEstimate ? report.kcal + ' aktive kcal (geschätzt)' : 'keine Kalorienschätzung') + ' | ' + report.sets + ' Sätze | ' + report.reps + ' Wdh. | ' + Math.round(report.volume) + ' kg Last' + (canEstimate ? ' | Intensität ' + intensityName(report.met) : '');
    $('#copyKcal').disabled = !canEstimate;
    $('#met').disabled = !canEstimate;
    saveState();
  };
  $('#met').onchange = update;
  $('#saveReportMass').onclick = () => {
    const mass = massValue($('#reportMass').value);
    if (mass === null) { $('#reportMass').reportValidity(); return; }
    report.mass = mass;
    if (massValue(S.mass) === null) { S.mass = mass; $('#bodyMass').value = mass; }
    const next = recommendIntensity(report,entry.seconds);
    report.recommendedMet = next.met;
    report.performanceScore = next.score;
    $('#met').value = String(next.met);
    update();
  };
  update();

  const copy = async value => {
    try {
      await navigator.clipboard.writeText(value);
      if ($('#copyStatus')) $('#copyStatus').textContent = 'Kopiert. Du kannst den Wert jetzt in YAZIO eintragen.';
    } catch {
      if ($('#copyStatus')) $('#copyStatus').textContent = 'Automatisches Kopieren nicht verfügbar.';
      window.prompt('Bitte diesen Wert manuell kopieren:', value);
    }
  };
  $('#copyKcal').onclick = () => { if (report.kcal !== null) copy(String(report.kcal)); };
  $('#copyReport').onclick = () => copy($('#yazio').value);
  element.scrollIntoView({behavior: 'smooth', block: 'center'});
}

function syncSettings() {
  $('#seasonPhase').value = S.phase;
  $('#bodyMass').value = massValue(S.mass) ?? '';
  $('#soundEnabled').checked = S.sound;
  syncCardio();
}

function changeSeasonPhase(phase) {
  if (activeSelectionBlocked() || !SEASON_PHASES.includes(phase)) {
    $('#seasonPhase').value = S.phase;
    $('#quickSeasonPhase').value = S.phase;
    return;
  }
  S.phase = phase;
  $('#seasonPhase').value = phase;
  $('#quickSeasonPhase').value = phase;
  saveState();
  renderTraining();
}
$('#seasonPhase').onchange = () => changeSeasonPhase($('#seasonPhase').value);
$('#quickSeasonPhase').onchange = () => changeSeasonPhase($('#quickSeasonPhase').value);
$('#bodyMass').onchange = () => {
  const input = $('#bodyMass');
  if (input.value === '') { delete S.mass; saveState(); return; }
  const value = massValue(input.value);
  if (value !== null) { S.mass = value; saveState(); }
  else { input.reportValidity(); input.value = massValue(S.mass) ?? ''; }
};

$('#soundEnabled').onchange = () => {
  S.sound = $('#soundEnabled').checked;
  saveState();
  if (S.sound) {
    unlockAudio();
    announce('Ton und Ansagen sind aktiv.', {frequency: 720});
    $('#soundStatus').textContent = 'Ton und Ansagen sind aktiv.';
  } else {
    window.speechSynthesis?.cancel();
    $('#soundStatus').textContent = 'Ton und Ansagen sind ausgeschaltet.';
  }
};

$('#soundTest').onclick = () => {
  unlockAudio();
  if (!S.sound) {
    $('#soundStatus').textContent = 'Aktiviere zuerst den Ton.';
    return;
  }
  announce('GRIDIRON ist bereit.', {frequency: 760, vibrate: 40});
  $('#soundStatus').textContent = 'Testsignal und Ansage wurden abgespielt.';
};

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    updateTimers();
    void keepAwake();
  }
});

window.addEventListener('storage', event => {
  if (event.key !== STORAGE_KEY || !event.newValue) return;
  try {
    const previousKey = currentPrefix();
    const reportWasOpen = !$('#report').hidden;
    loadState(JSON.parse(event.newValue));
    storageReadFailed = false;
    syncRestFromState();
    syncSettings();
    renderMaxes();
    renderTraining({preserveReport: reportWasOpen && previousKey === currentPrefix() && !S.running});
    if (view === 'history') renderStats();
  } catch {
    // Keep the current in-memory state if another tab contains invalid data.
  }
});


const cardioModes = {
  run: ['Outdoor-Laufen',25,120,120,6,'Flache, sichere Strecke; lockeres Einlaufen, kurze Schritte. Gehen als Pause möglich.'],
  treadmill: ['Laufband',25,60,120,6,'Sicherheitsclip nutzen, Tempo schrittweise ändern; keine maximalen Sprints.'],
  row: ['Rudergerät',20,120,90,6,'Beine–Rumpf–Arme, Rückweg umgekehrt. Locker etwa 18–24 Schläge/min, Technik vor Tempo.'],
  bike: ['Fahrrad / Ergometer',30,120,120,6,'Sattel einstellen, gleichmäßig treten, Widerstand passend zur Technik.'],
  air: ['AirBike',15,20,100,6,'Kontrolliert beschleunigen, in der Pause sehr locker treten.'],
  step: ['Stepper',20,60,120,6,'Aufrecht bleiben, nicht auf den Griffen abstützen.'],
  cross: ['Crosstrainer',25,120,120,6,'Gleichmäßiger Bewegungsablauf, Widerstand kontrolliert erhöhen.'],
  field: ['Football / Sprints',0,0,0,0,'Nur auf sicherem, ebenem Platz mit geeigneten Schuhen. Nach dynamischem Warm-up progressive Beschleunigungen; bei Technik- oder Tempoverlust stoppen.']
};
const cardioPlanLabels = {easy:'Grundlagenausdauer',recovery:'Regeneration',interval:'Intervalle',speed:'Beschleunigung / Speed',repeat:'Repeated Sprints'};
function cardioTemplate(mode, plan) {
  const m = cardioModes[mode] || cardioModes.run;
  const stages = [];
  const add = (label,sec) => stages.push({label,sec});
  if (mode === 'field') {
    add('Dynamisches Warm-up + progressive Steigerungen',900);
    const count = plan === 'speed' ? 5 : 6;
    for(let i=1;i<=count;i++) {
      add((plan === 'speed' ? 'Beschleunigung 10–20 m' : 'Sprint 15–20 m')+' · '+i+'/'+count+' (nach Distanz stoppen)',6);
      if(i<count) add('Gehen / Erholung',plan === 'speed' ? 120 : 45);
    }
    add('Ausgehen / Cool-down',300);
  } else {
    add('Locker aufwärmen',300);
    if(plan === 'interval') {
      for(let i=1;i<=m[4];i++){add('Belastung '+i+'/'+m[4]+' · RPE 7–8',m[2]);add('Locker erholen · RPE 2–3',m[3]);}
    } else add(plan === 'recovery' ? 'Sehr locker · RPE 2–3' : 'Gleichmäßig · RPE 4–6', (plan === 'recovery' ? 10 : m[1])*60);
    add('Cool-down',300);
  }
  return stages;
}
function cardioOptions() {
  const mode = $('#cardioMode').value;
  const previous = $('#cardioPlan').value;
  const options = mode === 'field' ? ['speed','repeat'] : ['easy','recovery','interval'];
  $('#cardioPlan').innerHTML = options.map(k=>'<option value="'+k+'">'+cardioPlanLabels[k]+'</option>').join('');
  if(options.includes(previous)) $('#cardioPlan').value=previous;
}
function cardioGuide() {
  const mode=$('#cardioMode').value, plan=$('#cardioPlan').value;
  const stages=cardioTemplate(mode,plan);
  const detail=mode==='field' ? (plan==='speed'?'5 × 10–20 m, 2 Min. Pause; schnell, technisch sauber, nicht erschöpft.':'6 × 15–20 m, 45 Sek. Pause; zunächst submaximal, nur bei ausreichender Vorbereitung schneller.') : (plan==='interval'?cardioModes[mode][4]+' × '+formatTime(cardioModes[mode][2])+' Belastung / '+formatTime(cardioModes[mode][3])+' locker. Als Einstieg 3–4 Wiederholungen.':(plan==='easy'?cardioModes[mode][1]+' Min. gleichmäßig, RPE 4–6.':'10 Min. sehr locker, RPE 2–3.'));
  $('#cardioGuide').innerHTML='<p><strong>'+escapeHtml(detail)+'</strong></p><p>'+escapeHtml(cardioModes[mode][5])+'</p><p>Warm-up '+(mode==='field'?'15':'5')+' Min. · Cool-down 5 Min. · Gesamt ca. '+Math.round(stages.reduce((s,x)=>s+x.sec,0)/60)+' Min.</p>';
}
function syncCardio() {
  $('#cardioEnabled').checked=S.cardioEnabled;
  $('#cardioNav').hidden=!S.cardioEnabled;
  $('#setupCardioOpen').hidden=!S.cardioEnabled;
  $('#homeCardioAction').textContent=S.cardioEnabled?'Conditioning Center öffnen':'Cardio aktivieren';
  $('#homeCardioState').textContent=S.cardioEnabled?'Aktiv · auch unten im Hauptmenü verfügbar':'Kostenloses Zusatzmodul · kein Pflichttraining';
  if(!S.cardioEnabled && view==='cardio') setView('home');
  if(S.cardioEnabled && view==='cardio') renderCardio();
}
function renderCardio() {
  const running=S.cardioRunning;
  restoreCardioDraft();
  $('#cardioSeason').textContent = S.deload?.[S.week] ? 'Deload: nur lockere Einheiten oder Pause.' : S.phase==='in' ? 'In-Season: Frische vor dem Spiel; zusätzliches intensives Training nur bei ausreichender Erholung.' : S.phase==='pre' ? 'Pre-Season: Platztraining berücksichtigen, harte Einheiten gezielt dosieren.' : 'Off-Season: Grundlagen aufbauen, danach Intervalle und Sprints dosiert ergänzen.';
  if(running && cardioModes[running.mode]) {$('#cardioMode').value=running.mode;cardioOptions();$('#cardioPlan').value=running.plan;}
  $('#cardioMode').disabled=$('#cardioPlan').disabled=Boolean(running);
  $('#cardioStart').hidden=Boolean(running);
  $('#cardioStop').hidden=$('#cardioCancel').hidden=!running;
  $('#cardioForm').querySelector('button').disabled=Boolean(running);
  $('#cardioDiscardDraft').hidden = !S.cardioDraft || Boolean(running);
  cardioGuide();
  const entries=S.cardioSessions.slice().reverse();
  $('#cardioHistory').innerHTML=entries.length?entries.map(e=>'<article class="cardio-entry"><strong>'+escapeHtml(cardioModes[e.mode]?.[0] || e.mode)+' · '+escapeHtml(cardioPlanLabels[e.plan]||e.plan)+'</strong><p>'+escapeHtml(new Date(e.end).toLocaleDateString('de-DE'))+' · '+escapeHtml(e.minutes)+' Min.'+(e.distance!=null?' · '+escapeHtml(e.distance)+' km':'')+(e.pulse!=null?' · Ø '+escapeHtml(e.pulse)+' bpm':'')+(e.rpe!=null?' · RPE '+escapeHtml(e.rpe):'')+'</p><p>'+escapeHtml(e.note||'')+'</p>'+(e.kcal!=null?'<p>'+escapeHtml(e.kcal)+' aktive kcal (Geräteangabe)</p>':'')+'</article>').join(''):'<p>Noch keine Cardio-Einheiten gespeichert.</p>';
  if (!running) {
    $('#cardioStage').textContent = S.cardioDraft?.end ? 'Timer beendet · Werte prüfen und speichern' : 'Bereit';
    $('#cardioClock').textContent = '0:00';
    $('#cardioElapsed').textContent = '';
  }
  tickCardio();
}
let lastCardioStage = null;
function restoreCardioDraft() {
  const d = S.cardioDraft;
  if (d && validCardioChoice(d.mode,d.plan)) {
    $('#cardioMode').value = d.mode;
    cardioOptions();
    $('#cardioPlan').value = d.plan;
  }
  for (const id of CARDIO_FIELDS) $('#' + id).value = d?.fields?.[id] ?? '';
}
function captureCardioDraft(end = S.cardioDraft?.end) {
  const fields = Object.fromEntries(CARDIO_FIELDS.map(id => [id, $('#' + id).value]));
  S.cardioDraft = {mode: $('#cardioMode').value, plan: $('#cardioPlan').value, fields, ...(end ? {end} : {})};
}
function saveCardioDraft() {
  captureCardioDraft();
  const saved = saveState();
  $('#cardioDiscardDraft').hidden = Boolean(S.cardioRunning);
  $('#cardioStatus').textContent = saved ? 'Entwurf lokal gespeichert.' : 'Entwurf nicht gespeichert. Bitte Backup exportieren.';
}
function tickCardio() {
  const r=S.cardioRunning;
  if(!r) { lastCardioStage = null; return; }
  const elapsed=Math.max(0,Math.floor((Date.now()-r.start)/1000));
  let remaining=elapsed, stage=null, index=0;
  for(const item of r.stages){if(remaining<item.sec){stage=item;break;}remaining-=item.sec;index++;}
  $('#cardioStage').textContent=stage?stage.label:'Vorlage beendet · Einheit speichern';
  $('#cardioClock').textContent=formatTime(stage?stage.sec-remaining:0);
  $('#cardioElapsed').textContent='Gesamt '+formatTime(elapsed);
  const marker = r.start + '|' + index;
  if (!document.hidden && marker !== lastCardioStage) {
    lastCardioStage = marker;
    announce(stage ? stage.label : 'Cardio-Vorlage beendet. Einheit speichern.', {frequency: stage ? 720 : 920, vibrate: 50});
  }
}
$('#cardioMode').innerHTML=Object.entries(cardioModes).map(([k,m])=>'<option value="'+k+'">'+m[0]+'</option>').join('');
cardioOptions();
$('#cardioMode').onchange=()=>{cardioOptions();cardioGuide();if(S.cardioDraft)saveCardioDraft();};
$('#cardioPlan').onchange=()=>{cardioGuide();if(S.cardioDraft)saveCardioDraft();};
$('#cardioForm').addEventListener('input', saveCardioDraft);
$('#cardioForm').addEventListener('change', saveCardioDraft);
$('#cardioEnabled').onchange=()=>{if(S.cardioRunning){$('#cardioEnabled').checked=true;alert('Bitte zuerst Cardio beenden.');return;}S.cardioEnabled=$('#cardioEnabled').checked;saveState();syncCardio();};
$('#homeCardioAction').onclick=()=>{
  if(!S.cardioEnabled){ S.cardioEnabled=true; saveState(); syncCardio(); }
  setView('cardio');
};
$('#cardioStart').onclick=()=>{
  if(S.running || S.cardioRunning || restEnd>Date.now()){alert('Bitte zuerst die laufende Einheit oder Satzpause beenden.');return;}
  if(S.cardioDraft?.end || safeNumber(S.cardioDraft?.fields?.cardioMinutes,600)>0){alert('Bitte den vorhandenen Cardio-Entwurf zuerst speichern oder verwerfen.');return;}
  const mode=$('#cardioMode').value,plan=$('#cardioPlan').value;
  unlockAudio();
  S.cardioRunning={mode,plan,start:Date.now(),stages:cardioTemplate(mode,plan)};
  captureCardioDraft();
  saveState();renderCardio();
  void keepAwake();
};
$('#cardioStop').onclick=()=>{
  const r=S.cardioRunning;if(!r)return;
  const end=Date.now();
  $('#cardioMinutes').value=String(Math.max(.1,Math.round((end-r.start)/6000)/10));
  captureCardioDraft(end);
  delete S.cardioRunning;
  const saved=saveState();renderCardio();
  $('#cardioStatus').textContent=saved?'Timer beendet · Entwurf lokal gesichert.':'Entwurf nicht gespeichert. Bitte Backup exportieren.';
  releaseWakeLockIfIdle();
};
$('#cardioCancel').onclick=()=>{
  if(!confirm('Cardio-Timer ohne Speicherung abbrechen?'))return;
  delete S.cardioRunning;
  if(S.cardioDraft && !Object.values(S.cardioDraft.fields).some(Boolean))delete S.cardioDraft;
  saveState();renderCardio();releaseWakeLockIfIdle();
};
$('#cardioDiscardDraft').onclick=()=>{
  if(S.cardioRunning || !confirm('Nicht abgeschlossenen Cardio-Entwurf verwerfen?'))return;
  delete S.cardioDraft;
  saveState();renderCardio();
  $('#cardioStatus').textContent='Entwurf verworfen.';
};
$('#cardioForm').onsubmit=event=>{
  event.preventDefault();if(S.cardioRunning||S.running){alert('Bitte laufendes Training zuerst beenden.');return;}
  if(!$('#cardioForm').checkValidity()){$('#cardioForm').reportValidity();return;}
  const read=id=>$(id).value===''?null:Number($(id).value);
  const minutes=read('#cardioMinutes');if(!Number.isFinite(minutes)||minutes<=0)return;
  const entry={mode:$('#cardioMode').value,plan:$('#cardioPlan').value,end:S.cardioDraft?.end || Date.now(),minutes,distance:read('#cardioDistance'),pulse:read('#cardioPulse'),rpe:read('#cardioRpe'),note:$('#cardioNote').value,kcal:read('#cardioKcal')};
  captureCardioDraft();
  const draft=S.cardioDraft;
  S.cardioSessions.push(entry);delete S.cardioDraft;
  if(!saveState()){
    S.cardioSessions.pop();S.cardioDraft=draft;
    $('#cardioStatus').textContent='Speichern fehlgeschlagen. Entwurf bleibt erhalten. Bitte Backup exportieren.';
    return;
  }
  $('#cardioForm').reset();renderCardio();$('#cardioStatus').textContent='Cardio gespeichert.';
};
setInterval(tickCardio,250);

syncSettings();
renderMaxes();
renderTraining();
restoreCardioDraft();
setView('home');
if (storageReadFailed) $('#storageStatus').textContent = 'Altdaten geschützt. Bitte zuerst Backup exportieren.';
void keepAwake();
setInterval(updateTimers, 250);

// V6.4: explicit activation, no automatic reload during a workout.
function initUpdates() {
  const status = $('#updateStatus');
  const check = $('#checkUpdate');
  const banner = $('#updateBanner');
  const apply = $('#applyUpdate');
  let registration;
  let checking = false;
  let applying = false;
  let lastCheck = 0;
  let controllerChanged = false;
  let notesWorker = null;
  async function loadUpcomingNotes(worker) {
    notesWorker = worker;
    $('#upcomingNotes').hidden = true;
    try {
      const response = await fetch('./release-notes.json', {cache: 'no-store'});
      if (!response.ok) return;
      const notes = await response.json();
      if (registration?.waiting !== worker || notesWorker !== worker || typeof notes.version !== 'string' || !Array.isArray(notes.changes)) return;
      $('#upcomingVersion').textContent = 'Aktuell veröffentlichte Hinweise: V' + notes.version;
      const list = $('#upcomingChanges');
      list.replaceChildren(...notes.changes.filter(x => typeof x === 'string').map(change => {
        const li = document.createElement('li'); li.textContent = change; return li;
      }));
      $('#upcomingNotes').hidden = !list.children.length;
    } catch { /* Offline updates remain usable without release notes. */ }
  }
  const safe = () => !S.running && !S.cardioRunning && restEnd <= Date.now();
  function refresh() {
    const waiting = registration?.waiting;
    if (waiting && waiting !== notesWorker) void loadUpcomingNotes(waiting);
    if (!waiting) { notesWorker = null; $('#upcomingNotes').hidden = true; }
    banner.hidden = !waiting && !controllerChanged;
    apply.disabled = applying || !safe();
    $('#updateBannerText').textContent = !safe()
      ? 'Beende zuerst dein Training und die Satzpause.'
      : 'Deine lokal gespeicherten Trainingsdaten bleiben erhalten.';
    apply.textContent = applying ? 'Aktualisiere …' : 'Jetzt aktualisieren';
    if (waiting && !applying) status.textContent = 'Neues Update verfügbar.';
  }
  async function search(manual = false) {
    if (!registration || checking || applying) return;
    if (!manual && Date.now() - lastCheck < 60000) return;
    checking = true;
    check.disabled = true;
    lastCheck = Date.now();
    status.textContent = 'Suche nach Updates …';
    try {
      await registration.update();
      if (manual && registration.waiting) void loadUpcomingNotes(registration.waiting);
      status.textContent = registration.waiting || controllerChanged
        ? 'Neues Update verfügbar.'
        : registration.installing ? 'Update wird vorbereitet …' : 'Kein neues Update gefunden.';
    } catch {
      status.textContent = 'Update-Suche nicht möglich. Prüfe deine Internetverbindung.';
    } finally {
      checking = false;
      check.disabled = false;
      refresh();
    }
  }
  function persistBeforeReload() {
    try {
      if (storageReadFailed) throw new Error('Altdaten geschützt');
      localStorage.setItem(STORAGE_KEY, JSON.stringify(S));
      return true;
    } catch {
      status.textContent = 'Speichern fehlgeschlagen. Bitte zuerst Backup exportieren.';
      $('#updateBannerText').textContent = status.textContent;
      return false;
    }
  }
  check.onclick = () => void search(true);
  apply.onclick = () => {
    if (!safe() || applying || !persistBeforeReload()) return;
    if (controllerChanged) { location.reload(); return; }
    if (!registration?.waiting) return;
    applying = true;
    refresh();
    registration.waiting.postMessage({type: 'ACTIVATE_UPDATE'});
    setTimeout(() => {
      if (!controllerChanged) {
        applying = false;
        refresh();
        status.textContent = 'Aktivierung noch nicht bestätigt. Bitte erneut versuchen.';
      }
    }, 15000);
  };
  if (!('serviceWorker' in navigator) || !window.isSecureContext) {
    status.textContent = 'Offline-Modus und Updates werden in diesem Browser nicht unterstützt.';
    check.disabled = true;
    return;
  }
  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return; }
    controllerChanged = true;
    if (applying && safe() && persistBeforeReload()) { location.reload(); return; }
    applying = false;
    refresh();
  });
  navigator.serviceWorker.register('./sw.js', {updateViaCache: 'none'}).then(reg => {
    registration = reg;
    function observe(worker) {
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' || worker.state === 'activated') refresh();
        if (worker.state === 'redundant' && !reg.waiting) status.textContent = 'Update konnte nicht vorbereitet werden.';
      });
    }
    reg.addEventListener('updatefound', () => observe(reg.installing));
    observe(reg.installing);
    status.textContent = 'Update-Suche bereit.';
    refresh();
    void search();
  }).catch(() => {
    status.textContent = 'Offline-Modus konnte nicht gestartet werden.';
    check.disabled = true;
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { refresh(); void search(); }
  });
  window.addEventListener('online', () => void search(true));
  setInterval(refresh, 1000);
}
initUpdates();

/* V6.14: locally acknowledged usage information, independent of training backups. */
const usageNotice = $('#usageNotice');
const usageKey = 'gridiron-usage-notice-v1';
function openUsageNotice() {
  if (usageNotice.open) return;
  if (typeof usageNotice.showModal === 'function') usageNotice.showModal();
  else usageNotice.setAttribute('open','');
}
usageNotice.addEventListener('cancel', event => event.preventDefault());
$('#ackUsage').onclick = () => {
  try { localStorage.setItem(usageKey, 'seen'); } catch { /* Show again on next launch if storage is unavailable. */ }
  if (typeof usageNotice.close === 'function') usageNotice.close();
  else usageNotice.removeAttribute('open');
};
$('#reviewNotice').onclick = openUsageNotice;
$('#legalLink').addEventListener('click', () => requestAnimationFrame(() => { $('#legalInfo').open = true; $('#imprint').open = true; $('#legalInfo').scrollIntoView({block:'start'}); }));
try { if (localStorage.getItem(usageKey) !== 'seen') openUsageNotice(); }
catch { openUsageNotice(); }

/* Explicit, local-only reset. No reset occurs during installation. */
$('#deleteLocalTraining').onclick = () => {
  if (S.running || S.cardioRunning || restEnd > Date.now()) { alert('Bitte beende zuerst die laufende Einheit oder Satzpause.'); return; }
  if (!confirm('Alle lokalen Kraft- und Cardio-Trainingsdaten und Einstellungen zurücksetzen? Exportiere vorher ein Backup.')) return;
  if (prompt('Zum endgültigen Zurücksetzen bitte LÖSCHEN eingeben:') !== 'LÖSCHEN') return;
  const clean = defaultState();
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(clean)); }
  catch { alert('Zurücksetzen fehlgeschlagen. Es wurden keine Änderungen im Arbeitsspeicher vorgenommen.'); return; }
  S = clean;
  storageReadFailed = false;
  warmupOpen.clear();
  hideReport();
  $('#cardioForm').reset();
  $('#cardioStage').textContent = 'Bereit';
  $('#cardioClock').textContent = '0:00';
  $('#cardioElapsed').textContent = '';
  $('#cardioStatus').textContent = '';
  syncRestFromState();
  syncSettings();
  renderMaxes();
  renderTraining();
  renderCardio();
  updateHome();
  $('#storageStatus').textContent = 'Lokale Trainingsdaten und Einstellungen zurückgesetzt.';
};
