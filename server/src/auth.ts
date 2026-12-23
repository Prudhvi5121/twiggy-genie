import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import type { Request, Response, NextFunction } from 'express';
import { prisma } from './commerce';

export type AuthUser = { id: string; email: string; role: string };

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}

export function jwtSecret() {
  const configured = process.env.JWT_SECRET?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET is required in production');
  return 'development-only-change-this-secret';
}

export function signToken(user: AuthUser) {
  return jwt.sign({ sub: user.id, email: user.email, role: user.role }, jwtSecret(), { expiresIn: '7d' });
}

export function verifyToken(token: string): AuthUser {
  const payload = jwt.verify(token, jwtSecret()) as jwt.JwtPayload;
  return { id: payload.sub as string, email: payload.email as string, role: payload.role as string };
}

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return res.status(401).json({ error: 'Bearer token required' });
  try {
    const user = verifyToken(header.slice(7));
    const exists = await prisma.user.findUnique({ where: { id: user.id } });
    if (!exists) return res.status(401).json({ error: 'Invalid user' });
    req.authUser = user;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired bearer token' });
  }
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}
