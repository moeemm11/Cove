# Optional developer test. Requires Playwright and Chromium. Start run.py first.
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
 b=p.chromium.launch()
 t=b.new_page()
 t.set_default_timeout(2500)
 t.on('pageerror',lambda e:print('ERROR',e))
 t.goto("http://127.0.0.1:8765")
 def click(q):t.locator('[data-action="'+q+'"]').first.click()
 def fill(q,v):t.locator('[name="'+q+'"]').fill(v)
 def submit():t.locator('dialog .primary').click()
 for j in range(7):click('page'+str(j))
 click('page0');click('switch');click('account');fill('name','Test');fill('opening','1000');submit()
 click('page3');click('plan');fill('category','Everyday');fill('amount','-300');submit()
 click('page5');click('check');fill('amount','900');submit()
 assert t.evaluate('balance(s,s.accounts[0])')==900
 click('page2')
 for i in range(2):
  click('import')
  t.locator('[type=file]').set_input_files({'name':'example.csv','mimeType':'text/csv','buffer':('date,description,amount,category\n'+t.evaluate('today')+',"Lunch, two",-100,Everyday').encode()})
  submit()
  t.wait_for_selector('input[type=checkbox]')
  assert t.locator('[type=checkbox]').is_checked()==(i==0)
  submit()
 t.reload()
 assert t.evaluate('s.tx.length===1 && balance(s,s.accounts[0])===900 && report(s).months[0].close===700 && checkBackup(s)')
 click('page6')
 with t.expect_download() as d:click('export')
 click('restore')
 t.locator('[type=file]').set_input_files(d.value.path())
 t.once('dialog',lambda x:x.accept())
 submit()
 t.wait_for_selector('dialog',state='hidden')
 click('page0');click('switch')
 for width in [390,1350]:
  t.set_viewport_size({'width':width,'height':900})
  assert t.evaluate('document.documentElement.scrollWidth<=innerWidth')
 print('Smoke tests passed')
