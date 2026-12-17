/**
 * Checks a running, seeded stack from the outside:
 *   node scripts/smoke-test.mjs [http://localhost:8080]
 * Creates one ticket per run. With --sla it also waits for the deadline, so
 * start the stack with a short one, for example SLA_MINUTES=0.25.
 */
const base = process.argv[2]?.startsWith('http') ? process.argv[2] : 'http://localhost:8080';
const waitForSla = process.argv.includes('--sla');

async function call(path, { token, method = 'GET', body } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body && JSON.stringify(body),
  });
  const isJson = response.headers.get('content-type')?.includes('json');
  return { status: response.status, body: isJson ? await response.json() : await response.text() };
}

function check(name, condition, detail) {
  if (!condition) throw new Error(`${name}: ${JSON.stringify(detail)}`);
  console.log(`ok   ${name}`);
}

async function login(email) {
  const result = await call('/api/auth/login', {
    method: 'POST',
    body: { email, password: 'Password123!' },
  });
  check(`log in as ${email}`, result.status === 200, result);
  return result.body.data.token;
}

async function main() {
  const health = await call('/api/health');
  check('database and Redis are up', health.status === 200, health);
  const page = await call('/tickets');
  check('frontend serves deep links', page.status === 200 && page.body.includes('id="root"'), page);
  const docs = await call('/api/docs/');
  check('API docs are served', docs.status === 200, docs.status);
  const handshake = await call('/socket.io/?EIO=4&transport=polling');
  check('Socket.IO is reachable', String(handshake.body).includes('"sid"'), handshake);

  const acme = await login('admin@acme.test');
  const viewer = await login('viewer@acme.test');
  const northwind = await login('admin@northwind.test');

  const newTicket = { title: 'Smoke test', description: 'Safe to close', priority: 'URGENT' };
  const created = await call('/api/tickets', { token: acme, method: 'POST', body: newTicket });
  check('admin creates a ticket', created.status === 201, created);
  const denied = await call('/api/tickets', { token: viewer, method: 'POST', body: newTicket });
  check('viewer may not', denied.status === 403, denied);
  const path = `/api/tickets/${created.body.data.id}`;
  const foreign = await call(path, { token: northwind });
  check('other organization gets 404', foreign.status === 404, foreign);

  if (waitForSla) {
    const deadline = new Date(created.body.data.slaDueAt).getTime() + 15_000;
    let ticket;
    do {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      ticket = (await call(path, { token: acme })).body.data;
    } while (!ticket.isOverdue && Date.now() < deadline);
    check(
      'worker marks it overdue once',
      ticket.isOverdue && ticket.slaAlerts.length === 1,
      ticket,
    );
  }
}

main().catch((error) => {
  console.error(`FAIL ${error.message}`);
  process.exit(1);
});
