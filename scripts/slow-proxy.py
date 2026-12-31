#!/usr/bin/env python3
"""A proxy the test phone goes through. /tmp/line holds "kbit ms": the speed all downloads share, and the wait before each answer."""
import asyncio, re, time
free = 0.0
def line():
    try: k, m = open("/tmp/line").read().split(); return float(k), float(m) / 1000
    except Exception: return 0.0, 0.0
async def down(r, w):
    global free
    try:
        while data := await r.read(4096):
            kbit, delay = line()
            if kbit:
                now = time.time(); free = max(now, free) + len(data) * 8 / (kbit * 1000); await asyncio.sleep(max(0, free - now) + (delay if len(data) < 4096 else 0))
            w.write(data); await w.drain()
    except Exception: pass
    finally: w.close()
async def up(r, w):
    try:
        while data := await r.read(4096): w.write(data); await w.drain()
    except Exception: pass
    finally: w.close()
async def serve(r, w):
    try:
        head = await r.readuntil(b"\r\n\r\n"); m = re.match(rb"CONNECT \[?([^\]\s]+?)\]?:(\d+) ", head)
        if not m: w.write(b"HTTP/1.1 405 No\r\n\r\n"); w.close(); return
        await asyncio.sleep(2 * line()[1]); rr, ww = await asyncio.open_connection(m[1].decode(), int(m[2]))
        w.write(b"HTTP/1.1 200 OK\r\n\r\n"); await w.drain(); await asyncio.gather(down(rr, w), up(r, ww))
    except Exception: w.close()
async def main():
    async with await asyncio.start_server(serve, "127.0.0.1", 3128) as s: await s.serve_forever()
asyncio.run(main())
