"""Verify planning traceability and release integrity, not SHIELD product behavior."""
import json
import re
from pathlib import Path
R=Path(__file__).resolve().parents[1]
p=json.loads((R/'plan.json').read_text())
e={x['id']:x for x in p['epics']}; f={x['id']:x for x in p['features']}; screens={x['id']:x for x in p['screens']}
assert len(e)==17 and len(f)==22 and len(screens)==17
assert sum(len(x['stories']) for x in e.values())==73
assert sum(x['pages'] for x in p['sources'])==137
assert len(p['api_extensions'])==6 and len(p['journeys'])==12
assert sum(x['hours'] or 0 for x in e.values() if x['release']=='M0')==110
assert p['capacity']['demand']-p['capacity']['focused']==p['capacity']['gap']==14
assert e['E07']['release']=='M1' and e['E08']['release']=='P1'
assert len([x for x in screens.values() if x['release']=='M0'])==12
assert len([x for x in f.values() if 'M0' in x['release']])==15
seen=set(); active=set()
def visit(id):
 assert id in e
 assert id not in active, f'dependency cycle at {id}'
 if id in seen:return
 active.add(id)
 for dep in e[id]['dependencies']:visit(dep)
 active.remove(id);seen.add(id)
for id in e:visit(id)
for x in e.values():
 for r in x['sources']:
  doc=p['sources'][r['doc']-1]
  page=(R/'sources'/doc['file'].replace('.pdf','.txt')).read_text().split('\f')[r['page']-1]
  assert re.sub(r'\s+',' ',r['section']) in re.sub(r'\s+',' ',page),(x['id'],r)
for x in f.values():
 assert all(id in e for id in x['epics'])
 assert all(id in screens for id in x['screens'])
 assert all(id in {a['id'] for a in p['problems']} for id in x['problems'])
 assert len(x['contract'])>600
 assert f[x['id']]['id'] in x['contract']
 for id in x['epics']:assert x['id'] in e[id]['features']
for x in p['api_extensions']+p['journeys']:assert all(id in e for id in x['epics'])
assert 'FEAT-19' in e['E02']['features'] and 'FEAT-19' in e['E12']['features']
assert json.loads((R/'data.js').read_text().removeprefix('window.SHIELD_PLAN = ').removesuffix(';\n'))==p
print('PASS: 17 epics/73 stories, 22 features, 17 routes, 6 API contracts, 12 journeys, 137 pages, acyclic dependencies, exact source references, canonical cross-links and 110/96/14-hour arithmetic.')
