import { type Prisma, PrismaClient, type TicketPriority, type TicketStatus } from '@prisma/client';
import { hashPassword } from '../src/lib/password';
import { hasSla, slaDeadline } from '../src/sla/policy';

/**
 * Development data: two organizations with an Admin, an Agent and a Viewer
 * each. Does nothing if the database already has an organization, so it is safe
 * to run on every container start.
 */
const prisma = new PrismaClient();

/** The status each seeded ticket was last moved from, for its timeline. */
const cameFrom: Record<TicketStatus, TicketStatus> = {
  OPEN: 'OPEN',
  IN_PROGRESS: 'OPEN',
  RESOLVED: 'IN_PROGRESS',
  CLOSED: 'RESOLVED',
};

const PASSWORD = 'Password123!';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

type Who = 'admin' | 'agent' | 'viewer';

interface SeedTicket {
  title: string;
  description: string;
  priority: TicketPriority;
  status: TicketStatus;
  hoursAgo: number;
  creator: 'admin' | 'agent';
  assignee?: 'admin' | 'agent';
  /** Posted `after` minutes after the ticket was created. */
  comments?: { by: 'admin' | 'agent'; after: number; body: string }[];
}

interface SeedOrganization {
  name: string;
  people: Record<Who, { name: string; email: string }>;
  tickets: SeedTicket[];
}

const organizations: SeedOrganization[] = [
  {
    name: 'Acme Logistics',
    people: {
      admin: { name: 'Maya Chen', email: 'admin@acme.test' },
      agent: { name: 'Daniel Okafor', email: 'agent@acme.test' },
      viewer: { name: 'Priya Nair', email: 'viewer@acme.test' },
    },
    tickets: [
      {
        title: "Tracking page shows last week's delivery status",
        description:
          'Three customers report that the tracking page still shows "Out for delivery" for parcels that arrived last Tuesday.',
        priority: 'HIGH',
        status: 'IN_PROGRESS',
        hoursAgo: 5,
        creator: 'admin',
        assignee: 'agent',
        comments: [
          {
            by: 'agent',
            after: 3,
            body: 'Reproduced with two of the tracking numbers. Looking at the carrier sync job now.',
          },
          {
            by: 'admin',
            after: 40,
            body: 'Thanks. Please post here when the sync has caught up so I can tell the customers.',
          },
        ],
      },
      {
        title: 'Cannot download invoices as PDF',
        description:
          'The download button on the billing page returns an empty file in Safari. Chrome works.',
        priority: 'MEDIUM',
        status: 'OPEN',
        hoursAgo: 9,
        creator: 'agent',
        assignee: 'agent',
      },
      {
        title: 'Warehouse scanner login fails after update',
        description:
          'Handheld scanners at the Leeds depot reject every login since the 4.2 update. Staff are logging parcels on paper.',
        priority: 'URGENT',
        status: 'OPEN',
        hoursAgo: 2,
        creator: 'admin',
      },
      {
        title: 'Add a second contact to our account',
        description: 'Customer wants delivery alerts sent to their office manager as well.',
        priority: 'LOW',
        status: 'RESOLVED',
        hoursAgo: 28,
        creator: 'agent',
        assignee: 'agent',
        comments: [
          {
            by: 'agent',
            after: 65,
            body: 'Added the second contact and sent a test alert to both addresses.',
          },
        ],
      },
      {
        title: 'Duplicate charge on November invoice',
        description: 'Order 48213 was billed twice. The customer has attached both statements.',
        priority: 'HIGH',
        status: 'CLOSED',
        hoursAgo: 52,
        creator: 'admin',
        assignee: 'agent',
        comments: [
          {
            by: 'agent',
            after: 4,
            body: 'Confirmed the duplicate. Refund requested from finance.',
          },
          {
            by: 'admin',
            after: 190,
            body: 'Refund issued and the customer has confirmed it arrived.',
          },
        ],
      },
      {
        title: 'Address validation rejects flat numbers',
        description: 'Addresses such as "Flat 2/1" are refused at checkout because of the slash.',
        priority: 'MEDIUM',
        status: 'IN_PROGRESS',
        hoursAgo: 31,
        creator: 'agent',
        assignee: 'admin',
        comments: [
          {
            by: 'admin',
            after: 22,
            body: 'The validator only allows letters, digits and spaces. Fix is in review.',
          },
        ],
      },
      {
        title: 'Request for a monthly delivery report',
        description:
          'Customer would like a CSV of completed deliveries on the first of each month.',
        priority: 'LOW',
        status: 'OPEN',
        hoursAgo: 74,
        creator: 'agent',
      },
    ],
  },
  {
    name: 'Northwind Health',
    people: {
      admin: { name: 'Elena Rossi', email: 'admin@northwind.test' },
      agent: { name: 'Tom Becker', email: 'agent@northwind.test' },
      viewer: { name: 'Aisha Khan', email: 'viewer@northwind.test' },
    },
    tickets: [
      {
        title: 'Appointment reminders sent twice',
        description:
          'Patients at the Riverside clinic receive two identical text reminders for each appointment.',
        priority: 'HIGH',
        status: 'OPEN',
        hoursAgo: 4,
        creator: 'admin',
        assignee: 'agent',
        comments: [
          {
            by: 'agent',
            after: 2,
            body: 'Two reminder schedules are active for this clinic. Checking which one to remove.',
          },
        ],
      },
      {
        title: 'Booking calendar is slow on Monday mornings',
        description: 'The calendar takes about 20 seconds to open between 8 and 9 am.',
        priority: 'MEDIUM',
        status: 'IN_PROGRESS',
        hoursAgo: 26,
        creator: 'agent',
        assignee: 'agent',
      },
      {
        title: 'New clinic needs staff accounts',
        description:
          'Please create accounts for the six receptionists starting at the Harbour clinic.',
        priority: 'LOW',
        status: 'CLOSED',
        hoursAgo: 96,
        creator: 'admin',
        assignee: 'agent',
        comments: [
          {
            by: 'agent',
            after: 120,
            body: 'All six accounts are ready and the invitations have been sent.',
          },
        ],
      },
      {
        title: 'Video consultations drop after ten minutes',
        description: 'Calls disconnect at the ten-minute mark for patients on mobile data.',
        priority: 'URGENT',
        status: 'OPEN',
        hoursAgo: 1,
        creator: 'agent',
      },
    ],
  },
];

