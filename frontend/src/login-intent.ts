import type {User} from './api';
import {roleLabels} from './permissions';

const key = 'shield-login-role';
export function setLoginRole(role: string) {
  if (role && !Object.hasOwn(roleLabels, role)) throw new Error('Choose a supported role.');
  if (role) sessionStorage.setItem(key, role);
  else sessionStorage.removeItem(key);
}
export function loginRole() { return sessionStorage.getItem(key) || ''; }
export function checkLoginRole(user: User) {
  const role = loginRole();
  if (role && !user.memberships.some(m => m.role === role)) {
    throw new Error(`This account has no active ${roleLabels[role] || role} access. Use your assigned role or contact your administrator.`);
  }
  return role;
}
export function loginDestination(role: string) {
  return role === 'tenant_admin' ? '/console/access' : role === 'reviewer' ? '/console/review' :
    role === 'inspector' || role === 'contractor' ? '/app/tasks' : role === 'reporter' ? '/app/report' : '/dashboard';
}
