import type { AppWorkspace, SessionUser, UserRole } from '../types/tabletap';

const WORKSPACE_ROLES: Record<AppWorkspace, UserRole[]> = {
  customer: ['customer', 'waiter', 'kitchen', 'manager', 'owner', 'super_admin'],
  auth: ['customer', 'waiter', 'kitchen', 'manager', 'owner', 'super_admin'],
  kitchen: ['kitchen', 'manager', 'owner', 'super_admin'],
  waiter: ['waiter', 'manager', 'owner', 'super_admin'],
  admin: ['manager', 'owner', 'super_admin'],
  super_admin: ['super_admin'],
};

export function canAccessWorkspace(
  user: Pick<SessionUser, 'role' | 'restaurantId'>,
  workspace: AppWorkspace,
  activeRestaurantId?: string
): boolean {
  const allowed = WORKSPACE_ROLES[workspace];
  if (!allowed.includes(user.role)) return false;

  if (
    activeRestaurantId &&
    user.role !== 'super_admin' &&
    user.role !== 'customer' &&
    workspace !== 'customer' &&
    workspace !== 'auth' &&
    user.restaurantId &&
    user.restaurantId !== activeRestaurantId
  ) {
    return false;
  }

  return true;
}

export function getAccessibleWorkspaces(role: UserRole): AppWorkspace[] {
  const ordered: AppWorkspace[] = ['customer', 'kitchen', 'waiter', 'admin', 'super_admin'];
  return ordered.filter((ws) => WORKSPACE_ROLES[ws].includes(role));
}

export function getDefaultWorkspaceForRole(role: UserRole): AppWorkspace {
  switch (role) {
    case 'super_admin':
      return 'super_admin';
    case 'owner':
    case 'manager':
      return 'admin';
    case 'kitchen':
      return 'kitchen';
    case 'waiter':
      return 'waiter';
    default:
      return 'customer';
  }
}
