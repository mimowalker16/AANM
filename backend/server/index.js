import express from 'express';
import { config } from './config/index.js';
import database from './database/index.js';
import pendingRegistrationReminderService from './services/pendingRegistrationReminderService.js';

// Middleware
import { securityHeaders, corsOptions, publicReadRateLimiter, adminRateLimiter } from './middleware/security.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

// Routes
import systemRoutes from './routes/system.js';
import labRoutes from './routes/labs.js';
import adminRoutes from './routes/admin.js';
import seminaireRoutes from './routes/seminaires.js';
import articleRoutes from './routes/articles.js';
import { createQuizRouter, workerAuth } from './routes/quizzes.js';
import { QuizRepository } from './database/quizzes.js';
import emailService from './services/emailService.js';
import { createLocalQuizWorker, useLocalQuizWorker } from './services/localQuizWorker.js';

const app = express();
let localQuizWorker = null;

app.set('trust proxy', config.server.trustProxy);

// Security middleware
app.use(securityHeaders);
app.use(corsOptions);

// Body parsing
app.use('/api/quizzes', express.json({ limit: '64kb' }));
app.use('/api/admin/quizzes', express.json({ limit: '1mb' }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Root route for platform health checks and direct backend URL visits
app.get('/', (req, res) => {
    res.json({
        success: true,
        message: 'AANM API is running',
        endpoints: {
            health: '/api/health',
            labs: '/api/labs',
            seminaires: '/api/seminaires'
        }
    });
});

// API Routes
app.use('/api', systemRoutes);
app.use('/api/labs', publicReadRateLimiter, labRoutes);
app.use('/api/admin', adminRateLimiter, adminRoutes);
app.use('/api/seminaires', publicReadRateLimiter, seminaireRoutes);
app.use('/api/articles', publicReadRateLimiter, articleRoutes);
if (process.env.QUIZ_ENABLED === 'true') {
    const missing = ['QUIZ_SECRET', 'QUIZ_WORKER_SECRET'].filter(name => !process.env[name] || process.env[name].length < 32);
    const retentionDays = Number(process.env.QUIZ_RETENTION_DAYS);
    const localWorkerEnabled = useLocalQuizWorker({ ...process.env, NODE_ENV: config.server.nodeEnv });
    if (missing.length || process.env.QUIZ_SECRET === process.env.QUIZ_WORKER_SECRET || (!localWorkerEnabled && process.env.QUIZ_WORKER_CONFIGURED !== 'true') || !emailService.isConfigured() || !Number.isSafeInteger(retentionDays) || retentionDays < 1 || retentionDays > 3650) throw new Error('Quiz requires independent strong secrets, configured email, a scheduled worker and a retention period of 1–3650 days.');
    if (config.server.nodeEnv === 'production' && (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD || !process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) throw new Error('Quiz requires explicitly configured admin credentials and a strong JWT secret.');
    app.use('/api/quizzes', createQuizRouter());
    app.use('/api/admin/quizzes', createQuizRouter({ admin: true }));
    const mail = message => emailService.resolveProvider() === 'resend' ? emailService.sendWithResend(message) : emailService.sendWithSmtp(message);
    if (localWorkerEnabled) localQuizWorker = createLocalQuizWorker(() => new QuizRepository(database.pool, mail).processDue());
    app.post('/api/internal/quiz-worker', workerAuth, async (req, res, next) => {
        try {
            res.json({ success: true, data: await new QuizRepository(database.pool, mail).processDue() });
        } catch (error) { next(error); }
    });
}

// Error handling
app.use('*', notFoundHandler);
app.use(errorHandler);

// Initialize database and start server
async function startServer() {
    try {
        // Connect to database
        await database.connect();
        
        // Start server
        app.listen(config.server.port, () => {
            console.log(`
🚀 AANM Lab Directory Server
┌─────────────────────────────────────┐
│ Server: http://localhost:${config.server.port}     │
│ Environment: ${config.server.nodeEnv.padEnd(15)} │
│ Database: PostgreSQL                │
│ Health: GET /api/health             │
└─────────────────────────────────────┘
            `);
        });
        pendingRegistrationReminderService.start();
        if (localQuizWorker) {
            localQuizWorker.start();
            console.log('Local quiz worker started (development only; runs while the server is running).');
        }
    } catch (error) {
        console.error('❌ Failed to start server:', error);
        process.exit(1);
    }
}

// Graceful shutdown
process.on('SIGINT', async () => {
    console.log('\n🛑 Shutting down server gracefully...');
    
    try {
        pendingRegistrationReminderService.stop();
        localQuizWorker?.stop();
        await database.close();
        console.log('✅ Server shutdown complete');
        process.exit(0);
    } catch (error) {
        console.error('❌ Error during shutdown:', error);
        process.exit(1);
    }
});

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
    console.error('💥 Uncaught Exception:', error);
    process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('💥 Unhandled Rejection at:', promise, 'reason:', reason);
    process.exit(1);
});

// Start the server
startServer();
