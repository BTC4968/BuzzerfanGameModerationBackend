import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { ENV } from '../../config/env';
import { TokenPayload } from '../../common/types';
import { ConflictError, UnauthorizedError, ValidationError } from '../../common/errors';
import { findUserByEmail, findUserById, createUser } from './auth.model';

const SALT_ROUNDS = 10;
const TOKEN_EXPIRY = '24h';

export async function register(email: string, password: string, name: string) {
  if (!email || !password || !name) {
    throw new ValidationError('Email, password, and name are required');
  }

  const existing = await findUserByEmail(email);
  if (existing) {
    throw new ConflictError('Email already registered');
  }

  const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
  const user = await createUser({
    id: crypto.randomUUID(),
    email,
    password: hashedPassword,
    name,
    role: 'regular user',
  });

  const token = generateToken({ id: user.id, email: user.email, role: user.role });
  return {
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
    token,
  };
}

export async function login(email: string, password: string) {
  if (!email || !password) {
    throw new ValidationError('Email and password are required');
  }

  const user = await findUserByEmail(email);
  if (!user) {
    throw new UnauthorizedError('Invalid email or password');
  }

  const valid = await bcrypt.compare(password, user.password);
  if (!valid) {
    throw new UnauthorizedError('Invalid email or password');
  }

  const token = generateToken({ id: user.id, email: user.email, role: user.role });
  return {
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
    token,
  };
}

export async function getMe(userId: string) {
  const user = await findUserById(userId);
  if (!user) {
    throw new UnauthorizedError('User not found');
  }
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

function generateToken(payload: TokenPayload): string {
  return jwt.sign(payload, ENV.JWT_SECRET, { expiresIn: TOKEN_EXPIRY });
}
