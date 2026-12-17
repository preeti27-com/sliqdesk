/**
 * OpenAPI 3.1 description of the API, served at /api/docs.
 * tests/integration/docs.test.ts fails if a route is missing here.
 */
type Schema = Record<string, unknown>;

const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });
const list = (items: Schema): Schema => ({ type: 'array', items });
const obj = (properties: Record<string, Schema>, required = Object.keys(properties)): Schema => ({
  type: 'object',
  properties,
  ...(required.length > 0 ? { required } : {}),
});
const str: Schema = { type: 'string' };
const int: Schema = { type: 'integer' };
const bool: Schema = { type: 'boolean' };
const uuid: Schema = { type: 'string', format: 'uuid' };
const date: Schema = { type: 'string', format: 'date-time' };
const email: Schema = { type: 'string', format: 'email' };
const nullable = (schema: Schema): Schema => ({ anyOf: [schema, { type: 'null' }] });
const password: Schema = {
  type: 'string',
  format: 'password',
  minLength: 8,
  description: 'At least one letter and one number, at most 72 bytes',
};

const errors: Record<number, string> = {
  400: 'Invalid input',
  401: 'Not signed in, or the session has ended',
  403: 'Not permitted for your role',
  404: 'Does not exist in your organization',
  409: 'Conflicts with the current state',
  429: 'Too many attempts',
};

interface Operation {
  tag: string;
  summary: string;
  description?: string;
  query?: Record<string, Schema>;
  id?: boolean;
  body?: Schema;
  /** Schema of `data` in the success envelope. */
  data: Schema;
  meta?: Schema;
  status?: 200 | 201;
  errors?: number[];
  public?: boolean;
}

function operation(op: Operation) {
  const failures = [...(op.public ? [] : [401]), ...(op.errors ?? [])].sort();
  return {
    tags: [op.tag],
    summary: op.summary,
    ...(op.description ? { description: op.description } : {}),
    ...(op.public ? { security: [] } : {}),
    parameters: [
      ...(op.id ? [{ name: 'id', in: 'path', required: true, schema: uuid }] : []),
      ...Object.entries(op.query ?? {}).map(([name, schema]) => ({ name, in: 'query', schema })),
    ],
    ...(op.body
      ? { requestBody: { required: true, content: { 'application/json': { schema: op.body } } } }
      : {}),
    responses: {
      [op.status ?? 200]: {
        description: 'Success',
        content: {
          'application/json': {
            schema: obj({
              success: { const: true },
              data: op.data,
              ...(op.meta ? { meta: op.meta } : {}),
            }),
          },
        },
      },
      ...Object.fromEntries(
        failures.map((status) => [
          status,
          {
            description: errors[status],
            content: { 'application/json': { schema: ref('Error') } },
          },
        ]),
      ),
    },
  };
}

const paging = {
  page: { ...int, minimum: 1, default: 1 },
  limit: { ...int, minimum: 1, maximum: 100, default: 20 },
};
const ticketSummary: Record<string, Schema> = {
  id: uuid,
  number: { ...int, description: 'Readable number, unique within the organization' },
  title: str,
  status: ref('TicketStatus'),
  priority: ref('TicketPriority'),
  isOverdue: bool,
  slaDueAt: nullable(date),
  slaRespondedAt: nullable(date),
  createdAt: date,
  updatedAt: date,
  creator: ref('Person'),
  assignee: nullable(ref('Person')),
};
const session = obj({
  user: ref('Profile'),
  token: { ...str, description: 'For API clients. Browsers use the httpOnly cookie.' },
});
const ticketInput: Record<string, Schema> = {
  title: { ...str, minLength: 3, maxLength: 200 },
  description: { ...str, minLength: 1, maxLength: 10000 },
  priority: ref('TicketPriority'),
  assigneeId: { ...nullable(uuid), description: 'An Admin or Agent in your organization' },
};

