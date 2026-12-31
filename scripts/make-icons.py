# scripts/icon.svg에서 public의 아이콘 PNG를 만듭니다. Windows의 Edge를 화면 없이 씁니다.
# 실행: python scripts/make-icons.py
import pathlib, subprocess, tempfile, time

root = pathlib.Path(__file__).resolve().parent.parent
edge = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
svg = (root / "scripts" / "icon.svg").read_text(encoding="utf-8")
rounded = svg.replace('id="ground"', 'id="ground" rx="112"')

# (파일 이름, 크기, 모서리를 둥글릴지). 휴대폰이 스스로 자르는 아이콘은 네모로 채웁니다.
targets = [
    ("icon-192.png", 192, True),
    ("icon-512.png", 512, True),
    ("icon-maskable-512.png", 512, False),
    ("apple-touch-icon.png", 180, False),
]

with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
    for name, size, round_ in targets:
        page = pathlib.Path(tmp) / "icon.html"
        body = rounded if round_ else svg
        page.write_text(
            "<!doctype html><meta charset=utf-8><style>html,body{margin:0;overflow:hidden}"
            "svg{display:block;width:512px;height:512px}</style>" + body,
            encoding="utf-8",
        )
        out = root / "public" / name
        out.unlink(missing_ok=True)
        # Edge는 그림을 저장한 뒤에도 안 꺼질 때가 있어, 저장이 끝나면 여기에서 띄운 것만 닫습니다.
        proc = subprocess.Popen(
            [edge, "--headless", "--disable-gpu", "--hide-scrollbars", "--default-background-color=00000000",
             f"--user-data-dir={tmp}/profile-{size}-{name}", "--window-size=512,512",
             f"--force-device-scale-factor={size / 512}", f"--screenshot={out}", page.as_uri()],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        deadline = time.time() + 30
        while time.time() < deadline and not (out.exists() and out.read_bytes()[-8:-4] == b"IEND"):
            time.sleep(0.5)
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(proc.pid)], capture_output=True)
        proc.wait()
        print(name, int.from_bytes(out.read_bytes()[16:20], "big"), int.from_bytes(out.read_bytes()[20:24], "big"))
