import os
from contextlib import contextmanager
from pathlib import Path
from psycopg_pool import ConnectionPool
from psycopg.rows import dict_row
ROOT=Path(__file__).resolve().parents[2]
POOL=ConnectionPool(os.environ['DATABASE_URL'],min_size=1,max_size=6,kwargs={'row_factory':dict_row},open=True)
@contextmanager
def transaction(tenant=None):
    with POOL.connection() as conn:
        with conn.transaction():
            conn.execute("SELECT set_config('app.tenant_id',%s,true)",(str(tenant) if tenant else '',))
            conn.execute("SET LOCAL statement_timeout='5s'")
            yield conn

def one(c,sql,args=()):
    return c.execute(sql,args).fetchone()

def rows(c,sql,args=()):
    return c.execute(sql,args).fetchall()
