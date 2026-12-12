import {expect,type Page} from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

export type DemoAccount={identifier:string;role:string|null;site:string;id:string};
export type DemoAccounts={password:string;accounts:DemoAccount[]};

export const root=path.resolve(import.meta.dirname,'../..');
const accountsPath=path.join(root,'.runtime/demo-accounts.json');
const testPhotoPath=path.join(root,'.runtime/test-photo.png');
const testPhotoBase64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

let cachedAccounts:DemoAccounts|null=null;

export function getDemoAccounts():DemoAccounts{
 if(cachedAccounts)return cachedAccounts;
 if(!fs.existsSync(accountsPath)){
  throw new Error(
   `Missing demo account fixtures at ${accountsPath}. Run "python3 scripts/setup.py" (with .runtime/env loaded) or "python3 scripts/check_access.py --suite browser" before running authenticated Playwright specs.`,
  );
 }
 cachedAccounts=JSON.parse(fs.readFileSync(accountsPath,'utf8')) as DemoAccounts;
 return cachedAccounts;
}

export function getAccount(name:string):DemoAccount{
 const identifier=`${name}@shield.demo`;
 const match=getDemoAccounts().accounts.find((account)=>account.identifier===identifier);
 if(!match){
  throw new Error(`Missing demo account "${identifier}" in ${accountsPath}.`);
 }
 return match;
}

export function getTestPhotoPath():string{
 if(!fs.existsSync(testPhotoPath)){
  fs.mkdirSync(path.dirname(testPhotoPath),{recursive:true});
  fs.writeFileSync(testPhotoPath,Buffer.from(testPhotoBase64,'base64'));
 }
 return testPhotoPath;
}

export function getTestPhotoBytes():Buffer{
 return fs.readFileSync(getTestPhotoPath());
}

export async function loginDemoUser(page:Page,name='reporter'){
 const creds=getDemoAccounts();
 await page.goto('/login');
 await page.getByLabel('Identifier',{exact:true}).fill(name+'@shield.demo');
 await page.getByLabel('Password',{exact:true}).fill(creds.password);
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await expect(page).toHaveURL('/dashboard');
 await expect(page.getByRole('heading',{name:'Your dashboard',exact:true})).toBeVisible();
 const workspace=page.getByRole('link',{name:'Open my workspace',exact:true});
 if(name!=='unconfigured'){await expect(workspace).toBeVisible();await workspace.click();await expect(page).not.toHaveURL('/dashboard')}
}

export function resolvePython():string{
 if(process.env.SHIELD_PYTHON)return process.env.SHIELD_PYTHON;
 const candidates=process.platform==='win32'
  ?[path.join(root,'.venv/Scripts/python.exe'),path.join(root,'.venv/bin/python')]
  :[path.join(root,'.venv/bin/python'),path.join(root,'.venv/Scripts/python.exe')];
 for(const candidate of candidates){
  if(fs.existsSync(candidate))return candidate;
 }
 return process.platform==='win32'?'python':'python3';
}

