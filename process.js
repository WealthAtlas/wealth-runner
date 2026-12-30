import { spawn } from 'node:child_process';

const MOST = 20 * 1024 * 1024; // characters of an answer

/** Runs a program without a shell, with `input` on its stdin. Stopped after `timeout`. */
export function run(program, args, { input, timeout, env, cwd }) {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { env, cwd, stdio: 'pipe' });
    let [stdout, stderr, stopped] = ['', '', ''];
    const stop = why => {
      stopped = why;
      child.kill('SIGKILL');
    };
    const timer = setTimeout(() => stop('time'), timeout);
    child.stdout.setEncoding('utf8').on('data', text => {
      stdout += text;
      if (stdout.length > MOST) stop('size');
    });
    child.stderr.setEncoding('utf8').on('data', text => (stderr = (stderr + text).slice(-5000)));
    child.stdin.on('error', () => {}); // it ended without reading: its answer tells why
    child.on('error', error => (clearTimeout(timer), reject(error)));
    child.on('close', code => (clearTimeout(timer), resolve({ code, stdout, stderr, stopped })));
    child.stdin.end(input);
  });
}
