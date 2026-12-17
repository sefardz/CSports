import { Router } from 'express';
import { adminRouter } from './adminRoutes.ts';
import { authRouter } from './authRoutes.ts';
import { docsRouter } from './docsRoutes.ts';
import { publicRouter } from './publicRoutes.ts';
import { userRouter } from './userRoutes.ts';

export const apiRouter = Router();

apiRouter.use('/auth', authRouter);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/docs', docsRouter);
apiRouter.use('/', publicRouter);
apiRouter.use('/', userRouter);
