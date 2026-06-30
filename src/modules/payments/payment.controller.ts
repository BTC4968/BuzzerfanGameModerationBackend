import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/types';
import * as paymentService from './payment.service';

// POST /api/payments - record or update a student's payment for a month.
export async function recordHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { payment, created } = await paymentService.recordPayment(req.body, req.user!.id);
    res.status(created ? 201 : 200).json(payment);
  } catch (err) {
    next(err);
  }
}

// GET /api/students/:id/payments - that student's month-by-month history.
export async function historyHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await paymentService.getStudentHistory(req.params.id as string));
  } catch (err) {
    next(err);
  }
}

// GET /api/payments/reports/revenue - single month sum, or per-month breakdown.
export async function revenueReportHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const period = req.query.period as string | undefined;
    res.json(await paymentService.getRevenueReport(period));
  } catch (err) {
    next(err);
  }
}

// GET /api/payments/reports/students - per-student totals and paid percentage.
export async function studentsReportHandler(_req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await paymentService.getStudentsReport());
  } catch (err) {
    next(err);
  }
}
