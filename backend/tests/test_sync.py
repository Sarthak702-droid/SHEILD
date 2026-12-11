"""Commit-order and privacy regressions against a disposable real database."""
import threading,uuid
from datetime import datetime,timezone
from backend.app.sync import decode,encode
from test_m0 import login,post,admin,USER,SITE,TENANT

def test_incremental_sync_scopes_cursor_and_includes_changed_receipts():
    reporter=login('reporter');other=login('reporter2');reviewer=login('reviewer')
    first=reporter.get('/api/v1/sync/changes').json()
    while first['has_more']:first=reporter.get('/api/v1/sync/changes',params={'since':first['cursor']}).json()
    receipt=post(reporter,'/reports',{'client_report_id':str(uuid.uuid4()),'site_id':str(SITE),'observed_at':datetime.now(timezone.utc).isoformat(),'landmark_text':'SYNTHETIC incremental sync'},status=201)
    changed=reporter.get('/api/v1/sync/changes',params={'since':first['cursor']})
    assert changed.status_code==200,changed.text
    changed=changed.json();assert receipt['report_id'] in [r['id'] for r in changed['data']]
    assert other.get('/api/v1/sync/changes',params={'since':first['cursor']}).status_code==409
    assert reporter.get('/api/v1/sync/changes',params={'since':first['cursor']+'bad'}).status_code==409
    detail=reviewer.get('/api/v1/cases/'+receipt['case_id']).json()['data']
    post(reviewer,'/cases/'+receipt['case_id']+'/review',{'expected_version':detail['version'],'decision':'accept_for_inspection','visual_relevance':'uncertain','note':'Synthetic changed status'})
    updated=reporter.get('/api/v1/sync/changes',params={'since':changed['cursor']}).json()
    assert next(r for r in updated['data'] if r['id']==receipt['report_id'])['case_status']=='under_review'
    expired=decode(updated['cursor']);expired['expires']=0
    assert reporter.get('/api/v1/sync/changes',params={'since':encode(expired)}).status_code==409


def test_delayed_transaction_is_seen_after_later_allocated_id_commits_first():
    # A allocates the smaller id but stays uncommitted. B commits first and gets
    # the first commit watermark. A must then be visible strictly after it.
    completed=threading.Event();errors=[];later=[]
    def fast_commit():
        try:
            with admin() as c:
                later.append(c.execute("INSERT INTO change_log(tenant_id,entity_id,kind) VALUES(%s,%s,'synthetic_commit_order') RETURNING id",(TENANT,uuid.uuid4())).fetchone()['id'])
            completed.set()
        except BaseException as e:errors.append(e)
    with admin() as slow:
        first=slow.execute("INSERT INTO change_log(tenant_id,entity_id,kind) VALUES(%s,%s,'synthetic_commit_order') RETURNING id",(TENANT,uuid.uuid4())).fetchone()['id']
        t=threading.Thread(target=fast_commit);t.start();t.join(5)
        assert completed.is_set() and not t.is_alive() and not errors
        assert first<later[0]
        with admin() as reader:
            watermark=reader.execute('SELECT sequence FROM sync_heads WHERE tenant_id=%s',(TENANT,)).fetchone()['sequence']
            assert reader.execute('SELECT id FROM change_log WHERE id=%s',(first,)).fetchone() is None
    with admin() as reader:
        changes=reader.execute('SELECT id FROM change_log WHERE tenant_id=%s AND commit_sequence>%s ORDER BY commit_sequence',(TENANT,watermark)).fetchall()
        assert first in [row['id'] for row in changes] and later[0] not in [row['id'] for row in changes]
