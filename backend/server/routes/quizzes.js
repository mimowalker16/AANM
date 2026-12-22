import express from 'express';
import rateLimit from 'express-rate-limit';
import { timingSafeEqual } from 'node:crypto';
import database from '../database/index.js';
import emailService from '../services/emailService.js';
import { requireAdminAuth } from '../middleware/auth.js';
import { QuizRepository } from '../database/quizzes.js';
import { QuizError } from '../services/quizRules.js';
const wrap = fn => (req,res,next) => Promise.resolve(fn(req,res)).catch(next);
const limited = (max,windowMs) => rateLimit({windowMs,max,standardHeaders:true,legacyHeaders:false,message:{success:false,message:'Trop de demandes. Réessayez plus tard.'}});
const verifyLimit=limited(100,15*60*1000), startLimit=limited(200,15*60*1000), writeLimit=limited(10000,15*60*1000);
const attemptWriteLimit=rateLimit({windowMs:15*60*1000,max:1200,keyGenerator:req=>req.params.attemptId,standardHeaders:true,legacyHeaders:false,message:{success:false,message:'Trop de demandes. Réessayez plus tard.'}});
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const mail = message => emailService.resolveProvider()==='resend' ? emailService.sendWithResend(message) : emailService.sendWithSmtp(message);
export function createQuizRouter({repo=()=>new QuizRepository(database.pool,mail),admin=false}={}) {
 const router=express.Router(); router.use((req,res,next)=>{res.set('Cache-Control','no-store');next();});
 if(admin)router.use(requireAdminAuth);
 router.param('id',(req,res,next,id)=>idPattern.test(id)?next():next(new QuizError(400,'Identifiant invalide.')));
 router.param('attemptId',(req,res,next,id)=>idPattern.test(id)?next():next(new QuizError(400,'Identifiant invalide.')));
 if(admin){
  router.get('/',wrap(async(req,res)=>res.json({success:true,data:await repo().list()})));
  router.post('/',wrap(async(req,res)=>res.status(201).json({success:true,data:await repo().create(req.body)})));
  router.get('/:id',wrap(async(req,res)=>res.json({success:true,data:await repo().adminQuiz(req.params.id)})));
  router.put('/:id',wrap(async(req,res)=>res.json({success:true,data:await repo().update(req.params.id,req.body)})));
  router.post('/:id/duplicate',wrap(async(req,res)=>res.status(201).json({success:true,data:await repo().duplicate(req.params.id)})));
  router.post('/:id/publish',wrap(async(req,res)=>res.json({success:true,data:await repo().publish(req.params.id)})));
  router.post('/:id/close',wrap(async(req,res)=>res.json({success:true,data:await repo().close(req.params.id)})));
  router.get('/:id/attempts',wrap(async(req,res)=>res.json({success:true,data:await repo().adminAttempts(req.params.id)})));
  router.get('/attempts/:attemptId/review',wrap(async(req,res)=>res.json({success:true,data:await repo().review(req.params.attemptId)})));
  router.post('/attempts/:attemptId/grade',wrap(async(req,res)=>res.json({success:true,data:await repo().grade(req.params.attemptId,req.body)})));
  router.delete('/participants/:id',wrap(async(req,res)=>{await repo().deleteParticipant(req.params.id);res.json({success:true});}));
 } else {
  router.get('/:id',wrap(async(req,res)=>res.json({success:true,data:await repo().publicQuiz(req.params.id)})));
  router.post('/:id/verification',verifyLimit,wrap(async(req,res)=>{await repo().requestCode(req.params.id,req.body.email);res.json({success:true,message:'Si cette adresse est admissible, un code a été envoyé.'});}));
  router.post('/:id/start',startLimit,wrap(async(req,res)=>res.status(201).json({success:true,data:await repo().start(req.params.id,req.body)})));
  const token=req=>{const h=req.get('Authorization')||'';return h.startsWith('Bearer ')?h.slice(7):'';};
  router.get('/attempts/:attemptId/state',wrap(async(req,res)=>res.json({success:true,data:await repo().attempt(req.params.attemptId,token(req))})));
  router.put('/attempts/:attemptId/answer',writeLimit,attemptWriteLimit,wrap(async(req,res)=>res.json({success:true,data:await repo().save(req.params.attemptId,token(req),req.body)})));
  router.post('/attempts/:attemptId/submit',writeLimit,attemptWriteLimit,wrap(async(req,res)=>res.json({success:true,data:await repo().submit(req.params.attemptId,token(req))})));
 }
 router.use((err,req,res,next)=>{if(err instanceof QuizError)return res.status(err.status).json({success:false,message:err.message});next(err);});
 return router;
}
export function workerAuth(req,res,next){const expected=process.env.QUIZ_WORKER_SECRET||'', given=(req.get('Authorization')||'').replace(/^Bearer /,'');const a=Buffer.from(expected),b=Buffer.from(given);if(a.length<32||a.length!==b.length||!timingSafeEqual(a,b))return res.status(401).json({success:false,message:'Accès refusé.'});next();}
