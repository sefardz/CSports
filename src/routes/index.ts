import { Router, type NextFunction, type Request, type Response } from 'express';
import { isAppInstalledFast } from '../lib/install-state.ts';
import { adminRouter } from './adminRoutes.ts';
import { authRouter } from './authRoutes.ts';
import { docsRouter } from './docsRoutes.ts';
import { installRouter } from './installRoutes.ts';
import { publicRouter } from './publicRoutes.ts';
import { userRouter } from './userRoutes.ts';

export const apiRouter = Router();

// Always accessible during installation
apiRouter.use('/install', installRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/docs', docsRouter);

// Guard normal platform APIs until installation is completed
async function requireInstalled(_req: Request, res: Response, next: NextFunction) {
  const installed = await isAppInstalledFast();
  if (!installed) {
    res.status(503).json({
      error: 'CSPORTS setup is not complete. Please finish installation at /install.',
      code: 'INSTALL_REQUIRED',
    });
    return;
  }
  next();
}

apiRouter.use('/admin', requireInstalled, adminRouter);
apiRouter.use('/', requireInstalled, publicRouter);
apiRouter.use('/', requireInstalled, userRouter);
