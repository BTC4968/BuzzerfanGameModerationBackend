import { getDatabase } from '../../config/database';
import { Student } from '../../common/types';

export async function findAll(): Promise<Student[]> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM students ORDER BY name ASC').all<Student>();
}

export async function findById(id: string): Promise<Student | undefined> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM students WHERE id = ?').get<Student>(id);
}

export async function create(student: Omit<Student, 'created_at' | 'updated_at'>): Promise<Student> {
  const db = getDatabase();
  await db.prepare(
    'INSERT INTO students (id, name, active, user_id) VALUES (?, ?, ?, ?)',
  ).run(student.id, student.name, student.active, student.user_id);

  return (await findById(student.id)) as Student;
}

export async function update(id: string, fields: Partial<Student>): Promise<Student> {
  const db = getDatabase();
  const keys = Object.keys(fields);
  if (keys.length > 0) {
    const assignments = keys.map((k) => `${k} = ?`).join(', ');
    const values = keys.map((k) => (fields as Record<string, unknown>)[k]);
    await db.prepare(
      `UPDATE students SET ${assignments}, updated_at = datetime('now') WHERE id = ?`,
    ).run(...values, id);
  }

  return (await findById(id)) as Student;
}