export const openApiDocument = {
  openapi: '3.1.0',
  info: {
    title: 'SliqDesk API',
    version: '1.0.0',
    description:
      'Multi-tenant support tickets. Every request is scoped to the organization of the signed-in ' +
      'user; an ID from another organization is answered with 404. Log in below, then call the ' +
      'other endpoints: the session cookie is sent automatically.',
  },
  servers: [{ url: '/' }],
  security: [{ cookie: [] }, { bearer: [] }],
  tags: [
    'Auth',
    'Tickets',
    'Comments',
    'Members',
    'Organization',
    'Dashboard',
    'Notifications',
    'System',
  ].map((name) => ({ name })),
  paths: {
    '/api/health': {
      get: operation({
        tag: 'System',
        summary: 'Dependency health',
        description: 'Returns 503 with the same body when a dependency is down.',
        data: obj({ database: str, redis: str }),
        public: true,
      }),
    },
    '/api/auth/signup': {
      post: operation({
        tag: 'Auth',
        summary: 'Create an organization and its first Admin',
        body: obj({ name: str, email, password, organizationName: str }),
        data: session,
        status: 201,
        errors: [400, 409, 429],
        public: true,
      }),
    },
    '/api/auth/login': {
      post: operation({
        tag: 'Auth',
        summary: 'Log in',
        body: obj({ email, password: { type: 'string', format: 'password' } }),
        data: session,
        errors: [400, 401, 429],
        public: true,
      }),
    },
    '/api/auth/logout': {
      post: operation({
        tag: 'Auth',
        summary: 'End this session',
        data: obj({ loggedOut: bool }),
      }),
    },
    '/api/auth/me': {
      get: operation({ tag: 'Auth', summary: 'Current user', data: obj({ user: ref('Profile') }) }),
      patch: operation({
        tag: 'Auth',
        summary: 'Change your name',
        body: obj({ name: str }),
        data: obj({ user: ref('Profile') }),
        errors: [400],
      }),
    },
    '/api/auth/change-password': {
      post: operation({
        tag: 'Auth',
        summary: 'Change your password and end your other sessions',
        body: obj({ currentPassword: str, newPassword: password }),
        data: obj({ token: str }),
        errors: [400, 429],
      }),
    },
    '/api/tickets': {
      get: operation({
        tag: 'Tickets',
        summary: 'List tickets',
        query: {
          ...paging,
          status: ref('TicketStatus'),
          priority: ref('TicketPriority'),
          assigneeId: { ...str, description: 'A user ID, "me" or "unassigned"' },
          overdue: bool,
          search: { ...str, description: 'Title, description or ticket number' },
          sortBy: {
            enum: ['createdAt', 'updatedAt', 'priority', 'status', 'number'],
            default: 'createdAt',
          },
          sortOrder: { enum: ['asc', 'desc'], default: 'desc' },
        },
        data: list(ref('TicketSummary')),
        meta: ref('PageMeta'),
        errors: [400],
      }),
      post: operation({
        tag: 'Tickets',
        summary: 'Create a ticket (Admin, Agent)',
        description: 'HIGH and URGENT tickets start an SLA window.',
        body: obj(ticketInput, ['title', 'description']),
        data: ref('Ticket'),
        status: 201,
        errors: [400, 403],
      }),
    },
    '/api/tickets/{id}': {
      get: operation({
        tag: 'Tickets',
        summary: 'Ticket details with timeline',
        id: true,
        data: ref('Ticket'),
        errors: [400, 404],
      }),
      patch: operation({
        tag: 'Tickets',
        summary: 'Update a ticket (Admin; Agent if unassigned or their own)',
        description:
          'Moves: OPEN to IN_PROGRESS or CLOSED; IN_PROGRESS to OPEN or RESOLVED; RESOLVED to ' +
          'IN_PROGRESS or CLOSED. CLOSED is final and answers 409.',
        id: true,
        body: obj({ ...ticketInput, status: ref('TicketStatus') }, []),
        data: ref('Ticket'),
        errors: [400, 403, 404, 409],
      }),
    },
    '/api/tickets/{id}/comments': {
      get: operation({
        tag: 'Comments',
        summary: 'Comments, oldest first',
        id: true,
        query: { ...paging, limit: { ...paging.limit, default: 100 } },
        data: list(ref('Comment')),
        meta: ref('PageMeta'),
        errors: [400, 404],
      }),
      post: operation({
        tag: 'Comments',
        summary: 'Add a comment (Admin, Agent)',
        description: 'The first comment before the deadline satisfies the SLA.',
        id: true,
        body: obj({ body: { ...str, minLength: 1, maxLength: 5000 } }),
        data: ref('Comment'),
        status: 201,
        errors: [400, 403, 404, 409],
      }),
    },
    '/api/members': {
      get: operation({ tag: 'Members', summary: 'List members', data: list(ref('Member')) }),
      post: operation({
        tag: 'Members',
        summary: 'Add a member (Admin)',
        body: obj({ name: str, email, password, role: ref('Role') }),
        data: ref('Member'),
        status: 201,
        errors: [400, 403, 409],
      }),
    },
    '/api/members/{id}': {
      patch: operation({
        tag: 'Members',
        summary: 'Change a role (Admin)',
        id: true,
        body: obj({ role: ref('Role') }),
        data: ref('Member'),
        errors: [400, 403, 404, 409],
      }),
      delete: operation({
        tag: 'Members',
        summary: 'Remove a member (Admin)',
        description: 'Ends their access immediately and unassigns their active tickets.',
        id: true,
        data: obj({ id: uuid }),
        errors: [400, 403, 404, 409],
      }),
    },
    '/api/organization': {
      patch: operation({
        tag: 'Organization',
        summary: 'Rename the organization (Admin)',
        body: obj({ name: str }),
        data: obj({ id: uuid, name: str, createdAt: date }),
        errors: [400, 403],
      }),
    },
    '/api/dashboard/stats': {
      get: operation({
        tag: 'Dashboard',
        summary: 'Counts, recent tickets and recent activity',
        data: obj({
          total: int,
          overdue: int,
          assignedToMe: int,
          byStatus: obj({ OPEN: int, IN_PROGRESS: int, RESOLVED: int, CLOSED: int }),
          byPriority: obj({ LOW: int, MEDIUM: int, HIGH: int, URGENT: int }),
          recentTickets: list({ type: 'object' }),
          recentActivity: list(ref('Activity')),
        }),
      }),
    },
    '/api/notifications': {
      get: operation({
        tag: 'Notifications',
        summary: 'Your notifications, newest first',
        query: { ...paging, unread: bool },
        data: list(ref('Notification')),
        meta: { allOf: [ref('PageMeta'), obj({ unreadCount: int })] },
        errors: [400],
      }),
    },
    '/api/notifications/read-all': {
      patch: operation({
        tag: 'Notifications',
        summary: 'Mark all as read',
        data: obj({ updated: int }),
      }),
    },
    '/api/notifications/{id}/read': {
      patch: operation({
        tag: 'Notifications',
        summary: 'Mark one as read',
        id: true,
        data: ref('Notification'),
        errors: [400, 404],
      }),
    },
  },
  components: {
    securitySchemes: {
      cookie: { type: 'apiKey', in: 'cookie', name: 'sliqdesk_session' },
      bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      Role: { type: 'string', enum: ['ADMIN', 'AGENT', 'VIEWER'] },
      TicketStatus: { type: 'string', enum: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] },
      TicketPriority: { type: 'string', enum: ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] },
      Error: obj({
        success: { const: false },
        error: obj(
          {
            code: { ...str, examples: ['VALIDATION_ERROR', 'TICKET_CLOSED'] },
            message: str,
            details: list(obj({ field: str, message: str })),
          },
          ['code', 'message'],
        ),
      }),
      PageMeta: obj({ page: int, limit: int, total: int, totalPages: int }),
      Person: obj({ id: uuid, name: str, role: ref('Role'), removedAt: nullable(date) }),
      Member: obj({ id: uuid, name: str, email, role: ref('Role'), createdAt: date }),
      Profile: obj({
        id: uuid,
        name: str,
        email,
        role: ref('Role'),
        createdAt: date,
        organization: obj({ id: uuid, name: str, createdAt: date }),
      }),
      TicketSummary: obj(ticketSummary),
      Ticket: obj({
        ...ticketSummary,
        description: str,
        organizationId: uuid,
        slaAlerts: list(obj({ id: uuid, dueAt: date, createdAt: date })),
        activities: list(ref('Activity')),
      }),
      Comment: obj({
        id: uuid,
        ticketId: uuid,
        body: str,
        createdAt: date,
        author: ref('Person'),
      }),
      Activity: obj({
        id: uuid,
        type: str,
        data: { type: 'object' },
        createdAt: date,
        actor: { ...nullable(ref('Person')), description: 'Null when the system acted' },
      }),
      Notification: obj({
        id: uuid,
        type: str,
        title: str,
        body: str,
        ticketId: nullable(uuid),
        readAt: nullable(date),
        createdAt: date,
      }),
    },
  },
};
