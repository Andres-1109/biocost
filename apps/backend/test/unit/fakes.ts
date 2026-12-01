import { vi, type Mock } from 'vitest';
import type { ActiveMembership } from '../../src/common/auth/auth.types.js';
import { MembershipRole } from '../../src/modules/memberships/entities/membership.entity.js';

/**
 * Minimal in-memory stand-ins for TypeORM, for unit tests that mock the
 * persistence layer (Stage 11). Each entity class gets its own repository
 * mock, created on first use, so a test can both stub what a repository
 * returns and assert that a repository was (or was never) touched.
 */
export type RepoMock = Record<
  | 'find'
  | 'findOne'
  | 'findOneBy'
  | 'findOneByOrFail'
  | 'save'
  | 'update'
  | 'delete'
  | 'softDelete'
  | 'insert'
  | 'count'
  | 'exists'
  | 'createQueryBuilder',
  Mock
>;

export function repoMock(): RepoMock {
  return {
    find: vi.fn(async () => []),
    findOne: vi.fn(async () => null),
    findOneBy: vi.fn(async () => null),
    findOneByOrFail: vi.fn(async () => {
      throw new Error('findOneByOrFail not stubbed');
    }),
    // Echoes what was saved, with an id, like TypeORM does.
    save: vi.fn(async (value: object) => ({ id: 'saved-id', ...value })),
    update: vi.fn(async () => ({ affected: 1 })),
    delete: vi.fn(async () => ({ affected: 1 })),
    softDelete: vi.fn(async () => ({ affected: 1 })),
    insert: vi.fn(async () => undefined),
    count: vi.fn(async () => 0),
    exists: vi.fn(async () => false),
    createQueryBuilder: vi.fn(() => {
      throw new Error('createQueryBuilder not stubbed');
    }),
  };
}

type EntityClass = abstract new (...args: never[]) => unknown;

export class FakeManager {
  private readonly repos = new Map<EntityClass, RepoMock>();
  readonly query: Mock = vi.fn(async () => []);
  readonly getRepository = vi.fn((entity: EntityClass) => this.repo(entity));

  repo(entity: EntityClass): RepoMock {
    let repo = this.repos.get(entity);
    if (!repo) {
      repo = repoMock();
      this.repos.set(entity, repo);
    }
    return repo;
  }

  /** True when the code under test asked for this entity's repository. */
  touched(entity: EntityClass): boolean {
    return this.getRepository.mock.calls.some(([e]) => e === entity);
  }
}

/** A DataSource whose transactions run the callback on the given manager. */
export function fakeDataSource(manager = new FakeManager()) {
  return {
    manager,
    transaction: vi.fn(async (work: (m: FakeManager) => unknown) =>
      work(manager),
    ),
    getRepository: manager.getRepository,
    query: manager.query,
  };
}

/**
 * A chainable query builder whose result is decided by the parameters the
 * code under test passed to where()/andWhere(): `resolve` sees them merged,
 * so tenant filters (companyId) can be asserted and honoured.
 */
export function queryBuilderMock<T>(
  resolve: (params: Record<string, unknown>) => T | null,
) {
  const params: Record<string, unknown> = {};
  const wheres: string[] = [];
  const qb: Record<string, Mock> = {};
  const chain = (name: string, fn?: (...args: never[]) => void) => {
    qb[name] = vi.fn((...args: never[]) => {
      fn?.(...args);
      return qb;
    });
  };
  const addWhere = (clause: string, p?: Record<string, unknown>) => {
    wheres.push(clause);
    Object.assign(params, p ?? {});
  };
  chain('where', addWhere as never);
  chain('andWhere', addWhere as never);
  for (const name of [
    'innerJoinAndSelect',
    'leftJoinAndSelect',
    'setLock',
    'orderBy',
    'addOrderBy',
    'skip',
    'take',
    'select',
    'addSelect',
    'groupBy',
  ]) {
    chain(name);
  }
  qb.getOne = vi.fn(async () => resolve(params));
  qb.getMany = vi.fn(async () => {
    const row = resolve(params);
    return row ? [row] : [];
  });
  qb.getManyAndCount = vi.fn(async () => {
    const row = resolve(params);
    return row ? [[row], 1] : [[], 0];
  });
  return { qb, params, wheres };
}

export const COMPANY_A = 'company-a';
export const COMPANY_B = 'company-b';

export function actor(
  overrides: Partial<ActiveMembership & { userId: string }> = {},
) {
  return {
    userId: 'user-1',
    membershipId: 'membership-1',
    companyId: COMPANY_A,
    role: MembershipRole.ADMIN,
    ...overrides,
  };
}

/** The audit service is a side channel in these tests: record, don't check. */
export function auditMock() {
  return { log: vi.fn(async (..._args: unknown[]) => undefined) };
}

/** A calendar date safely in the past for "no future dates" validation. */
export const PAST = '2026-01-15';
export const EARLIER = '2026-01-01';
