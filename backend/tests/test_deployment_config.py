import json
from pathlib import Path
import shutil
import pytest
from scripts.check_deployment import ROOT, check, project_origin


@pytest.mark.parametrize('origin',['https://example.com; img-src *','https://user:pass@example.com','http://example.com','https://example.com/path','https://example.com?query=1'])
def test_deployment_rejects_unsafe_origins(origin):
    with pytest.raises(ValueError):project_origin(origin)


def test_deployment_origin_generation_and_dependency_drift(tmp_path):
    (tmp_path/'backend').mkdir()
    for name in ['vercel.json','requirements.txt','backend/requirements.lock']:
        shutil.copyfile(ROOT/name,tmp_path/name)
    origin='https://different-project.supabase.co'
    with pytest.raises(ValueError,match='Static CSP differs'):check(tmp_path,origin)
    check(tmp_path,origin,write=True)
    check(tmp_path,origin)
    with (tmp_path/'requirements.txt').open('a') as out:out.write('\nextra-package==1.0\n')
    with pytest.raises(ValueError,match='lock pins'):check(tmp_path,origin)


def test_spa_root_and_dependency_checks_pass_for_current_project():
    check(ROOT,'https://kvfqyzvwvunmtptvsatb.supabase.co')
