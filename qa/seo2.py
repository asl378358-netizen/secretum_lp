"""Offline checks. Run python -B qa/seo2.py from this release."""
import json,re
from pathlib import Path
from urllib import robotparser
from xml.etree import ElementTree
d=Path(__file__).resolve().parent.parent/'public'
read=lambda k:(d/k).read_text('utf8')
s=read('index.html')
data=json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>',s,re.S)[1])
brand,seller,site,page=data['@graph']
url=page['url']
assert site['url']==url and page['isPartOf']['@id']==site['@id']==url+'#website'
assert seller['@id']==site['publisher']['@id']=='https://secretum.top/#organization'
assert seller['name'] in read('legal/seller.html') and seller['telephone'] in s
assert brand['name']=='Secretum' and page['name']==re.search('<title>(.*?)</title>',s)[1]
assert page['@id']==url+'#webpage' and 'Самохина, д. 9, стр. 3' in s
assert [a.text for a in ElementTree.fromstring(read('sitemap.xml')).iterfind('.//{*}loc')]==[url]
robots=robotparser.RobotFileParser()
robots.parse(read('robots.txt').splitlines())
for bot in ['YandexBot','Googlebot','Bingbot','PerplexityBot','OAI-SearchBot']:
 assert robots.can_fetch(bot,url) and not robots.can_fetch(bot,url+'api/')
assert 'data-initial="moscow-installation"' in s and (d/'favicon.ico').is_file()
assert 'SecretumEntry?.allowed()' in read('metrics/secretum-webvisor.js')
assert 'result.accepted!==true' in read('lead-forms.js')
if 'build.' in url:
 assert set(x.stem for x in (d/'docs').glob('*.pdf'))=={'Secretum_'+k+'_v4' for k in ['Swing','Sliding','Extensions']}
 fields=re.search("s1:\\[(.*?)\\]",read('main.js'))[1].split(',')
 assert fields[2:7]==['1','2000','1','103','60'] and '803 × 2060 мм' in s
 assert 'Secretum_Swing_v4.pdf#page=1' in s and 'Визуализация отделки той же квартиры' in s
elif 'pro.' in url:
 assert 'H1181 ST37' in s and 'H1181' in read('studio/wood/catalog.json')
 assert '<iframe' not in s.split('id="inside-view"')[1].split('</section>')[0]
 assert 'data-initial="p23"' in s and 'data-image="p23"' in s
else:
 assert s.count('<details>')>=4 and s.count('<th scope="row">')==4
 assert 'data-first="01"' in s and 'width="1086" height="1448"' in s
print('PASS',url)
