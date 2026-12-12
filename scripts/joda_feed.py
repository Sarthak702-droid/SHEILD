"""Run the live virtual-road demo; see docs/JODA_BARBIL_DEMO.md."""
import argparse
import time
from joda_feed_support import Feed
def main():
    parser = argparse.ArgumentParser(description='Live Open-Meteo + four virtual Joda-Barbil roads')
    parser.add_argument('--spike', action='store_true', help='Add 250 to road 1 PM10 for the first cycle only')
    parser.add_argument('--once', action='store_true', help='Post one cycle and exit')
    parser.add_argument('--interval', type=int, default=60, help='Polling seconds (minimum 30)')
    args = parser.parse_args()
    if args.interval < 30: parser.error('--interval must be at least 30')
    feed = Feed()
    while True:
        feed.cycle(spike=args.spike)
        args.spike = False
        if args.once: break
        time.sleep(args.interval)
if __name__ == '__main__':
    try: main()
    except KeyboardInterrupt: pass
