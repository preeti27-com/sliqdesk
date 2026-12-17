// Lets unit tests run on their own, without databases or a .env file.
// Integration tests get real URLs from scripts/run-tests.ts.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgresql://unused';
process.env.REDIS_URL ??= 'redis://unused';
process.env.BCRYPT_ROUNDS ??= '4';
process.env.LOG_LEVEL ??= 'silent';
