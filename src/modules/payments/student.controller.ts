import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/types';
import * as studentService from './student.service';

export async function listHandler(_req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await studentService.listStudents());
  } catch (err) {
    next(err);
  }
}

export async function getHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await studentService.getStudent(req.params.id as string));
  } catch (err) {
    next(err);
  }
}

export async function createHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await studentService.createStudent(req.body));
  } catch (err) {
    next(err);
  }
}

export async function updateHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await studentService.updateStudent(req.params.id as string, req.body));
  } catch (err) {
    next(err);
  }
}
