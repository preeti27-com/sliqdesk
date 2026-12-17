// The slim image has neither curl nor wget.
import http from 'node:http';
import process from 'node:process';

const request = http.get(process.argv[2], { agent: false, timeout: 4_000 }, (response) => {
  response.resume();
  process.exitCode = response.statusCode === 200 ? 0 : 1;
});
request.on('timeout', () => request.destroy(new Error('timeout')));
request.on('error', () => {
  process.exitCode = 1;
});
