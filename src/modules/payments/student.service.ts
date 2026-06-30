import crypto from 'crypto';
import { Student } from '../../common/types';
import { NotFoundError, ValidationError } from '../../common/errors';
import { toIsoUtc } from '../../common/datetime';
import { optionalBoolean, requireString } from '../../common/validation';
import { findUserById } from '../auth/auth.model';
import * as studentRepo from './student.repository';
import { CreateStudentInput, StudentResponse, UpdateStudentInput } from './payment.model';

function toResponse(student: Student): StudentResponse {
  return {
    id: student.id,
    name: student.name,
    active: student.active === 1,
    userId: student.user_id,
    createdAt: toIsoUtc(student.created_at) as string,
    updatedAt: toIsoUtc(student.updated_at) as string,
  };
}

// Remote Turso may not enforce the user_id foreign key, so validate it here.
async function resolveUserId(userId: unknown): Promise<string | null> {
  if (userId === undefined || userId === null || userId === '') {
    return null;
  }
  if (typeof userId !== 'string') {
    throw new ValidationError('userId must be a string.');
  }
  if (!(await findUserById(userId))) {
    throw new ValidationError('userId does not reference an existing user.');
  }
  return userId;
}

export async function listStudents(): Promise<StudentResponse[]> {
  return (await studentRepo.findAll()).map(toResponse);
}

export async function getStudent(id: string): Promise<StudentResponse> {
  const student = await studentRepo.findById(id);
  if (!student) {
    throw new NotFoundError('Student');
  }
  return toResponse(student);
}

// Returns the row, not the response, for callers that need to read created_at etc.
export async function getStudentRowOrThrow(id: string): Promise<Student> {
  const student = await studentRepo.findById(id);
  if (!student) {
    throw new NotFoundError('Student');
  }
  return student;
}

export async function createStudent(input: CreateStudentInput): Promise<StudentResponse> {
  const name = requireString(input.name, 'name');
  const active = optionalBoolean(input.active, 'active');
  const userId = await resolveUserId(input.userId);

  const row = await studentRepo.create({
    id: crypto.randomUUID(),
    name,
    active: active === false ? 0 : 1,
    user_id: userId,
  });

  return toResponse(row);
}

export async function updateStudent(id: string, input: UpdateStudentInput): Promise<StudentResponse> {
  const existing = await studentRepo.findById(id);
  if (!existing) {
    throw new NotFoundError('Student');
  }

  const fields: Partial<Student> = {};
  if (input.name !== undefined) fields.name = requireString(input.name, 'name');
  if (input.active !== undefined) {
    const active = optionalBoolean(input.active, 'active');
    fields.active = active ? 1 : 0;
  }

  return toResponse(await studentRepo.update(id, fields));
}
