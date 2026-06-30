import { getDatabase } from '../../config/database';

// Only the columns the picker needs; the password hash is never selected.
export interface UserListRow {
  id: string;
  name: string;
  email: string;
  role: string;
}

export async function findAll(): Promise<UserListRow[]> {
  const db = getDatabase();
  return db.prepare('SELECT id, name, email, role FROM users ORDER BY name').all<UserListRow>();
}
