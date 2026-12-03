"""TLS mail bridge. Settings and message arrive on stdin, never in arguments/logs."""
import json
import smtplib
import ssl
import sys
from email.message import EmailMessage
from email.utils import formataddr

try:
    sys.stdin.reconfigure(encoding='utf-8')
    payload = json.load(sys.stdin)
    config, data = payload['config'], payload['message']
    message = EmailMessage()
    message['From'] = formataddr((data['from']['name'], data['from']['address']))
    message['To'] = data['to']
    message['Subject'] = data['subject']
    message.set_content(data['text'])
    message.add_alternative(data['html'], subtype='html')
    context = ssl.create_default_context()
    port = config['port']
    client = (smtplib.SMTP_SSL(config['host'], port, timeout=12, context=context)
              if port == 465 else smtplib.SMTP(config['host'], port, timeout=12))
    with client:
        if port != 465:
            client.starttls(context=context)
        client.login(config['user'], config['password'])
        if client.send_message(message):
            raise RuntimeError('recipient rejected')
except Exception:
    sys.exit(1)
