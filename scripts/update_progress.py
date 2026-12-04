"""Repository-backed implementation updates, separate from browser self-reported planning checks."""
import argparse,json
from datetime import datetime,timezone
from pathlib import Path
R=Path(__file__).resolve().parents[1];target=R/'planning/implementation-progress.json'
p=argparse.ArgumentParser();p.add_argument('epic');p.add_argument('state',choices=['planned','in_progress','implemented','awaiting_manual']);p.add_argument('note');a=p.parse_args()
plan=json.loads((R/'planning/plan.json').read_text())
data=json.loads(target.read_text()) if target.exists() else {'schema':1,'application_url':'http://127.0.0.1:4180','epics':{e['id']:{'state':'planned','checks':{},'note':'Not started.'} for e in plan['epics'] if e['release']=='M0'},'journeys':{},'gates':{},'log':[]}
now=datetime.now(timezone.utc).isoformat();data['updated_at']=now;data['epics'][a.epic].update(state=a.state,note=a.note);data['log'].append({'at':now,'epic':a.epic,'state':a.state,'note':a.note});target.write_text(json.dumps(data,indent=2)+'\n');(R/'planning/implementation-progress.js').write_text('window.SHIELD_IMPLEMENTATION = '+json.dumps(data)+';\n')
