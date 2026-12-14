"""Verify matching finish through the actual EGGER controls, saved project and preview."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os
URL = os.getenv('PRO_URL','http://127.0.0.1:8080').rstrip('/')+'/'
OUT = Path(os.getenv('QA_OUT','qa-output')) / 'sets'
OUT.mkdir(exist_ok=True,parents=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM') or None, args=['--enable-unsafe-swiftshader'])
    for w,h in [(320,568),(360,800),(390,844),(430,932),(768,1024),(1440,900)]:
        p=browser.new_page(viewport={'width':w,'height':h},locale='ru-RU', reduced_motion='reduce')
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(URL+'#finishes',wait_until='domcontentloaded')
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        if w != 1440 and w != 390:
            p.close()
            continue
        p.locator('#try-egger').click()
        p.wait_for_selector('#studio[data-ready=true]')
        p.locator('[data-tab=wood]').click()
        p.fill('#ssearch','H1181')
        p.locator('[data-code="H1181"]').click()
        p.wait_for_function('studio.shown==="H1181"')
        p.locator('[data-tab=door]').click()
        p.locator('[data-camera=edge]').click()
        p.wait_for_function('studio.metrics.close===1 && !document.getElementById("sadd").disabled')
        for d,direction in [(-1,'away'),(1,'toward')]:
            p.locator(f'[data-dir="{d}"]').click()
            for e,(code,title) in enumerate([('aluminium','Алюминий'),('black','Чёрный'),('champagne','Шампань')]):
                p.locator(f'[data-edge="{e}"]').click()
                p.wait_for_function('([e,d])=>studio.state.edge===e && studio.metrics.angle===d*1.12 && studio.state.code==="H1181"',arg=[e,d])
                p.wait_for_timeout(260)  # let the highlight finish transitioning
                assert p.locator('[data-edge][aria-pressed=true]').get_attribute('data-edge')==str(e)
                p.screenshot(path=str(OUT/f'{w}-{code}-{direction}.jpg'),quality=92)
                p.locator('#sadd').click()
                state=p.evaluate("JSON.parse(sessionStorage.getItem('secretum-pro-selection'))")
                assert state['egger']['finish']==code and state['egger']['opening']==direction
                assert 'H1181 ST37' in state['finish'] and 'Кромка и фурнитура — '+title in state['finish']
                p.locator('#try-egger').click()
                p.wait_for_selector('#studio[data-ready=true]')
        p.locator('#sclose').click()
        p.locator('[data-group=finish][data-value=primer]').click()
        p.locator('#add-finish').click()
        assert p.evaluate("JSON.parse(sessionStorage.getItem('secretum-pro-selection')).egger===null")
        if w==1440:
            p.locator('.phone-preview').first.click()
            device=p.frame_locator('#device-frame iframe')
            device.locator('#try-egger').click()
            device.locator('#studio[data-ready=true]').wait_for()
            device.locator('#sadd').click()
            assert 'H1181 ST37' in device.locator('#selected-refs').inner_text()
        assert not errors,errors
        print(w, 'OK')
        p.close()
    browser.close()
