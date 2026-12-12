import type {Membership, User} from './api';
import {nativeApp} from './platform';

// Only for grants cached before the capability contract existed. Current sessions
// carry the server's capabilities; even an empty server list overrides this map.
const legacy: Record<string, readonly string[]> = {
  hardware_partner: ['field.sync', 'task.assigned', 'sensor.maintain'],
  reporter: ['report.create', 'report.own', 'field.sync'],
  inspector: ['report.create', 'report.own', 'field.sync', 'task.assigned', 'inspection.record', 'mitigation.record'],
  contractor: ['report.own', 'field.sync', 'task.assigned', 'mitigation.record'],
  reviewer: ['report.create', 'report.own', 'field.sync', 'case.review', 'case.assign', 'case.close', 'case.reopen'],
  tenant_admin: ['access.manage', 'settings.read'],
};
export const roleLabels: Record<string, string> = {
  hardware_partner: 'Hardware partner',
  reporter: 'Reporter', inspector: 'Inspector', contractor: 'Contractor', reviewer: 'Reviewer', tenant_admin: 'Tenant admin',
};
export function grants(m: Membership, capability: string) {
  return (m.capabilities ?? legacy[m.role] ?? []).includes(capability);
}
export function sitesFor(user: User, capability: string): Membership[] {
  return user.memberships.filter((m, i, all) => grants(m, capability) && all.findIndex(n => n.site_id === m.site_id && grants(n, capability)) === i);
}
export function can(user: User | null, capability: string, site?: string) {
  return Boolean(user?.memberships.some(m => (!site || m.site_id === site) && grants(m, capability)));
}
export function defaultRoute(user: User) {
  // The Android app carries the field workspaces only; consoles stay on the web.
  if (!nativeApp && can(user, 'case.review')) return '/console/review';
  if (can(user, 'task.assigned')) return '/app/tasks';
  if (can(user, 'report.create')) return '/app/report';
  if (nativeApp) return '/dashboard';
  if (can(user, 'access.manage')) return '/console/access';
  if (can(user, 'settings.read')) return '/console/settings';
  return '/dashboard';
}
export function mayRecordTask(user: User, task: {assignee_id: string; site_id: string; kind: string; status?: string}) {
  return task.status !== 'blocked' && task.assignee_id === user.id && can(user, task.kind === 'inspection' ? 'inspection.record' : task.kind === 'mitigation' ? 'mitigation.record' : task.kind === 'maintenance' ? 'sensor.maintain' : '', task.site_id);
}
