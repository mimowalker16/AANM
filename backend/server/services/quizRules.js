export class QuizError extends Error { constructor(status, message) { super(message); this.status = status; } }
export const normalizeEmail = email => String(email || '').trim().toLowerCase();
export function gradeChoice(question, options, selected) {
    const chosen = new Set(selected);
    const correct = options.filter(o => o.is_correct);
    if (question.question_type === 'single_choice') return selected.length === 1 && correct.some(o => chosen.has(o.id)) ? Number(question.points) : 0;
    const good = correct.filter(o => chosen.has(o.id)).length;
    const bad = options.filter(o => !o.is_correct && chosen.has(o.id)).length;
    return Math.round(Number(question.points) * Math.max(0, good - bad) / correct.length * 100) / 100;
}
export function validateQuiz(input) {
    const fail = () => { throw new QuizError(400, 'Vérifiez le titre, la durée, les paramètres et les questions du quiz.'); };
    if (!input || typeof input.title !== 'string' || !input.title.trim() || input.title.length > 200 || typeof input.instructions !== 'string' || input.instructions.length > 10000 || !Number.isInteger(input.duration_seconds) || input.duration_seconds < 60 || input.duration_seconds > 86400 || !Number.isInteger(input.attempt_limit) || input.attempt_limit < 1 || input.attempt_limit > 100 || !Number.isFinite(input.passing_percentage) || input.passing_percentage < 0 || input.passing_percentage > 100 || Math.abs(input.passing_percentage * 100 - Math.round(input.passing_percentage * 100)) > 1e-8 || !Array.isArray(input.questions) || input.questions.length < 1 || input.questions.length > 100) fail();
    for (const q of input.questions) {
        if (!q || !['single_choice','multiple_choice','free_text'].includes(q.question_type) || typeof q.prompt !== 'string' || !q.prompt.trim() || q.prompt.length > 5000 || !Number.isFinite(q.points) || q.points < 0.01 || q.points > 10000 || Math.abs(q.points * 100 - Math.round(q.points * 100)) > 1e-8) fail();
        const options = q.options || [];
        if (!Array.isArray(options) || (q.question_type === 'free_text' && options.length) || (q.question_type !== 'free_text' && (options.length < 2 || options.length > 20 || options.some(o => typeof o.option_text !== 'string' || !o.option_text.trim() || o.option_text.length > 1000 || typeof o.is_correct !== 'boolean')))) fail();
        const correct = options.filter(o => o.is_correct).length;
        if ((q.question_type === 'single_choice' && correct !== 1) || (q.question_type === 'multiple_choice' && (correct < 1 || correct === options.length))) fail();
    }
    return input;
}
