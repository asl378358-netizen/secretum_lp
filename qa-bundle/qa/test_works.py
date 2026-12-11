"""Приёмка интеграции на лендинге Secretum. Все отправки форм перехватываются."""
import argparse
import json
import re
import sys
import unittest
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

BUNDLE = Path(__file__).resolve().parents[1]
DATA = json.loads((BUNDLE / "manifest.json").read_text(encoding="utf-8"))
WORKS = DATA["works"]
SINGLE, PANELS, FILMS = "Двери отдельно", "Двери и панели", "Видео с объектов"
ARGS = None


def media_path(url):
    path = urlsplit(url).path
    return path if path.startswith(DATA["publicPath"]) and path.endswith(".mp4") else None


def mode(page, name):
    return page.locator("#galleryModes").get_by_text(name, exact=True)


def card(page, work):
    return page.locator("#galleryBody figure").filter(has=page.locator("figcaption", has_text=work["title"]))


def cover(page, work):
    return card(page, work).get_by_role("button", name=f'Смотреть видео «{work["title"]}»', exact=True)


def playing(page, work):
    player = card(page, work).locator("video")
    expect(player).to_have_count(1)
    player.evaluate("""v => new Promise((ok, fail) => {
        if (v.error) { fail(new Error('Ошибка декодирования')); return; }
        if (!v.paused && v.currentTime > 0) { ok(); return; }
        const timer = setTimeout(() => fail(new Error('Видео не начало играть за 8 с')), 8000);
        v.addEventListener('timeupdate', () => {clearTimeout(timer); ok()}, {once:true});
    })""")
    return player.evaluate("""v => ({src:new URL(v.currentSrc).pathname, origin:new URL(v.currentSrc).origin,
       muted:v.muted, volume:v.volume,
       paused:v.paused, controls:v.controls, inline:v.playsInline, time:v.currentTime,
       width:v.videoWidth, height:v.videoHeight, duration:v.duration})""")