export function assertDisposableLocalAdminDb():string{
 const dsn=process.env.ADMIN_DATABASE_URL;
 if(!dsn){
  throw new Error(
   'ADMIN_DATABASE_URL is required to seed site_config_owners. Run "python3 scripts/check_access.py --suite browser" or set ADMIN_DATABASE_URL to a disposable loopback PostgreSQL database.',
  );
 }
 let parsed:URL;
 try{
  parsed=new URL(dsn);
 }catch{
  throw new Error('ADMIN_DATABASE_URL must be a valid PostgreSQL connection URL.');
 }
 const refuse=()=>new Error('Refusing to seed site_config_owners on a non-loopback database. Use a local disposable database.');
 const loopback=['127.0.0.1','localhost','::1'];
 const host=parsed.hostname.replace(/^\[|\]$/g,'');
 if(!['postgres:','postgresql:'].includes(parsed.protocol)||!loopback.includes(host))throw refuse();
 // libpq lets query parameters (and PG* defaults for absent ones) override the URL host or name,
 // e.g. ?hostaddr=203.0.113.5 connects elsewhere while the URL still says 127.0.0.1.
 const params=parsed.searchParams;
 for(const key of ['service','servicefile'])if(params.has(key))throw refuse();
 if(process.env.PGSERVICE||process.env.PGSERVICEFILE)throw refuse();
 const hostaddrs=params.getAll('hostaddr');
 if(!hostaddrs.length&&process.env.PGHOSTADDR)hostaddrs.push(process.env.PGHOSTADDR);
 const routed=[...params.getAll('host'),...hostaddrs].flatMap(v=>v.split(',')).map(v=>v.trim().replace(/^\[|\]$/g,''));
 // Absolute paths are local Unix-domain socket directories.
 if(routed.some(v=>v!==''&&!loopback.includes(v)&&!v.startsWith('/')))throw refuse();
 let dbPath:string;
 try{
  const override=params.getAll('dbname');
  if(override.length>1)throw new Error('ambiguous');
  dbPath=override.length?'/'+override[0]:decodeURIComponent(parsed.pathname);
 }catch{
  throw new Error('ADMIN_DATABASE_URL has an invalid database name.');
 }
 if(!dbPath||dbPath==='/'){
  throw new Error('ADMIN_DATABASE_URL must include a database name.');
 }
 // Return the decoded effective name so callers can recognise the shared database (e.g. /%73hield).
 return dbPath;
}

export type SeededOwner=[tenantId:string,siteId:string,userId:string];

// Returns only the ownership rows this call inserted so cleanup never removes pre-existing owners.
export function seedConfigOwner():SeededOwner[]{
 assertDisposableLocalAdminDb();
 getDemoAccounts();
 const script=[
  'import os, json, psycopg',
  'from pathlib import Path',
  "d = json.loads(Path('.runtime/demo-accounts.json').read_text())",
  "u = next(x['id'] for x in d['accounts'] if x['identifier'] == 'admin@shield.demo')",
  "c = psycopg.connect(os.environ['ADMIN_DATABASE_URL'])",
  "cur = c.execute('INSERT INTO site_config_owners(tenant_id,site_id,user_id) SELECT tenant_id,site_id,user_id FROM memberships WHERE user_id=%s AND role=%s ON CONFLICT DO NOTHING RETURNING tenant_id,site_id,user_id', (u, 'tenant_admin'))",
  'rows = [[str(v) for v in r] for r in cur.fetchall()]',
  "v = next(x['id'] for x in d['accounts'] if x['identifier'] == 'reviewer2@shield.demo')",
  "# Configuration governance needs a second, independent owner to approve publication.",
  "cur = c.execute('INSERT INTO site_config_owners(tenant_id,site_id,user_id) SELECT tenant_id,site_id,user_id FROM memberships WHERE user_id=%s AND role=%s ON CONFLICT DO NOTHING RETURNING tenant_id,site_id,user_id', (v, 'reviewer'))",
  'rows += [[str(v) for v in r] for r in cur.fetchall()]',
  'c.commit()',
  'c.close()',
  'print(json.dumps(rows))',
 ].join('\n');
 const out=execFileSync(resolvePython(),['-c',script],{cwd:root,stdio:['ignore','pipe','pipe'],encoding:'utf8'});
 return JSON.parse(out.trim()) as SeededOwner[];
}

export function unseedConfigOwner(rows:SeededOwner[]){
 if(!rows.length)return;
 assertDisposableLocalAdminDb();
 const script=[
  'import os, sys, json, psycopg',
  'rows = json.loads(sys.argv[1])',
  "c = psycopg.connect(os.environ['ADMIN_DATABASE_URL'])",
  "for t, s, u in rows: c.execute('DELETE FROM site_config_owners WHERE tenant_id=%s AND site_id=%s AND user_id=%s', (t, s, u))",
  'c.commit()',
  'c.close()',
 ].join('\n');
 execFileSync(resolvePython(),['-c',script,JSON.stringify(rows)],{cwd:root,stdio:['ignore','pipe','pipe']});
}
