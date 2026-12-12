"""Resolve the sole private bot chat after /start; keep credentials in a private runtime file."""
import argparse
import json
import os
from pathlib import Path
from urllib.request import urlopen


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chat-id',help='Explicit destination if the bot has several private chats')
    args=parser.parse_args()
    path=Path(__file__).resolve().parents[1]/'.runtime/telegram.env'
    settings=dict(line.split('=',1) for line in path.read_text().splitlines() if '=' in line and not line.startswith('#')) if path.exists() else {}
    token=os.environ.get('SHIELD_TELEGRAM_BOT_TOKEN',settings.get('SHIELD_TELEGRAM_BOT_TOKEN',''))
    if not token:raise SystemExit('Set SHIELD_TELEGRAM_BOT_TOKEN privately first.')
    try:
        with urlopen('https://api.telegram.org/bot'+token+'/getUpdates',timeout=15) as response:updates=json.load(response)
    except Exception as error:raise SystemExit('Telegram lookup failed ('+type(error).__name__+'); token not logged.') from None
    chats={str(item['message']['chat']['id']) for item in updates.get('result',[]) if item.get('message',{}).get('chat',{}).get('type')=='private'}
    chat=args.chat_id or settings.get('SHIELD_TELEGRAM_CHAT_ID') or (next(iter(chats)) if len(chats)==1 else None)
    if not chat:raise SystemExit('Send /start to @Detan_bot, then rerun. Multiple chats require --chat-id explicitly.')
    path.parent.mkdir(exist_ok=True)
    path.write_text('SHIELD_TELEGRAM_BOT_TOKEN='+token+'\nSHIELD_TELEGRAM_CHAT_ID='+chat+'\n');path.chmod(0o600)
    print('Private Telegram destination configured. Next run:')
    print('bash scripts/run-worker.sh --restart')

if __name__=='__main__':main()
