import importlib.util,os,re,subprocess,sys,time
here=os.path.dirname(os.path.abspath(__file__)); sp=importlib.util.spec_from_file_location("s",here+"/android-smoke.py"); s=importlib.util.module_from_spec(sp); sp.loader.exec_module(s)
apk,pkg,out=sys.argv[1:4]; os.makedirs(out,exist_ok=True); adb=s.adb
adb("install","-r","-g",apk); adb("logcat","-c"); adb("shell","monkey","-p",pkg,"-c","android.intent.category.LAUNCHER","1"); time.sleep(35)
w,h=map(int,re.search(r"(\d+)x(\d+)",adb("shell","wm","size")).groups())
def log(): return [l for l in adb("logcat","-d",check=False).splitlines() if "PERF" in l]
def tap(pat):
    for l,x,y in s.nodes(pkg):
        if re.search(pat,l): print("tap",l,x,y,flush=True); adb("shell","input","tap",str(x),str(y),check=False); return True
    return False
def show(n):
    for l in log(): 
        m=re.search(r"PERF.*",l); print(m[0]) if f"PERF fight {n} " in l else None
for n in (1,2,3):
    for _ in range(12):
        if any(f"PERF fight {n} " in l for l in log()): break
        for p in (r"^PULL!",r"^(NEXT PULL!|AGAIN|REVENGE!)",r"(?i)^(got it|ok|close|continue|later|no thanks|start|let's go)"):
            if tap(p): break
        time.sleep(6)
    time.sleep(12); s.shot(out,f"p{n}",inline=(n<3)); time.sleep(75)
    print(f"== fight {n}"); show(n)
for l in log():
    m=re.search(r"PERF SOUND.*",l); print(m[0]) if m else None
