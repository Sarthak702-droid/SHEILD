import os,re
from contextlib import contextmanager
from pathlib import Path
from psycopg_pool import ConnectionPool
from psycopg.rows import dict_row
from psycopg import sql
ROOT=Path(__file__).resolve().parents[2]
def configured_schema():
    hosted=os.environ.get('AUTH_MODE')=='supabase'
    schema=os.environ.get('SHIELD_DB_SCHEMA','shield' if hosted else 'public')
    if not re.fullmatch(r'[a-z][a-z0-9_]*',schema):raise RuntimeError('Invalid database schema.')
    if hosted and schema!='shield':raise RuntimeError('Supabase mode requires the private shield schema.')
    return schema
SCHEMA=configured_schema()
# Avoid startup options rejected by some poolers. Scope settings inside each transaction.
POOL=ConnectionPool(os.environ['DATABASE_URL'],min_size=1,max_size=6,kwargs={'row_factory':dict_row,'prepare_threshold':None},open=True)
@contextmanager
def transaction(tenant=None):
    with POOL.connection() as conn:
        with conn.transaction():
            conn.execute(sql.SQL('SET LOCAL search_path TO {},extensions,public').format(sql.Identifier(SCHEMA)))
            conn.execute("SELECT set_config('app.tenant_id',%s,true)",(str(tenant) if tenant else '',))
            conn.execute("SET LOCAL statement_timeout='5s'")
            yield conn

def one(c,sql,args=()):
    return c.execute(sql,args).fetchone()

def rows(c,sql,args=()):
    return c.execute(sql,args).fetchall()
