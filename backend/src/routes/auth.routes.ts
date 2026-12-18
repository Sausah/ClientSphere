import { Request, Response, Router } from 'express';
import { env } from '../config/env';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { loginSchema, refreshSchema, registerSchema } from '../schemas/auth.schemas';
import {
  loginUser,
  registerUser,
  revokeRefreshToken,
  rotateRefreshToken,
} from '../services/auth.service';
import { UnauthorizedError } from '../utils/errors';

const router = Router();
const REFRESH_COOKIE_NAME = 'cs_refresh_token';

function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/api/v1/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

router.post('/register', validate({ body: registerSchema }), async (req: Request, res: Response, next) => {
  try {
    const result = await registerUser({
      ...req.body,
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    setRefreshCookie(res, result.refreshToken);
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.post('/login', validate({ body: loginSchema }), async (req: Request, res: Response, next) => {
  try {
    const result = await loginUser({
      ...req.body,
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    setRefreshCookie(res, result.refreshToken);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.post('/refresh', validate({ body: refreshSchema }), async (req: Request, res: Response, next) => {
  try {
    const rawRefreshToken =
      req.body.refreshToken || (req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined);
    if (!rawRefreshToken) {
      throw new UnauthorizedError('Refresh token is required', 'REFRESH_MISSING');
    }
    const result = await rotateRefreshToken({
      rawRefreshToken,
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip,
    });
    setRefreshCookie(res, result.refreshToken);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', async (req: Request, res: Response, next) => {
  try {
    const rawRefreshToken =
      (req.body?.refreshToken as string | undefined) ||
      (req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined);
    if (rawRefreshToken) {
      await revokeRefreshToken(rawRefreshToken);
    }
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticate, (req: Request, res: Response) => {
  res.json({ success: true, data: { user: req.user } });
});

export default router;
