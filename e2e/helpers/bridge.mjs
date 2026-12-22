// WSL cannot reach Chrome's debug port on Windows, so this listens here and relays each connection.
// Usage: node e2e/helpers/bridge.mjs owner|second
import { execFileSync, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const ACCOUNTS = { owner: { chrome: 9333, port: 9464 }, second: { chrome: 9334, port: 9465 } };
const account = ACCOUNTS[process.argv[2] ?? 'owner'];
if (!account) throw new Error('Use owner or second.');
const relay = execFileSync('wslpath', ['-w', fileURLToPath(new URL('./relay.ps1', import.meta.url))]).toString().trim();

const server = new WebSocketServer({ host: '127.0.0.1', port: account.port });
server.on('error', (error) => {
  console.error(error.message);
  process.exit(1);
});
server.on('listening', () => console.log(`Bridge ready on ${account.port}`));
server.on('connection', (socket) => {
  const shell = spawn('/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe', [
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', relay, '-Port', String(account.chrome),
  ]);
  createInterface({ input: shell.stdout, crlfDelay: Infinity }).on('line', (line) => line.trim() && socket.send(line));
  shell.stderr.on('data', (data) => console.error(String(data).trim()));
  shell.on('exit', () => socket.close());
  socket.on('message', (data) => shell.stdin.write(`${String(data).replace(/\n/g, '\\n')}\n`));
  socket.on('close', () => shell.kill());
});