async function seedOrganization(
  tx: Prisma.TransactionClient,
  seed: SeedOrganization,
  hash: string,
) {
  const now = Date.now();
  const foundedAt = new Date(now - 120 * HOUR);
  const organization = await tx.organization.create({
    data: { name: seed.name, lastTicketNumber: seed.tickets.length, createdAt: foundedAt },
  });
  const organizationId = organization.id;

  const ids = {} as Record<Who, string>;
  for (const who of ['admin', 'agent', 'viewer'] as const) {
    const user = await tx.user.create({
      data: {
        ...seed.people[who],
        organizationId,
        passwordHash: hash,
        role: who === 'admin' ? 'ADMIN' : who === 'agent' ? 'AGENT' : 'VIEWER',
        createdAt: foundedAt,
      },
    });
    ids[who] = user.id;
  }

  // Oldest first, so ticket numbers follow creation order.
  const tickets = [...seed.tickets].sort((a, b) => b.hoursAgo - a.hoursAgo);
  for (const [index, ticket] of tickets.entries()) {
    const createdAt = new Date(now - ticket.hoursAgo * HOUR);
    const at = (minutes: number) => new Date(createdAt.getTime() + minutes * MINUTE);
    const comments = ticket.comments ?? [];
    const lastComment = comments.at(-1);

    // The seeded history uses a 5-minute SLA. Tickets answered in time look
    // answered; unanswered ones are left for the worker, which finds them on
    // its first sweep and raises genuine alerts.
    const slaDueAt = hasSla(ticket.priority) ? slaDeadline(createdAt, 5) : null;
    const { id: ticketId } = await tx.ticket.create({
      data: {
        organizationId,
        number: index + 1,
        title: ticket.title,
        description: ticket.description,
        priority: ticket.priority,
        status: ticket.status,
        creatorId: ids[ticket.creator],
        assigneeId: ticket.assignee ? ids[ticket.assignee] : null,
        slaDueAt,
        slaRespondedAt: slaDueAt && comments[0] ? at(comments[0].after) : null,
        createdAt,
        updatedAt: lastComment ? at(lastComment.after) : createdAt,
      },
    });
    await tx.activity.create({
      data: {
        organizationId,
        ticketId,
        actorId: ids[ticket.creator],
        type: 'TICKET_CREATED',
        createdAt,
      },
    });
    for (const comment of comments) {
      const entry = { organizationId, ticketId, createdAt: at(comment.after) };
      await tx.comment.create({
        data: { ...entry, authorId: ids[comment.by], body: comment.body },
      });
      await tx.activity.create({
        data: { ...entry, actorId: ids[comment.by], type: 'COMMENT_ADDED' },
      });
    }
    if (ticket.status !== 'OPEN') {
      await tx.activity.create({
        data: {
          organizationId,
          ticketId,
          actorId: ids[ticket.assignee ?? 'admin'],
          type: 'STATUS_CHANGED',
          data: { from: cameFrom[ticket.status], to: ticket.status },
          createdAt: at((lastComment?.after ?? 15) + 1),
        },
      });
    }
  }
}

async function main() {
  if ((await prisma.organization.count()) > 0) {
    console.log('Seed skipped: the database already has data.');
    return;
  }
  const hash = await hashPassword(PASSWORD);
  await prisma.$transaction(
    async (tx) => {
      for (const organization of organizations) await seedOrganization(tx, organization, hash);
    },
    { timeout: 30_000 },
  );
  console.log(`Seeded ${organizations.map(({ name }) => name).join(' and ')}.`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
