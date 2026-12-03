"""Build a printable report from real JUnit, API, Locust and SQL evidence."""
import argparse
from datetime import datetime
import html
import json
from pathlib import Path
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    folder = Path(args.output).resolve()
    read = lambda name: json.loads((folder / name).read_text(encoding='utf-8-sig'))
    load = read('load-summary.json')['profiles']
    api = read('api-evidence.json')
    sql = read('sql-transaction.json')
    support_sql = read('support-sql.json')
    audit = read('npm-audit.json')['metadata']['vulnerabilities']
    bandit = read('bandit.json')
    node_cases = ET.parse(folder / 'node-tests.xml').findall('.//testcase')
    py_cases = ET.parse(folder / 'pytest.xml').findall('.//testcase')
    failed = sum(c.find('failure') is not None or c.find('error') is not None for c in node_cases + py_cases)
    ci = read('github-ci.json') if (folder / 'github-ci.json').exists() else {'status': 'pending'}
    plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 10})
    fig, axes = plt.subplots(2, 2, figsize=(10.8, 6.5), layout='constrained')
    users = [r['users'] for r in load]
    for ax, key, title, unit in [(axes[0, 0], 'p95_ms', 'Время ответа p95', 'мс'), (axes[0, 1], 'rps', 'Пропускная способность', 'запросов/с'), (axes[1, 0], 'cpu_average_percent_one_core', 'CPU процесса Node (одно ядро = 100%)', '%'), (axes[1, 1], 'rss_peak_mb', 'Пиковая память процесса Node', 'МБ')]:
        ax.plot(users, [r[key] for r in load], '-o', color='#315d74', linewidth=2, markerfacecolor='#bed77d', markersize=7)
        ax.set_title(title, loc='left', fontsize=11)
        ax.set_xlabel('Виртуальные пользователи')
        ax.set_ylabel(unit)
        ax.set_xticks(users)
        ax.grid(alpha=.2)
        ax.spines[['top', 'right']].set_visible(False)
    fig.savefig(folder / 'load-charts.svg', facecolor='white')
    fig.savefig(folder / 'load-charts.png', dpi=150, facecolor='white')
    plt.close(fig)
    esc = lambda value: html.escape(str(value))
    load_rows = ''.join('<tr>' + ''.join(f'<td>{esc(value)}</td>' for value in [r['users'], r['duration_s'], r['requests'], f"{r['rps']:.2f}", f"{r['average_ms']:.2f}", r['p95_ms'], r['p99_ms'], r['error_percent'], r['cpu_average_percent_one_core'], r['rss_peak_mb']]) + '</tr>' for r in load)
    api_rows = ''.join(f"<tr><td>{i+1}</td><td>{esc(r['case'])}</td><td>{r['expected']}</td><td>{r['actual']}</td><td><details><summary>Ответ</summary><pre>{esc(json.dumps(r['body'], ensure_ascii=False, indent=2))}</pre></details></td></tr>" for i, r in enumerate(api))
    components = [
        ['Интерфейс / HTML, компоненты', 'Форма → fetch → API; ответ → DOM', 'Неверное поле; потеря соединения', 'pytest API + ручная проверка браузера'],
        ['HTTP / Express app.js', 'Маршруты → авторизация → бизнес-сервисы', 'Некорректный JSON; неизвестный ресурс', 'Node integration + pytest'],
        ['Авторизация и восстановление', 'Cookie сессии → пользователь; код → смена пароля', 'Истёкший код; повторное использование', 'Node: почта, временные коды, отзыв сессий'],
        ['Бронирование и платежи', 'Проверка доступности → цена → репозиторий', 'Пересечение интервалов; повтор платежа', 'Unit, concurrency, API, SQL smoke'],
        ['SQL Server Express', 'Параметризованный SQL через адаптер', 'NULL в обязательном поле; откат незавершённой транзакции', 'Реальные CRUD/rollback + прикладные SQL-проверки'],
        ['Чат поддержки', 'Гость / администратор → сервис → SQL сообщения', 'Чтение чужого диалога; запись в закрытый диалог', '13 новых Node-тестов + pytest + SQL + браузер'],
        ['Почта SMTP', 'Сервис восстановления → почтовый адаптер', 'Недоступность отправки; просроченный код', 'Тестовый адаптер, без реальной отправки'],
        ['PDF и отчёты', 'Данные брони → PDFKit / CSV', 'Чужая квитанция; неэкранированные данные', 'Integration PDF + report-export'],
        ['3D / Three.js', 'Локальные модули, PBR-карты, WebGL', 'WebGL недоступен; не загрузилась текстура', 'Браузер: вход внутрь, ракурсы, материалы, fallback в коде']
    ]
    component_rows = ''.join('<tr>' + ''.join(f'<td>{esc(c)}</td>' for c in row) + '</tr>' for row in components)
    security = [
        ('Пустой / слабый пароль', '400, создание аккаунта отклонено', 'pytest weak_password'),
        ('Несуществующий логин', '401, вход отклонён', 'pytest wrong_login'),
        ('Запрос без авторизации', '401 для защищённых ресурсов', 'Node IT-17; pytest unauthenticated'),
        ('Обычный пользователь выполняет действие администратора', '403', 'Node support; pytest user_cannot_admin'),
        ('Некорректный формат JSON', '400 / INVALID_JSON', 'Node IT-18; pytest malformed_json'),
        ('Запрос с чужого Origin', '403, данные не изменены', 'Node IT-20; support; pytest csrf'),
        ('Чужой диалог / поддельный токен', '404, сведения не раскрыты', 'Node support access isolation'),
        ('HTML в сообщении', 'Хранится как текст; DOM использует textContent', 'Node stored HTML + браузерная проверка'),
        ('Спам сообщениями', '21-я отправка за минуту → 429', 'Node support rate limit'),
        ('Временный код администратора', 'Подтверждение личности, пароль администратора, 30 минут, однократно', '3 новых Node recovery tests'),
        ('Секреты и тексты чата в журнале', 'Отсутствуют в списке разрешённых полей', 'Node logging / support tests'),
        ('Текст с SQL-командами', 'Сохраняется параметром, не выполняется', 'Реальный SQL support test')
    ]
    security_rows = ''.join('<tr>' + ''.join(f'<td>{esc(c)}</td>' for c in row) + '</tr>' for row in security)
    stamp = datetime.now(ZoneInfo('Asia/Qyzylorda')).strftime('%d.%m.%Y %H:%M UTC+5')
    ci_url = ci.get('url', 'https://github.com/ttulya/relaxcaps-lab8/actions')
    ci_text = esc(ci.get('conclusion') or ci.get('status', 'pending'))
    ci_jobs = ''.join(f"<li>{esc(j.get('name'))}: {esc(j.get('conclusion') or j.get('status'))}</li>" for j in ci.get('jobs', []))
    report = f'''<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RelaxCaps — Лабораторная работа №8</title><style>
body{{font:15px/1.75 'Segoe UI',Arial,sans-serif;color:#233c4e;background:#edf2f4;margin:0}}main{{max-width:1080px;margin:35px auto;padding:45px 55px;background:white}}h1{{font-size:40px;line-height:1.2;font-weight:550;letter-spacing:-1.2px}}h2{{font-size:24px;margin-top:42px;border-top:1px solid #dbe5ea;padding-top:23px;font-weight:550}}h3{{font-size:18px}}.kicker{{color:#7b939f;letter-spacing:2px;font-size:12px}}.metrics{{display:grid;grid-template-columns:repeat(4,1fr);gap:15px;margin:28px 0}}.metrics>div{{background:#eef4e6;padding:20px;font-size:12px}}.metrics b{{display:block;font-size:30px;font-weight:550}}table{{border-collapse:collapse;width:100%;font-size:12px;margin:20px 0}}th,td{{padding:10px 9px;text-align:left;vertical-align:top;border-bottom:1px solid #dce6ec}}th{{background:#ecf2f5;font-weight:600}}pre{{font-size:11px;white-space:pre-wrap;overflow-wrap:anywhere;background:#f3f6f8;padding:12px;max-height:280px;overflow:auto}}a{{color:#326882}}img{{max-width:100%;border:1px solid #dce6ec}}.notice{{padding:18px 20px;background:#f5f1e5;border-left:3px solid #c7b581}}.diagram{{background:#f1f5f6;padding:20px;text-align:center;font-family:monospace}}.toolbar{{text-align:right}}button{{padding:10px 15px;cursor:pointer}}@media print{{body{{background:white}}main{{margin:0;padding:12px;max-width:none}}.toolbar{{display:none}}h2{{break-after:avoid}}tr,img{{break-inside:avoid}}details pre{{display:block;max-height:none}}a{{text-decoration:none;color:inherit}}}}@media(max-width:700px){{main{{margin:0;padding:25px 18px}}h1{{font-size:30px}}.metrics{{grid-template-columns:1fr 1fr}}table{{display:block;overflow:auto}}}}
</style></head><body><main><div class="toolbar"><button onclick="window.print()">Печать / сохранить PDF</button></div><p class="kicker">RELAXCAPS / QUALITY ENGINEERING</p><h1>Лабораторная работа №8.<br>Комплексное тестирование системы</h1><p>Вариант: капсульный отель / система бронирования. Интеграция, нагрузка, безопасность и автоматизация контроля качества.</p><p>Сформировано: {stamp}. Исполнитель / группа: ____________________</p>
<div class="metrics"><div><b>{len(node_cases)}</b>автоматических тестов Node</div><div><b>{len(py_cases)}</b>тестов pytest</div><div><b>{sum(r['requests'] for r in load):,}</b>запросов Locust</div><div><b>{failed}</b>ошибок автоматических тестов</div></div>
<h2>1. Цель и среда</h2><p>Проверить взаимодействие интерфейса, HTTP API, авторизации, бизнес-логики и SQL Server; измерить поведение при нагрузке; подтвердить изоляцию пользователей и работу контроля качества. Использованы Node.js 24, Python 3.14 локально, pytest, requests, Locust, psutil, Bandit, npm audit, SQL Server Express и GitHub Actions.</p><p>Все HTTP-тесты и нагрузка выполнялись на собственных одноразовых серверах в режиме <code>--memory</code>. Реальные SQL-проверки отдельно использовали локальную временную таблицу и собственные тестовые записи с очисткой в finally. Платежи учебные, почта заменена тестовым адаптером.</p>
<h2>2. Архитектура и потенциальные ошибки</h2><div class="diagram">Браузер (HTML / JS / 3D)<br>↓ HTTP JSON + cookie сессии<br>Express API → Авторизация и роли<br>↓<br>Бронирование · Оплата · Поддержка · Восстановление · Документы<br>↓<br>MemoryRepository (тесты) / SQL-адаптер → SQL Server<br>Почтовый адаптер → SMTP (в тестах — подмена)</div><table><thead><tr><th>Компонент</th><th>Обмен данными</th><th>Два возможных сбоя</th><th>Проверки интеграции</th></tr></thead><tbody>{component_rows}</tbody></table>
<h2>3. REST API: фактические HTTP-ответы</h2><p>Проверены GET, POST, PATCH, DELETE, неизвестные ID, пустые тела, некорректный JSON, роли и границы. Изменение существующей брони в контракте проекта выполняется PATCH, поскольку передаются отдельные изменённые поля. Таблица содержит реальные ответы requests; резервные секреты удалены из сохраняемых результатов.</p><table><thead><tr><th>№</th><th>Проверка</th><th>Ожидалось</th><th>Получено</th><th>Содержимое ответа</th></tr></thead><tbody>{api_rows}</tbody></table>
<h2>4. SQL: CRUD, транзакции и сохранение переписки</h2><p>Результат транзакционного теста: <b>{'PASS' if sql['ok'] else 'FAIL'}</b>. После INSERT прочитано created; после UPDATE — updated. Внутри транзакции значение изменено и затем намеренно вставлен NULL в NOT NULL. SQL Server вернул ошибку {sql['errorNumber']}; транзакция откачена: {sql['rolledBack']}. Значение после отката — <b>{esc(sql['afterRollback'])}</b>, строк — {sql['rowsAfterRollback']}; после DELETE осталось {sql['rowsAfterDelete']}.</p><pre>{esc(json.dumps(sql, ensure_ascii=False, indent=2))}</pre><p>Прикладной SQL smoke проверил создание/чтение брони, цену, оплату, повтор платежа, квитанцию, отмену/возврат и HTTP login/session/list/logout. Отдельный тест поддержки: <b>{'PASS' if support_sql['ok'] else 'FAIL'}</b>.</p><ul>{''.join('<li>'+esc(c)+'</li>' for c in support_sql['checks'])}</ul><p>Данные сохраняются при создании нового экземпляра SQL-репозитория; чат использует нормализованные таблицы и внешние ключи. Тексты сообщений передаются параметрами.</p>
<h2>5. Нагрузочное тестирование</h2><p>Locust: сценарии 5 / 60 с, 20 / 120 с, 50 / 180 с, 100 / 180 с, с паузами виртуального пользователя 0,25–0,75 с. Запросы: quote, availability, чтение броней и диалога авторизованным тестовым пользователем, HTML 3D-страницы. CPU и RSS измерял psutil для процесса Node; 100% CPU означает одно логическое ядро, не весь компьютер.</p><table><thead><tr><th>VU</th><th>Сек.</th><th>Запросов</th><th>RPS</th><th>Среднее, мс</th><th>p95</th><th>p99</th><th>Ошибки, %</th><th>CPU сред., %</th><th>RSS пик, МБ</th></tr></thead><tbody>{load_rows}</tbody></table><img src="load-charts.svg" alt="Графики нагрузки, времени ответа, CPU и RAM"><p>При переходе с 50 к 100 пользователям p95 вырос с {load[2]['p95_ms']} до {load[3]['p95_ms']} мс; RPS — с {load[2]['rps']:.1f} до {load[3]['rps']:.1f}. Ошибок во всех четырёх сценариях: {sum(r['failures'] for r in load)}. По измеренному одноядерному CPU и RSS признаков исчерпания ресурсов в этом сценарии нет.</p><p class="notice">Границы результата: это производительность HTTP и бизнес-логики с памятью, а не SQL-сервера или рендеринга 3D. Текущий SQL-адаптер запускает PowerShell для каждого запроса. Для масштабирования следует заменить его на постоянный драйвер с пулом соединений и затем повторить SQL-нагрузку. Результат также не является тестом длительного истощения ресурсов.</p>
<h2>6. Безопасность</h2><table><thead><tr><th>Сценарий</th><th>Результат</th><th>Основание</th></tr></thead><tbody>{security_rows}</tbody></table><p>npm audit для производственных зависимостей: {audit['total']} уязвимостей. Bandit для SMTP-моста, Python-сценария нагрузки и Locust: средних/высоких результатов — {len(bandit['results'])}. Это анализ указанного Python-кода; проверка JavaScript здесь основана на интеграционных сценариях, аудитах зависимостей и просмотре критических мест, а не полном статическом анализе.</p>
<h2>7. Автотесты и GitHub Actions</h2><p>Node: {len(node_cases)} тестов; pytest: {len(py_cases)}; ошибок: {failed}. Исходные JUnit-файлы и JSON/CSV приложены. Репозиторий: <a href="https://github.com/ttulya/relaxcaps-lab8">ttulya/relaxcaps-lab8</a>, закрытый. Workflow проверяет синтаксис, Node, pytest, npm audit, Bandit и короткий нагрузочный smoke, сохраняет артефакты. SQL-проверки требуют локального Windows/SQL Express и выполнялись отдельно.</p><p>Фактический CI: <b>{ci_text}</b> — <a href="{esc(ci_url)}">открыть запуск</a>.</p><ul>{ci_jobs}</ul><p>Секреты SMTP, база пользователей, сессии и локальные журналы в репозиторий не включены. Автоматического развёртывания публичного сервера нет; CI служит контролем качества проекта.</p>
<h2>8. Проверка интерфейса и исправления</h2><p>В браузере проверены гостевое обращение без входа, готовая тема документов, вход администратора, выбор обращения, ответ готовой фразой, появление ответа у гостя после обновления, отдельная форма кода администратора, қазақша, ширина 390 px без горизонтального переполнения. Проверены загрузка PBR-текстур и HDR-света в 3D, переход внутрь; ошибок консоли при финальной проверке 3D нет.</p><p>Устранён случай, когда фоновое обновление чата могло заменить форму нового вопроса старым закрытым диалогом. Выдача кода усилена обязательным подтверждением личности; резервный и временный коды различаются по источнику. Пароль администратора очищается из формы после запроса, сообщения выводятся через textContent.</p><p>Скриншот тестового чата (данные синтетические):</p><img src="support-chat.jpg" alt="Проверенный диалог гостя и администратора">
<h2>9. Вывод и воспроизведение</h2><p>В пределах проверенных сценариев взаимодействие компонентов, контроль ролей, восстановление, чат и транзакции соответствуют ожиданиям. Нагрузочный сценарий до 100 пользователей прошёл без ошибок. Для оценки эксплуатации остаются отдельные длительные тесты и нагрузка с постоянным SQL-драйвером.</p><pre>npm ci\nnpm run check\nnpm test\npython -m pip install -r requirements-lab8.txt\npython -m pytest tests/python -v --junitxml=test-results/pytest.xml\npython scripts/lab8-load.py --output test-results/load\nnpm run test:sql\nnpm run test:sql:lab8\nnpm run test:support:sql</pre><p>Источники методики и материалов: <a href="https://docs.locust.io/en/stable/running-without-web-ui.html">Locust headless</a>, <a href="https://docs.github.com/en/actions/tutorials/build-and-test-code/nodejs">GitHub Actions для Node</a>, <a href="https://polyhaven.com/license">лицензия CC0 текстур Poly Haven</a>. Контрольные суммы PBR-файлов сохранены в проекте.</p></main></body></html>'''
    (folder / 'LAB8_REPORT.html').write_text(report, encoding='utf-8')
    print(json.dumps({'node_tests': len(node_cases), 'pytest_tests': len(py_cases), 'failures': failed, 'requests': sum(r['requests'] for r in load), 'ci': ci_text}, ensure_ascii=False))


if __name__ == '__main__':
    main()
