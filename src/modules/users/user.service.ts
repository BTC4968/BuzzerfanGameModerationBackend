import { UserResponse } from './user.model';
import * as userRepo from './user.repository';

export async function listUsers(): Promise<UserResponse[]> {
  return (await userRepo.findAll()).map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role as UserResponse['role'],
  }));
}
