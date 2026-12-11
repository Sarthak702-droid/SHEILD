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


def test_sync_sequence_blocks_later_commit_until_earlier_transaction_finishes():
    # A raw allocation id can commit out of order. The tenant counter row stays
    # locked to transaction end, so the later sequence cannot escape first.
    with admin() as c:
        before=c.execute('SELECT COALESCE(max(commit_sequence),0) AS n FROM change_log WHERE tenant_id=%s',(TENANT,)).fetchone()['n']
    entered=threading.Event();finished=threading.Event();errors=[]
    def later():
        try:
            with admin() as c:
                entered.set()
                c.execute("INSERT INTO change_log(tenant_id,entity_id,kind) VALUES(%s,%s,'synthetic_commit_order')",(TENANT,uuid.uuid4()))
            finished.set()
        except BaseException as e:errors.append(e)
    with admin() as c:
        first=c.execute("INSERT INTO change_log(tenant_id,entity_id,kind) VALUES(%s,%s,'synthetic_commit_order') RETURNING commit_sequence",(TENANT,uuid.uuid4())).fetchone()['commit_sequence']
        t=threading.Thread(target=later);t.start();assert entered.wait(3)
        assert not finished.wait(.2)
        with admin() as reader:
            assert reader.execute('SELECT COALESCE(max(commit_sequence),0) AS n FROM change_log WHERE tenant_id=%s',(TENANT,)).fetchone()['n']==before
    t.join(5);assert not t.is_alive() and not errors and finished.is_set()
    with admin() as c:
        assert c.execute('SELECT max(commit_sequence) AS n FROM change_log WHERE tenant_id=%s',(TENANT,)).fetchone()['n']==first+1
