export function formatProgress(answered, total) {
    const count = Math.max(0, Math.floor(Number(total) || 0));
    const complete = Math.min(count, Math.max(0, Math.floor(Number(answered) || 0)));
    return { answered: complete, total: count, percent: count ? Math.round(complete / count * 100) : 0, label: `${complete} question${complete <= 1 ? '' : 's'} répondue${complete <= 1 ? '' : 's'} sur ${count}` };
}
export function formatQuizStatus(status) {
    return ({ draft: 'Brouillon', published: 'Publié', closed: 'Fermé', in_progress: 'En cours', pending_review: 'À corriger', finalized: 'Terminé', pending: 'En attente', processing: 'En cours', sent: 'Envoyé', failed: 'Échec d’envoi' })[status] || 'Statut inconnu';
}
export function describeTime(seconds) {
    const value = Math.max(0, Math.floor(Number(seconds) || 0));
    const hours = Math.floor(value / 3600), minutes = Math.floor(value % 3600 / 60), remaining = value % 60;
    return [ ...(hours ? [String(hours).padStart(2, '0')] : []), String(minutes).padStart(2, '0'), String(remaining).padStart(2, '0') ].join(':');
}

