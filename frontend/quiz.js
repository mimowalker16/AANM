import { createAnswerQueue } from './quiz-save-queue.js';
import { describeTime, formatProgress } from './quiz-ui.js';

const $ = id => document.getElementById(id);
const api = window.AANM_API_BASE;
const quizId = new URLSearchParams(location.search).get('id');
const storageKey = `aanm-quiz-${quizId}`;
let attempt = null, pendingStart = null, timer = null, quiz = null, finishing = false;

async function request(path, options = {}) {
    const response = await fetch(`${api}/api/quizzes${path}`, {
        ...options,
        headers: { 'Content-Type': 'application/json', ...(attempt ? { Authorization: `Bearer ${attempt.token}` } : {}), ...options.headers }
    });
    const body = await response.json();
    if (!response.ok) { const error = Error(body.message || 'Une erreur est survenue.'); error.status = response.status; throw error; }
    return body.data;
}
function message(text, kind = 'error') { const node = $('message'); node.textContent = text || ''; node.hidden = !text; node.dataset.kind = kind; }
function setStep(name) {
    for (const [id, step] of [['stepIdentity', 'identity'], ['stepVerification', 'verification'], ['stepTest', 'test']]) {
        if (step === name) $(id).setAttribute('aria-current', 'step'); else $(id).removeAttribute('aria-current');
    }
}
function show(id) { for (const name of ['intro', 'test', 'result']) $(name).hidden = name !== id; message(''); }
const queue = createAnswerQueue(
    (id, value) => request(`/attempts/${attempt.id}/answer`, { method: 'PUT', body: JSON.stringify(value) }),
    error => { $('retrySave').hidden = false; $('saveStatus').textContent = `Enregistrement impossible : ${error.message} Vos réponses restent dans cette page ; réessayez.`; }
);
function updateProgress() {
    const fields = [...$('questions').querySelectorAll('.quiz-question')];
    const answered = fields.filter(field => field.querySelector('input:checked') || field.querySelector('textarea')?.value.trim()).length;
    const progress = formatProgress(answered, fields.length);
    $('progressLabel').textContent = progress.label;
    $('progressBar').value = progress.percent;
}
function displayResult(data) {
    clearInterval(timer); show('result');
    $('resultText').textContent = data.status === 'pending_review'
        ? 'Votre évaluation est en cours de correction. Votre résultat final vous sera envoyé par email.'
        : `Votre résultat : ${data.final_points} / ${data.max_points}. ${data.passed ? 'Évaluation réussie.' : 'Évaluation non réussie.'}`;
    sessionStorage.removeItem(storageKey);
    $('resultTitle').focus?.();
}
function render(data) {
    if (data.status !== 'in_progress') { displayResult(data); return; }
    show('test'); setStep('test');
    $('testTitle').textContent = quiz?.title || 'Votre évaluation';
    const root = $('questions'); root.replaceChildren();
    for (const [index, question] of data.questions.entries()) {
        const field = document.createElement('fieldset'); field.className = 'quiz-question';
        const legend = document.createElement('legend'); legend.textContent = `${index + 1}. ${question.prompt} (${question.points} points)`; field.append(legend);
        const hint = document.createElement('p'); hint.className = 'question-hint';
        hint.textContent = question.question_type === 'multiple_choice' ? 'Plusieurs réponses possibles.' : question.question_type === 'single_choice' ? 'Choisissez une réponse.' : 'Rédigez votre réponse.';
        field.append(hint);
        if (question.question_type === 'free_text') {
            const input = document.createElement('textarea'); input.value = question.answer?.free_text || ''; input.maxLength = 10000; input.setAttribute('aria-label', question.prompt); input.placeholder = 'Votre réponse';
            input.addEventListener('input', () => { updateProgress(); schedule(question.id, { question_id: question.id, free_text: input.value }); }); field.append(input);
        } else {
            for (const option of question.options) {
                const label = document.createElement('label'); label.className = 'choice';
                const input = document.createElement('input'); input.type = question.question_type === 'single_choice' ? 'radio' : 'checkbox'; input.name = question.id; input.value = option.id; input.checked = question.answer?.selections?.includes(option.id) || false;
                input.addEventListener('change', () => { updateProgress(); schedule(question.id, { question_id: question.id, selections: [...field.querySelectorAll('input:checked')].map(item => item.value) }); });
                const text = document.createElement('span'); text.textContent = option.option_text; label.append(input, text); field.append(label);
            }
        }
        root.append(field);
    }
    updateProgress();
    const remaining = new Date(data.deadline_at) - new Date(data.server_now);
    const end = performance.now() + Math.max(0, remaining);
    clearInterval(timer);
    const tick = () => {
        const seconds = Math.max(0, Math.ceil((end - performance.now()) / 1000));
        $('timer').textContent = describeTime(seconds);
        $('timer').parentElement.dataset.warning = String(seconds <= 60);
        if (!seconds) { clearInterval(timer); finish(true); }
        return seconds;
    };
    if (tick() > 0) timer = setInterval(tick, 1000);
}
function schedule(id, value) { queue.set(id, value); $('saveStatus').textContent = 'Enregistrement…'; clearTimeout(schedule.wait); schedule.wait = setTimeout(flush, 400); }
async function flush() { clearTimeout(schedule.wait); const saved = await queue.flush(); if (saved) { $('saveStatus').textContent = 'Réponses enregistrées'; $('retrySave').hidden = true; } return saved; }
async function finish(expired = false) {
    if (finishing) return; finishing = true; $('submit').disabled = true;
    try {
        const saved = await flush();
        if (!saved && !expired) { message('Certaines réponses ne sont pas enregistrées. Vérifiez votre connexion et réessayez.'); return; }
        displayResult(await request(`/attempts/${attempt.id}/submit`, { method: 'POST' }));
    } catch (error) { message(error.message); }
    finally { finishing = false; $('submit').disabled = false; }
}
$('identity').addEventListener('submit', async event => {
    event.preventDefault(); const button = event.submitter; button.disabled = true;
    try {
        await request(`/${quizId}/verification`, { method: 'POST', body: JSON.stringify({ email: $('email').value }) });
        $('identity').hidden = true; $('verification').hidden = false; setStep('verification');
        message('Si cette adresse est admissible, un code a été envoyé. Si vous ne le recevez pas, vérifiez l’adresse et le nombre de tentatives autorisées.', 'success');
        $('code').focus();
    } catch (error) { message(error.message); } finally { button.disabled = false; }
});
$('back').onclick = () => { $('verification').hidden = true; $('identity').hidden = false; setStep('identity'); message(''); $('email').focus(); };
$('verification').addEventListener('submit', async event => {
    event.preventDefault(); const button = event.submitter; button.disabled = true;
    try {
        const email = $('email').value.trim(), name = $('name').value.trim();
        if (!pendingStart || pendingStart.email !== email || pendingStart.full_name !== name) {
            const bytes = crypto.getRandomValues(new Uint8Array(32));
            const secret = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
            pendingStart = { starting: true, email, full_name: name, request_id: crypto.randomUUID(), attempt_secret: secret };
        }
        sessionStorage.setItem(storageKey, JSON.stringify(pendingStart));
        attempt = await request(`/${quizId}/start`, { method: 'POST', body: JSON.stringify({ ...pendingStart, code: $('code').value }) });
        sessionStorage.setItem(storageKey, JSON.stringify(attempt)); render(await request(`/attempts/${attempt.id}/state`));
    } catch (error) {
        if (attempt) { $('verification').hidden = true; message('Votre tentative a commencé. Rechargez cette page pour reprendre.'); }
        else message(error.message);
    } finally { button.disabled = false; }
});
window.addEventListener('beforeunload', event => { if (queue.size) { event.preventDefault(); event.returnValue = ''; } });
$('retrySave').onclick = () => flush();
$('submit').onclick = () => { if (confirm('Terminer et envoyer vos réponses ?')) finish(); };
(async () => {
    try {
        attempt = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
        if (attempt?.starting) {
            pendingStart = attempt; attempt = null; $('title').textContent = 'Reprendre votre évaluation'; $('email').value = pendingStart.email; $('name').value = pendingStart.full_name;
            $('identity').hidden = true; $('verification').hidden = false; setStep('verification'); message('Saisissez à nouveau votre code pour reprendre la tentative.'); return;
        }
        if (attempt) {
            try { render(await request(`/attempts/${attempt.id}/state`)); return; }
            catch (error) {
                if (error.status === 404) { attempt = null; sessionStorage.removeItem(storageKey); }
                else { $('title').textContent = 'Reprise de votre évaluation'; $('identity').hidden = true; message('Impossible de reprendre votre tentative. Vérifiez votre connexion puis rechargez la page.'); return; }
            }
        }
        quiz = await request(`/${quizId}`); $('title').textContent = quiz.title; $('instructions').textContent = quiz.instructions;
        $('retention').textContent = `${quiz.retention_days} jours`;
        $('quizInfo').textContent = `Durée : ${Math.ceil(quiz.duration_seconds / 60)} minutes · Tentatives autorisées : ${quiz.attempt_limit}`;
    } catch (error) { $('title').textContent = 'Quiz indisponible'; $('identity').hidden = true; message(error.message); }
})();
