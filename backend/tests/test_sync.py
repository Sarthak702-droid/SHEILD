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


def test_commit_sequences_are_unique_per_row_across_a_page_boundary():
    client=login('reporter');page=client.get('/api/v1/sync/changes').json()
    while page['has_more']:page=client.get('/api/v1/sync/changes',params={'since':page['cursor']}).json()
    before=decode(page['cursor'])['sequence'];entities=[uuid.uuid4() for _ in range(101)]
    with admin() as c:
        for entity in entities:c.execute("INSERT INTO change_log(tenant_id,entity_id,kind) VALUES(%s,%s,'synthetic_page_boundary')",(TENANT,entity))
    with admin() as c:
        assert c.execute('SELECT count(DISTINCT commit_sequence) AS n FROM change_log WHERE tenant_id=%s AND entity_id=ANY(%s::uuid[])',(TENANT,entities)).fetchone()['n']==101
    next_page=client.get('/api/v1/sync/changes',params={'since':page['cursor']}).json()
    assert next_page['has_more'] and decode(next_page['cursor'])['sequence']==before+100
    last=client.get('/api/v1/sync/changes',params={'since':next_page['cursor']}).json()
    assert not last['has_more'] and decode(last['cursor'])['sequence']==before+101


def test_sync_definer_uses_real_relations_despite_temporary_masks():
    from backend.app.db import transaction
    with transaction(TENANT) as c:
        before=c.execute('SELECT sequence FROM public.sync_heads WHERE tenant_id=%s',(TENANT,)).fetchone()
        c.execute('CREATE TEMP TABLE sync_heads(tenant_id uuid PRIMARY KEY,sequence bigint) ON COMMIT DROP')
        c.execute('CREATE TEMP TABLE change_log(id bigint,tenant_id uuid,entity_id uuid,kind text,commit_sequence bigint) ON COMMIT DROP')
        c.execute('INSERT INTO pg_temp.sync_heads VALUES(%s,1000000)',(TENANT,))
        row=c.execute("INSERT INTO public.change_log(tenant_id,entity_id,kind) VALUES(%s,%s,'synthetic_temp_mask') RETURNING id",(TENANT,uuid.uuid4())).fetchone()
        c.execute('SET CONSTRAINTS ALL IMMEDIATE')
        actual=c.execute('SELECT commit_sequence FROM public.change_log WHERE id=%s',(row['id'],)).fetchone()['commit_sequence']
        assert actual==(before['sequence'] if before else 0)+1
        assert c.execute('SELECT sequence FROM pg_temp.sync_heads').fetchone()['sequence']==1000000
        assert c.execute('SELECT count(*) AS n FROM pg_temp.change_log').fetchone()['n']==0


from test_m0 import isolated_media_job

def test_media_definer_does_not_insert_into_temporary_change_log(isolated_media_job):
    from backend.app.db import transaction
    tenant,mid,*_=isolated_media_job
    with transaction(tenant) as c:
        c.execute('CREATE TEMP TABLE change_log(tenant_id uuid,entity_id uuid,kind text) ON COMMIT DROP')
        before=c.execute('SELECT count(*) AS n FROM public.change_log WHERE tenant_id=%s',(tenant,)).fetchone()['n']
        c.execute("UPDATE public.media_assets SET state='quarantined' WHERE id=%s",(mid,))
        c.execute('SET CONSTRAINTS ALL IMMEDIATE')
        assert c.execute('SELECT count(*) AS n FROM public.change_log WHERE tenant_id=%s',(tenant,)).fetchone()['n']==before+1
        assert c.execute('SELECT count(*) AS n FROM pg_temp.change_log').fetchone()['n']==0


def test_sync_cursor_is_opaque_and_hides_tenant_sequence():
    import base64
    reporter=login('reporter')
    page=reporter.get('/api/v1/sync/changes').json()
    cursor_body=page['cursor'].split('.')[0]
    raw=base64.urlsafe_b64decode(cursor_body+'='*(-len(cursor_body)%4))
    assert b'sequence' not in raw and b'"scope"' not in raw
    decoded=decode(page['cursor'])
    assert 'sequence' in decoded and 'expires' in decoded