class WorksQA(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.addClassCleanup(cls.pw.stop)
        kwargs = {"headless": True}
        if ARGS.executable:
            kwargs["executable_path"] = ARGS.executable
        cls.browser = getattr(cls.pw, ARGS.browser).launch(**kwargs)
        cls.addClassCleanup(cls.browser.close)

    @contextmanager
    def session(self, width=390, height=844, reduced=False):
        mobile = width <= 430
        ctx = self.browser.new_context(viewport={"width":width, "height":height},
                has_touch=mobile, is_mobile=mobile and ARGS.browser!="firefox",
                device_scale_factor=2 if mobile else 1, reduced_motion="reduce" if reduced else "no-preference",
                service_workers="block")
        # Никогда не передавать тестовую заявку в действующий приёмник.
        ctx.route("**/*", lambda route: route.continue_() if route.request.method in
                  {"GET", "HEAD", "OPTIONS"} else route.abort())
        page = ctx.new_page()
        page.set_default_timeout(7000)
        page_errors = []
        page.on("pageerror", lambda error: page_errors.append(str(error)))
        try:
            yield page
            self.assertEqual(page_errors, [], "Необработанные ошибки JavaScript")
        finally:
            ctx.close()

    def open(self, page, tail="/"):
        page.goto(ARGS.url.rstrip("/") + tail, wait_until="load")
        expect(page.locator("#galleryModes button").first).to_be_visible()

    def capture(self, locator, name):
        if ARGS.screenshots:
            ARGS.screenshots.mkdir(parents=True, exist_ok=True)
            locator.screenshot(path=str(ARGS.screenshots / (ARGS.browser + "-" + name + ".png")), scale="css")

    def test_navigation_and_layout(self):
        for w,h in [(320,740),(360,800),(390,844),(430,932),(768,1024),(1024,768),(1440,900)]:
            with self.subTest(width=w), self.session(w,h,reduced=True) as page:
                self.open(page)
                menu = page.locator("#menu-button")
                if menu.is_visible():
                    menu.click()
                nav = page.locator('#navigation a[href="#interiors"]')
                expect(nav).to_have_text("Наши работы")
                nav.click()
                expect(page).to_have_url(re.compile(r"#interiors$"))
                expect(page.locator('#interiors h2')).to_have_text("Наши работы")
                expect(page.locator('footer a[href="#interiors"]')).to_have_text("Наши работы")
                expect(page.locator('#home a[href="#interiors"]')).to_have_count(0)
                for name in (SINGLE, PANELS, FILMS):
                    expect(mode(page,name)).to_be_visible()
                mode(page,FILMS).click()
                expect(page.locator("#galleryBody figure")).to_have_count(6)
                shown = page.locator("#galleryBody figcaption").all_inner_texts()
                self.assertEqual([x["title"] for x in WORKS],
                    [next((x["title"] for x in WORKS if x["title"] in caption), "") for caption in shown])
                geometry = page.locator("#galleryBody figure").evaluate_all("""cards => ({
                  viewport:document.documentElement.clientWidth, full:document.documentElement.scrollWidth,
                  columns:new Set(cards.map(el=>Math.round(el.getBoundingClientRect().left))).size,
                  inside:cards.every(el=>{const c=el.querySelector('figcaption');
                    return c.getBoundingClientRect().right<=document.documentElement.clientWidth+1 &&
                           c.scrollWidth<=c.clientWidth+1;})})""")
                self.assertLessEqual(geometry["full"],geometry["viewport"]+1)
                self.assertTrue(geometry["inside"])
                if w<=430: self.assertEqual(geometry["columns"],1)
                if w==1440: self.assertEqual(geometry["columns"],3)
                for work in WORKS:
                    c=cover(page,work)
                    expect(c).to_be_visible()
                    bounds=c.bounding_box()
                    self.assertGreaterEqual(min(bounds['width'],bounds['height']),44)
                if w in (390,1440):
                    for img in page.locator("#galleryBody figure img").all():
                        img.scroll_into_view_if_needed()
                        img.evaluate("el => el.decode()")
                    self.capture(page.locator("#interiors"),f"gallery-{w}")

    def test_lazy_audio_and_only_one_player(self):
        for w,h in [(390,844),(1440,900)]:
            with self.subTest(width=w), self.session(w,h) as page:
                seen=[]
                page.on("request", lambda r: seen.append(media_path(r.url)) if media_path(r.url) else None)
                self.open(page)
                page.locator("#interiors").scroll_into_view_if_needed()
                mode(page,PANELS).click()
                mode(page,FILMS).click()
                for work in WORKS:
                    c=cover(page,work)
                    c.scroll_into_view_if_needed()
                    if w==1440: c.hover()
                cover(page,WORKS[0]).focus()
                page.wait_for_load_state("networkidle")
                self.assertEqual(seen,[], "До Play пришёл запрос на MP4")
                expect(page.locator('#galleryBody video[src],#galleryBody source[src]')).to_have_count(0)
                expected=set()
                for work in WORKS:
                    c=cover(page,work)
                    c.scroll_into_view_if_needed()
                    before=card(page,work).bounding_box()
                    c.click()
                    state=playing(page,work)
                    path=DATA["publicPath"]+work["video"]["file"]
                    self.assertEqual(state["src"],path)
                    self.assertEqual(state["origin"],page.evaluate("location.origin"))
                    self.assertTrue(state["controls"] and state["inline"] and state["time"]>0)
                    self.assertFalse(state["muted"] or state["paused"])
                    self.assertAlmostEqual(state["volume"],1.0,places=2)
                    self.assertAlmostEqual(state["duration"],work["durationSeconds"],delta=.05)
                    self.assertEqual((state["width"],state["height"]),(work["width"],work["height"]))
                    self.assertAlmostEqual(card(page,work).bounding_box()["height"],before["height"],delta=2,msg=work["title"])
                    expected.add(path)
                    self.assertEqual(set(seen),expected)
                    self.assertEqual(page.locator("video").evaluate_all("vs=>vs.filter(v=>!v.paused&&!v.ended).length"),1)
                    if work is WORKS[0]:
                        resumed=card(page,work).locator('video').evaluate("""async v => {
                          v.pause();
                          const target=v.duration * .55;
                          await new Promise((ok,fail)=>{
                            const timer=setTimeout(()=>fail(new Error('Перемотка заняла более 8 с')),8000);
                            v.addEventListener('seeked',()=>{clearTimeout(timer);ok()},{once:true});
                            v.currentTime=target;
                          });
                          const atTarget=v.paused && Math.abs(v.currentTime-target)<.35;
                          await v.play();
                          return atTarget && (!v.paused || (v.ended && v.currentTime>target));
                        }""")
                        self.assertTrue(resumed, "Пауза, перемотка и продолжение просмотра")
                    if w==390 and work is WORKS[1]:
                        self.capture(card(page,work),"player-390")
                last=card(page,WORKS[-1]).locator("video").element_handle()
                mode(page,SINGLE).click()
                page.wait_for_function("v=>v.paused||v.ended", arg=last)
                mode(page,FILMS).click()
                expect(cover(page,WORKS[-1])).to_be_visible()

    def test_error_retry_and_fast_switch(self):
        with self.session() as page:
            first,second=WORKS[:2]
            target=DATA["publicPath"]+first["video"]["file"]
            broken=True
            def problem(route):
                if broken: route.fulfill(status=503,content_type="text/plain",body="QA")
                else: route.continue_()
            page.route("**"+target,problem)
            self.open(page)
            mode(page,FILMS).click()
            cover(page,first).click()
            retry=card(page,first).get_by_role("button",name=re.compile("Повтор",re.I))
            expect(retry).to_be_visible()
            broken=False
            retry.click()
            self.assertGreater(playing(page,first)["time"],0)
            cover(page,second).click()
            mode(page,PANELS).click()
            mode(page,FILMS).click()
            expect(cover(page,second)).to_be_visible()
            self.assertEqual(page.locator("video").evaluate_all("vs=>vs.filter(v=>!v.paused&&!v.ended).length"),0)

    def test_keyboard_and_details(self):
        with self.session(1440,900,reduced=True) as page:
            self.open(page)
            tab=mode(page,FILMS)
            tab.focus()
            page.keyboard.press("Enter")
            expect(page.locator("#galleryBody figure")).to_have_count(6)
            active=page.locator('#galleryModes [aria-pressed="true"],#galleryModes [aria-selected="true"]')
            expect(active).to_have_count(1)
            expect(active).to_have_text(FILMS)
            expect(active).to_be_focused()
            cover(page,WORKS[0]).focus()
            page.keyboard.press("Space")
            self.assertGreater(playing(page,WORKS[0])["time"],0)
            mode(page,SINGLE).click()
            for group,refs in [(SINGLE,['02','11','12','13','14','09','15','07','08','16']),
                               (PANELS,['01','06','04','05','17','18','19','20','21','22'])]:
                mode(page,group).click()
                body=page.locator("#galleryBody")
                for code in refs:
                    expect(body.locator('.ref')).to_have_text('Фото '+code)
                    detail=body.get_by_role('button',name=re.compile('^Увеличить'))
                    detail.click()
                    expect(page.locator('#lightbox')).to_be_visible()
                    expect(page.locator('#modalTitle')).to_contain_text('Фото '+code)
                    page.keyboard.press('Escape')
                    expect(page.locator('#lightbox')).not_to_be_visible()
                    expect(detail).to_be_focused()
                    body.get_by_role('button',name='Следующее фото').click()
                expect(body.locator('.ref')).to_have_text('Фото '+refs[0])

    def test_photo10_and_other_sections(self):
        with self.session(1440,900,reduced=True) as page:
            self.open(page)
            for ident in ('home','interiors','opening','whole-wall','finishes','sizes','construction','team','questions','request','contacts'):
                expect(page.locator('#'+ident)).to_have_count(1)
            expect(page.locator('#openModes button')).to_have_count(4)
            expect(page.locator('#finishModes button')).to_have_count(7)
            expect(page.locator('#faq details')).to_have_count(6)
            hero=page.locator('#heroGallery')
            hero.get_by_role('button',name='Предыдущее фото').click()
            expect(hero.locator('.ref')).to_have_text('Фото 10')
            im=hero.locator('.heroFrame img')
            im.evaluate("n=>n.decode()")
            original=im.evaluate('n=>n.currentSrc')
            page.locator('#openModes').get_by_text('Правая на себя · прямое',exact=True).click()
            opened=page.locator('#openBody img')
            opened.evaluate('n=>n.decode()')
            self.assertEqual(opened.evaluate('n=>n.currentSrc'),original)

    def test_photo12_contacts_and_mock_delivery(self):
        with self.session() as page:
            # Перехват конфигурации и транспорта только внутри этого тестового браузера.
            path='/__qa_secretum_receipt'
            config=dict(endpoint=path,documents=dict(privacy='/__qa_privacy',consent='/__qa_consent'),consentRevision='qa')
            page.route("**/assets/secretum-v10/integration.js*", lambda r:r.fulfill(
                content_type='application/javascript',body='window.SECRETUM_INTEGRATION='+json.dumps(config)+';'))
            posts=[]
            def receiver(r):
                posts.append(r.request.post_data_buffer or b'')
                receipts=[(503,{"accepted":False}),(200,{"accepted":False}),(200,{"accepted":True})]
                status,payload=receipts[min(len(posts)-1,2)]
                r.fulfill(status=status,content_type='application/json',body=json.dumps(payload))
            page.route("**"+path,receiver)
            self.open(page,'/?photo=12&utm_source=qa_works&utm_campaign=portfolio#interiors')
            expect(page.locator('#modalTitle')).to_have_text('Фото 12')
            page.locator('#lightbox').get_by_role('button',name='Хочу так же').click()
            expect(page.locator('#chosen')).to_contain_text('Фото 12')
            self.assertIn('photo=12',page.url)
            self.assertTrue(page.url.endswith('#request'))
            page.reload()
            expect(page.locator('#chosen')).to_contain_text('Фото 12')
            page.evaluate("location.hash='interiors'")
            expect(page.locator('#lightbox')).to_be_visible()
            expect(page.locator('#modalTitle')).to_have_text('Фото 12')
            page.locator('#lightbox').get_by_role('button',name='Хочу так же').click()
            for channel in ('phone','max','telegram'):
                page.locator('#channel').select_option(channel)
                expect(page.locator('#comment')).to_be_visible()
                expect(page.locator('#files')).to_be_attached()
            page.locator('#contactName').fill('@qa_secretum')
            page.locator('#comment').fill('qa-work-12')
            files=[dict(name=n,mimeType='application/pdf',buffer=b'%PDF-1.4\nQA') for n in ('plan.pdf','detail.pdf')]
            page.locator('#files').set_input_files(files)
            send=page.locator('#lead button[type=submit]')
            send.click()
            self.assertEqual(posts,[], 'Отправлено без согласия')
            page.locator('#consent').check()
            send.click()
            expect(page.locator('#formStatus')).to_contain_text('не получилось')
            expect(page.locator('#contactName')).to_have_value('@qa_secretum')
            expect(page.locator('#comment')).to_have_value('qa-work-12')
            expect(page.locator('#chosen')).to_contain_text('Фото 12')
            for f in files: expect(page.locator('#fileList')).to_contain_text(f['name'])
            send.click()
            page.wait_for_function("document.getElementById('formStatus').textContent.includes('не получилось') && !document.querySelector('#lead button[type=submit]').disabled")
            expect(page.locator('#chosen')).to_contain_text('Фото 12')
            self.assertEqual(len(posts),2)
            send.click()
            expect(page.locator('#formStatus')).to_contain_text('Заявка отправлена')
            self.assertEqual(len(posts),3)
            for payload in posts:
                for value in (b'plan.pdf',b'detail.pdf',b'qa-work-12',b'@qa_secretum',b'telegram',
                              b'name="photoId"',b'\r\n12\r\n','Фото 12'.encode(),b'qa_works',b'portfolio'):
                    self.assertIn(value,payload)
            expect(page.locator('#chosen')).to_be_hidden()

    def test_empty_config_has_no_success(self):
        with self.session(reduced=True) as page:
            sent=[]
            page.on("request",lambda r:sent.append(r.url) if r.method=='POST' else None)
            page.route("**/assets/secretum-v10/integration.js*",lambda r:r.fulfill(
                content_type="application/javascript",body="window.SECRETUM_INTEGRATION={};"))
            self.open(page,'/#request')
            phone=page.locator('#phone')
            phone.fill('+7 000 000-00-00')
            expect(phone).to_have_value('+7 000 000-00-00')
            page.locator('#consent').check()
            expect(page.locator('#consent')).to_be_checked()
            page.locator('#lead button[type=submit]').click()
            expect(page.locator('#formStatus')).to_contain_text('отключена')
            self.assertEqual(sent,[])


if __name__=="__main__":
    args=argparse.ArgumentParser(description=__doc__)
    args.add_argument('--url',default='http://127.0.0.1:8080')
    args.add_argument('--browser',choices=['chromium','webkit','firefox'],default='chromium')
    args.add_argument('--executable',help='Путь к установленному браузеру выбранного семейства при необходимости')
    args.add_argument('--screenshots',type=Path)
    ARGS,remaining=args.parse_known_args()
    unittest.main(argv=[sys.argv[0],*remaining])
