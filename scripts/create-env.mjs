// Creates backend/.env with a random JWT secret. Never overwrites one.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const target = new URL('../backend/.env', import.meta.url);
if (existsSync(target)) {
  console.log('backend/.env already exists; left unchanged.');
} else {
  const example = readFileSync(new URL('../backend/.env.example', import.meta.url), 'utf8');
  const secret = randomBytes(48).toString('hex');
  writeFileSync(target, example.replace(/^JWT_SECRET=$/m, `JWT_SECRET=${secret}`));
  console.log('Created backend/.env');
}
