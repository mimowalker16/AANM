import { formatQuizStatus } from './quiz-ui.js';

const $ = id => document.getElementById(id);
const api = window.AANM_API_BASE;
const token = sessionStorage.getItem('adminToken');
if (!token) location.replace('./admin-login.html');
let selectedQuiz = null, reviewAttempt = null, editingQuiz = null, quizzes = [], editorDirty = false;

function message(value, kind = 'error') { const node = $('message'); node.textContent = value || ''; node.hidden = !value; node.dataset.kind = kind; }
function screen(name) { for (const id of ['list', 'editor', 'attempts', 'review']) $(id).hidden = id !== name; message(''); }
async function request(path, options = {}) {
    const response = await fetch(`${api}/api/admin/quizzes${path}`, { ...options, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...options.headers } });
    const body = await response.json();
    if (response.status === 401 || response.status === 403) { sessionStorage.removeItem('adminToken'); location.replace('./admin-login.html'); throw Error('Session expirée.'); }
    if (!response.ok) throw Error(body.message || 'Une erreur est survenue.');
    return body.data;
}
function el(tag, text, className) { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (className) node.className = className; return node; }
function button(text, action, variant = 'secondary') {
    const node = el('button', text, `button button--${variant}`); node.type = 'button';
    node.addEventListener('click', async () => { node.disabled = true; try { await action(); } catch (error) { message(error.message); } finally { node.disabled = false; } });
    return node;
}
function badge(status) { const node = el('span', formatQuizStatus(status), 'quiz-status'); node.dataset.status = status; return node; }
function emptyState(title, description, action) {
    const wrap = el('div', undefined, 'quiz-empty'); wrap.append(el('h3', title), el('p', description)); if (action) wrap.append(action); return wrap;
}
function renderQuizzes() {
    const query = $('quizSearch').value.trim().toLocaleLowerCase('fr');
    const status = $('quizStatus').value;
    const visible = quizzes.filter(quiz => (!status || quiz.status === status) && quiz.title.toLocaleLowerCase('fr').includes(query));
    $('listSummary').textContent = `${quizzes.length} évaluation${quizzes.length === 1 ? '' : 's'} au total`;
    $('quizzes').replaceChildren();
    if (!quizzes.length) { $('quizzes').append(emptyState('Aucune évaluation', 'Créez votre premier quiz pour commencer à recueillir des réponses.', button('Créer un quiz', newQuiz, 'primary'))); return; }
    if (!visible.length) { $('quizzes').append(emptyState('Aucun résultat', 'Essayez un autre terme ou choisissez un autre statut.')); return; }
    for (const quiz of visible) {
        const card = el('article', undefined, 'quiz-admin-item');
        const top = el('div', undefined, 'quiz-item-heading');
        const info = el('div'); info.append(el('h3', quiz.title), el('p', `${quiz.attempt_count} tentative${quiz.attempt_count === 1 ? '' : 's'}`));
        top.append(info, badge(quiz.status)); card.append(top);
        const actions = el('div', undefined, 'quiz-actions');
        if (quiz.status !== 'closed' && quiz.attempt_count === 0) actions.append(button('Modifier', () => editQuiz(quiz.id)));
        if (quiz.status === 'draft') actions.append(button('Publier', async () => { await request(`/${quiz.id}/publish`, { method: 'POST' }); await load(); message('Quiz publié.', 'success'); }, 'primary'));
        if (quiz.status === 'published') {
            const link = new URL('./quiz.html', location.href); link.searchParams.set('id', quiz.id);
            const open = el('a', 'Ouvrir le quiz', 'button button--secondary'); open.href = link; open.target = '_blank'; open.rel = 'noopener';
            actions.append(open, button('Fermer les inscriptions', async () => { if (!confirm('Fermer ce quiz aux nouvelles tentatives ?')) return; await request(`/${quiz.id}/close`, { method: 'POST' }); await load(); message('Quiz fermé aux nouvelles tentatives.', 'success'); }));
        }
        actions.append(button('Voir les tentatives', () => loadAttempts(quiz.id, quiz.title)), button('Dupliquer', async () => { await request(`/${quiz.id}/duplicate`, { method: 'POST' }); await load(); message('Copie créée.', 'success'); }));
        card.append(actions); $('quizzes').append(card);
    }
}
async function load() {
    screen('list'); $('quizzes').replaceChildren(el('p', 'Chargement des évaluations…', 'quiz-muted'));
    try { quizzes = await request(''); renderQuizzes(); } catch (error) { $('quizzes').replaceChildren(); message(error.message); }
}
function renumberQuestions() {
    [...$('questionEditor').children].forEach((card, index) => {
        card.querySelector('legend').textContent = `Question ${index + 1}`;
        card.querySelectorAll('.quiz-option input[type=text]').forEach((input, optionIndex) => input.setAttribute('aria-label', `Réponse ${optionIndex + 1}, question ${index + 1}`));
    });
}
function addOption(container, initial = {}) {
    const row = el('div', undefined, 'quiz-option');
    const text = el('input'); text.type = 'text'; text.required = true; text.maxLength = 1000; text.placeholder = 'Texte de la réponse'; text.value = initial.option_text || '';
    const correct = el('input'); correct.type = 'checkbox'; correct.checked = Boolean(initial.is_correct);
    const label = el('label', undefined, 'quiz-option__correct'); label.append(correct, document.createTextNode(' Bonne réponse'));
    row.append(text, label, button('Retirer', () => { row.remove(); editorDirty = true; renumberQuestions(); }, 'text')); container.append(row); renumberQuestions();
}
function addQuestion(initial = {}) {
    const card = el('fieldset', undefined, 'quiz-admin-item');
    const legend = el('legend', 'Question');
    const promptLabel = el('label', 'Question'); const prompt = el('input'); prompt.type = 'text'; prompt.required = true; prompt.maxLength = 5000; prompt.placeholder = 'Saisissez la question'; prompt.value = initial.prompt || ''; promptLabel.append(prompt);
    const meta = el('div', undefined, 'question-builder__meta');
    const typeLabel = el('label', 'Type de réponse'); const type = el('select');
    for (const [value, text] of [['single_choice', 'Une bonne réponse'], ['multiple_choice', 'Plusieurs bonnes réponses'], ['free_text', 'Réponse libre']]) { const option = el('option', text); option.value = value; type.append(option); }
    type.value = initial.question_type || 'single_choice'; typeLabel.append(type);
    const pointsLabel = el('label', 'Points'); const points = el('input'); points.type = 'number'; points.min = '0.01'; points.max = '10000'; points.step = '0.01'; points.value = initial.points || '1'; points.required = true; pointsLabel.append(points); meta.append(typeLabel, pointsLabel);
    const options = el('div', undefined, 'quiz-options');
    if (initial.options?.length) initial.options.forEach(option => addOption(options, option)); else if (type.value !== 'free_text') { addOption(options); addOption(options); }
    const optionTitle = el('h3', 'Réponses proposées');
    const add = button('Ajouter une réponse', () => { addOption(options); editorDirty = true; });
    const remove = button('Retirer la question', () => { card.remove(); editorDirty = true; renumberQuestions(); }, 'danger');
    const controls = el('div', undefined, 'quiz-actions'); controls.append(add, remove);
    const syncType = () => { const hidden = type.value === 'free_text'; options.hidden = hidden; optionTitle.hidden = hidden; add.hidden = hidden; options.querySelectorAll('input[type=text]').forEach(input => { input.required = !hidden; }); };
    type.addEventListener('change', syncType); card.append(legend, promptLabel, meta, optionTitle, options, controls); syncType(); $('questionEditor').append(card); renumberQuestions();
}
function newQuiz() { editingQuiz = null; editorDirty = false; $('editorTitle').textContent = 'Créer un quiz'; screen('editor'); $('quizForm').reset(); $('questionEditor').replaceChildren(); addQuestion(); $('title').focus(); }
async function editQuiz(id) {
    const quiz = await request(`/${id}`); editingQuiz = id; editorDirty = false; screen('editor'); $('editorTitle').textContent = 'Modifier le quiz';
    $('title').value = quiz.title; $('instructions').value = quiz.instructions; $('duration').value = Number(quiz.duration_seconds) / 60;
    $('attemptLimit').value = quiz.attempt_limit; $('passing').value = quiz.passing_percentage; $('questionEditor').replaceChildren(); quiz.questions.forEach(addQuestion); $('title').focus();
}
function collectQuestions() {
    const cards = [...$('questionEditor').children];
    if (!cards.length) throw Error('Ajoutez au moins une question.');
    return cards.map((card, index) => {
        const type = card.querySelector('select').value;
        const options = type === 'free_text' ? [] : [...card.querySelectorAll('.quiz-option')].map(row => ({ option_text: row.querySelector('input[type=text]').value, is_correct: row.querySelector('input[type=checkbox]').checked }));
        const correct = options.filter(option => option.is_correct).length;
        if (type !== 'free_text' && options.length < 2) throw Error(`Question ${index + 1} : ajoutez au moins deux réponses.`);
        if (type === 'single_choice' && correct !== 1) throw Error(`Question ${index + 1} : sélectionnez une seule bonne réponse.`);
        if (type === 'multiple_choice' && (correct < 1 || correct === options.length)) throw Error(`Question ${index + 1} : sélectionnez au moins une bonne et une mauvaise réponse.`);
        return { prompt: card.querySelector('input[type=text]').value, question_type: type, points: Number(card.querySelector('input[type=number]').value), options };
    });
}
$('newQuiz').onclick = newQuiz;
$('addQuestion').onclick = () => { addQuestion(); editorDirty = true; };
$('cancelEditor').onclick = () => { if (!editorDirty || confirm('Quitter sans enregistrer les modifications ?')) { editorDirty = false; load(); } };
$('refresh').onclick = load; $('backList').onclick = load; $('backAttempts').onclick = () => loadAttempts(selectedQuiz.id, selectedQuiz.title);
$('quizSearch').addEventListener('input', renderQuizzes); $('quizStatus').addEventListener('change', renderQuizzes);
$('quizForm').addEventListener('input', () => { editorDirty = true; }); $('quizForm').addEventListener('change', () => { editorDirty = true; });
window.addEventListener('beforeunload', event => { if (editorDirty && !$('editor').hidden) { event.preventDefault(); event.returnValue = ''; } });
$('quizForm').addEventListener('submit', async event => {
    event.preventDefault(); const submit = event.submitter; submit.disabled = true;
    try {
        const payload = { title: $('title').value, instructions: $('instructions').value, duration_seconds: Number($('duration').value) * 60, attempt_limit: Number($('attemptLimit').value), passing_percentage: Number($('passing').value), questions: collectQuestions() };
        await request(editingQuiz ? `/${editingQuiz}` : '', { method: editingQuiz ? 'PUT' : 'POST', body: JSON.stringify(payload) }); editorDirty = false; await load(); message('Quiz enregistré.', 'success');
    } catch (error) { message(error.message); $('message').scrollIntoView({ block: 'nearest' }); } finally { submit.disabled = false; }
});
async function loadAttempts(id, title) {
    selectedQuiz = { id, title }; screen('attempts'); $('attemptTitle').textContent = `Tentatives : ${title}`;
    $('attemptList').replaceChildren(el('p', 'Chargement des tentatives…', 'quiz-muted'));
    try {
        const rows = await request(`/${id}/attempts`); $('attemptList').replaceChildren();
        if (!rows.length) { $('attemptList').append(emptyState('Aucune tentative', 'Les inscriptions et résultats apparaîtront ici.')); return; }
        for (const attempt of rows) {
            const card = el('article', undefined, 'quiz-admin-item'); const top = el('div', undefined, 'quiz-item-heading');
            const info = el('div'); info.append(el('h3', attempt.participant_name), el('p', `${attempt.email} · Tentative ${attempt.attempt_number}`)); top.append(info, badge(attempt.status));
            card.append(top, el('p', attempt.final_points === null ? 'Résultat en attente' : `Résultat : ${attempt.final_points} / ${attempt.max_points}`));
            if (attempt.email_status) card.append(el('p', `Email : ${formatQuizStatus(attempt.email_status)}${attempt.email_error ? ` — ${attempt.email_error}` : ''}`));
            const actions = el('div', undefined, 'quiz-actions');
            if (attempt.status !== 'in_progress') actions.append(button(attempt.status === 'pending_review' ? 'Corriger' : 'Voir les réponses', () => loadReview(attempt.id), attempt.status === 'pending_review' ? 'primary' : 'secondary'));
            actions.append(button('Supprimer le participant', async () => { if (!confirm('Supprimer ce participant et toutes ses tentatives pour ce quiz ? Cette action est définitive.')) return; await request(`/participants/${attempt.participant_id}`, { method: 'DELETE' }); await loadAttempts(id, title); message('Participant supprimé.', 'success'); }, 'danger'));
            card.append(actions); $('attemptList').append(card);
        }
    } catch (error) { $('attemptList').replaceChildren(); message(error.message); }
}
async function loadReview(id) {
    reviewAttempt = id; screen('review'); const data = await request(`/attempts/${id}/review`);
    $('gradeForm').querySelector('button[type=submit]').hidden = data.status !== 'pending_review';
    $('reviewContent').replaceChildren(el('p', `${data.participant_name} — ${data.email}`, 'review-person'));
    $('gradeFields').replaceChildren();
    for (const [index, answer] of data.answers.entries()) {
        const card = el('div', undefined, 'quiz-admin-item'); card.append(el('h3', `${index + 1}. ${answer.prompt}`));
        if (answer.question_type === 'free_text') {
            card.append(el('p', answer.free_text || 'Aucune réponse', 'review-answer'));
            if (data.status !== 'pending_review') card.append(el('p', `Note : ${answer.awarded_points} / ${answer.points}`));
            else { const label = el('label', `Points sur ${answer.points}`); const input = el('input'); input.type = 'number'; input.min = '0'; input.max = answer.points; input.step = '0.01'; input.required = true; input.dataset.answerId = answer.id; label.append(input); card.append(label); }
        } else card.append(el('p', `Réponse : ${answer.selections.join(', ') || 'Aucune réponse'}`), el('p', `Note automatique : ${answer.awarded_points} / ${answer.points}`));
        $('gradeFields').append(card);
    }
}
$('gradeForm').addEventListener('submit', async event => {
    event.preventDefault(); const submit = event.submitter; submit.disabled = true;
    try { const scores = [...$('gradeFields').querySelectorAll('input[data-answer-id]')].map(input => ({ answer_id: input.dataset.answerId, points: Number(input.value) })); await request(`/attempts/${reviewAttempt}/grade`, { method: 'POST', body: JSON.stringify({ scores }) }); await loadAttempts(selectedQuiz.id, selectedQuiz.title); message('Résultat finalisé ; email en attente d’envoi.', 'success'); }
    catch (error) { message(error.message); } finally { submit.disabled = false; }
});
load();
