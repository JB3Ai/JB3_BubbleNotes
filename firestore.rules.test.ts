/**
 * Phase 0 Dirty Dozen Security Specification Tests for BubbleNote Firestore Rules.
 * Run with @firebase/rules-unit-testing against the Firestore emulator when available.
 */
export interface RuleTestCase {
  id: number;
  name: string;
  actorUid: string;
  emailVerified: boolean;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
}

export const DIRTY_DOZEN_CASES: RuleTestCase[] = [
  {
    id: 1,
    name: 'Cross-user profile read',
    actorUid: 'userB',
    emailVerified: true,
    operation: 'get',
    path: 'users/userA',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email profile write',
    actorUid: 'userA',
    emailVerified: false,
    operation: 'create',
    path: 'users/userA',
    payload: { uid: 'userA', email: 'a@example.com', displayName: 'A', onboardingCompleted: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Owner spoofing on note create',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: 'users/userA/notes/n1',
    payload: { id: 'n1', ownerId: 'userB', title: 'Spoofed', category: 'general', importance: 3, isToday: false, completed: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow field injection (isAdmin)',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'update',
    path: 'users/userA/notes/n1',
    payload: { isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'ID poisoning in document ID',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: 'users/userA/notes/bad$id..with spaces',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Oversized title DoS (>200 chars)',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: 'users/userA/notes/n2',
    payload: { title: 'x'.repeat(500) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Oversized body DoS (>10000 chars)',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: 'users/userA/notes/n3',
    payload: { fullNote: 'x'.repeat(15000) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Unbounded tags array (>12 items)',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: 'users/userA/notes/n4',
    payload: { tags: Array.from({ length: 25 }, (_, i) => `t${i}`) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Value poisoning on importance',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'update',
    path: 'users/userA/notes/n1',
    payload: { importance: 'high' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immutable ownerId / createdAt mutation',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'update',
    path: 'users/userA/notes/n1',
    payload: { ownerId: 'userB' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Client-spoofed timestamp on create',
    actorUid: 'userA',
    emailVerified: true,
    operation: 'create',
    path: 'users/userA/notes/n5',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Cross-user list scraping',
    actorUid: 'userB',
    emailVerified: true,
    operation: 'list',
    path: 'users/userA/notes',
    expected: 'PERMISSION_DENIED',
  },
];
