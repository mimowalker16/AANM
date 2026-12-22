import { useLocalQuizWorker } from './localQuizWorker.js';

// Return actionable diagnostics only. Never include any configuration values.
export function validateQuizConfiguration(env, { nodeEnv, emailConfigured }) {
    const errors = [];
    for (const name of ['QUIZ_SECRET', 'QUIZ_WORKER_SECRET']) {
        if (!env[name] || env[name].length < 32) errors.push(`${name} must be set to at least 32 characters`);
    }
    if (env.QUIZ_SECRET && env.QUIZ_WORKER_SECRET && env.QUIZ_SECRET === env.QUIZ_WORKER_SECRET) {
        errors.push('QUIZ_SECRET and QUIZ_WORKER_SECRET must be different');
    }
    const localWorker = useLocalQuizWorker({ ...env, NODE_ENV: nodeEnv });
    if (!localWorker && env.QUIZ_WORKER_CONFIGURED !== 'true') {
        errors.push('QUIZ_WORKER_CONFIGURED must be true after an external scheduler is configured');
    }
    if (!emailConfigured) errors.push('EMAIL_PROVIDER requires its corresponding email credentials (RESEND_API_KEY or SMTP_HOST, SMTP_USER and SMTP_PASS)');
    const retentionDays = Number(env.QUIZ_RETENTION_DAYS);
    if (!Number.isSafeInteger(retentionDays) || retentionDays < 1 || retentionDays > 3650) errors.push('QUIZ_RETENTION_DAYS must be an integer from 1 to 3650');
    if (nodeEnv === 'production') {
        if (!env.ADMIN_USERNAME) errors.push('ADMIN_USERNAME must be set');
        if (!env.ADMIN_PASSWORD) errors.push('ADMIN_PASSWORD must be set');
        if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) errors.push('JWT_SECRET must be set to at least 32 characters');
    }
    return errors;
}
