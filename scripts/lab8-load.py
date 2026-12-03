"""Run the prescribed 5/20/50/100 user Locust profiles and measure the Node process."""
import argparse
import csv
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
import psutil
import requests


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', required=True)
    parser.add_argument('--quick', action='store_true', help='CI smoke: 5 users / 15 seconds, not the full lab')
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    node = shutil.which('node')
    if not node:
        raise RuntimeError('Node.js is required')
    port = 3005
    base = f'http://127.0.0.1:{port}'
    env = dict(os.environ, PORT=str(port), RELAXCAPS_STORAGE='memory')
    results = []
    with (output / 'load-server.log').open('w', encoding='utf-8') as log:
        server = subprocess.Popen([node, str(root / 'server.js'), '--memory'], cwd=root, env=env, stdout=log, stderr=log)
        try:
            for _ in range(80):
                try:
                    if requests.get(base + '/api/health', timeout=1).json().get('storage') == 'memory':
                        break
                except requests.RequestException:
                    time.sleep(0.2)
            else:
                raise RuntimeError('Isolated load server did not start')
            session = requests.Session()
            session.post(base + '/api/auth/login', json={'login': 'demo_guest', 'password': 'RelaxDemo2026'}, timeout=5).raise_for_status()
            env['RELAXCAPS_LOAD_COOKIE'] = '; '.join(f'{k}={v}' for k, v in session.cookies.items())
            node_process = psutil.Process(server.pid)
            profiles = [(5, 15)] if args.quick else [(5, 60), (20, 120), (50, 180), (100, 180)]
            for users, seconds in profiles:
                prefix = output / f'load-{users}'
                samples = []
                node_process.cpu_percent()
                with (output / f'load-{users}.log').open('w', encoding='utf-8') as profile_log:
                    proc = subprocess.Popen([sys.executable, '-m', 'locust', '-f', str(root / 'tests/load/locustfile.py'), '--headless', '--host', base,
                        '--users', str(users), '--spawn-rate', str(users), '--run-time', f'{seconds}s', '--stop-timeout', '3',
                        '--csv', str(prefix), '--csv-full-history', '--only-summary'], cwd=root, env=env, stdout=profile_log, stderr=profile_log)
                    started = time.monotonic()
                    while proc.poll() is None:
                        time.sleep(1)
                        samples.append({'elapsed_s': round(time.monotonic() - started, 2), 'cpu_percent_one_core': node_process.cpu_percent(),
                                        'rss_mb': round(node_process.memory_info().rss / 1024 ** 2, 2)})
                with (output / f'load-{users}-resources.csv').open('w', newline='', encoding='utf-8') as resource_file:
                    writer = csv.DictWriter(resource_file, fieldnames=['elapsed_s', 'cpu_percent_one_core', 'rss_mb'])
                    writer.writeheader()
                    writer.writerows(samples)
                with Path(str(prefix) + '_stats.csv').open(encoding='utf-8-sig', newline='') as stats_file:
                    aggregate = next(row for row in csv.DictReader(stats_file) if row['Name'] == 'Aggregated')
                count = int(aggregate['Request Count'])
                failures = int(aggregate['Failure Count'])
                result = {'users': users, 'duration_s': seconds, 'requests': count, 'failures': failures,
                    'error_percent': round(failures / max(1, count) * 100, 3), 'rps': float(aggregate['Requests/s']),
                    'average_ms': float(aggregate['Average Response Time']), 'p50_ms': float(aggregate['50%']),
                    'p95_ms': float(aggregate['95%']), 'p99_ms': float(aggregate['99%']),
                    'cpu_average_percent_one_core': round(sum(s['cpu_percent_one_core'] for s in samples) / max(1, len(samples)), 2),
                    'cpu_peak_percent_one_core': max((s['cpu_percent_one_core'] for s in samples), default=0),
                    'rss_peak_mb': max((s['rss_mb'] for s in samples), default=0), 'exit_code': proc.returncode}
                results.append(result)
                (output / 'load-summary.json').write_text(json.dumps({'mode': 'quick' if args.quick else 'full', 'storage': 'memory', 'profiles': results}, ensure_ascii=False, indent=2), encoding='utf-8')
                print(json.dumps(result), flush=True)
        finally:
            server.terminate()
            try:
                server.wait(timeout=10)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait()
    return 1 if any(r['failures'] or r['exit_code'] for r in results) else 0


if __name__ == '__main__':
    raise SystemExit(main())
