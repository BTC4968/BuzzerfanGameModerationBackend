import { UserRole } from '../../common/types';

// Public shape for the user picker. Deliberately excludes the password hash and
// the timestamps; the "Add Squad Member" form only needs to identify a user.
export interface UserResponse {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}
