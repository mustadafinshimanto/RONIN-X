import net from 'net';
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const server = net.createServer((socket) => {
    console.log('Client connected from:', socket.remoteAddress);
    const ronin = spawn('node', [path.join(__dirname, 'index.js')], {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, FORCE_COLOR: '1', TERM: 'xterm-256color' }
    });
    socket.pipe(ronin.stdin);
    ronin.stdout.pipe(socket);
    ronin.stderr.pipe(socket);
    ronin.on('close', () => socket.end());
    socket.on('error', (err) => {
        console.error('Socket error:', err);
        ronin.kill();
    });
    socket.on('close', () => ronin.kill());
});
server.listen(2222, '0.0.0.0', () => console.log('Listening on 2222...'));
