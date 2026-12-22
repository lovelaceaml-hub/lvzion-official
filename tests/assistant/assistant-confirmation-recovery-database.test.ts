import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import {test} from 'node:test';

// Disposable protocol fixture. The production proposal table and Contacts RPCs are outside this fixture.
const protocol=`
 create table proposals(id integer primary key, actor integer not null, execution_key text not null,
  protocol text not null, state text not null default 'running');
 create table receipts(proposal_id integer primary key references proposals(id));

 create function execute_proposal(p_id integer,p_actor integer,p_key text) returns text language plpgsql as $$
 declare p proposals;
 begin
  select * into p from proposals where id=p_id and actor=p_actor and execution_key=p_key for update;
  if not found or p.protocol<>'atomic' then return 'unverified'; end if;
  if p.state='accepted' and not exists(select 1 from receipts where proposal_id=p_id) then
   return 'unverified';
  end if;
  if p.state<>'running' then return p.state; end if;
  insert into receipts values(p_id);
  update proposals set state='accepted' where id=p_id;
  return 'accepted';
 end $$;

 create function close_proposal(p_id integer,p_actor integer) returns text language plpgsql as $$
 declare p proposals;
 begin
  select * into p from proposals where id=p_id and actor=p_actor for update;
  if not found or p.protocol<>'atomic' then return 'unverified'; end if;
  if p.state='accepted' and not exists(select 1 from receipts where proposal_id=p_id) then
   return 'unverified';
  end if;
  if p.state<>'running' then return p.state; end if;
  update proposals set state='cancelled' where id=p_id;
  return 'cancelled';
 end $$;
`;

test('an atomic execution and cancellation protocol distinguishes rollback from commit',async t=>{
 const db=new PGlite();
 try{
  await db.exec(protocol);
  const run=async(sql:string,args:number[]|[number,number,string])=>(await db.query<{state:string}>(sql,args)).rows[0].state;
  const execute=(id:number,actor=1,key='fictional-claim')=>run('select execute_proposal($1,$2,$3) state',[id,actor,key]);
  const close=(id:number,actor=1)=>run('select close_proposal($1,$2) state',[id,actor]);
  const count=async(id:number)=>(await db.query<{n:number}>('select count(*)::int n from receipts where proposal_id=$1',[id])).rows[0].n;
  await db.exec(`insert into proposals(id,actor,execution_key,protocol)
   select n,1,'fictional-claim',case when n=4 then 'legacy' else 'atomic' end from generate_series(1,6) n`);
  await t.test('a committed execution is recovered without another write',async()=>{
   assert.equal(await execute(1),'accepted');
   assert.equal(await close(1),'accepted');
   assert.equal(await execute(1),'accepted');
   assert.equal(await count(1),1);
  });
  await t.test('cancellation closes the write path before a delayed dispatch can execute',async()=>{
   assert.equal(await close(2),'cancelled');
   assert.equal(await execute(2),'cancelled');
   assert.equal(await close(2),'cancelled');
   assert.equal(await count(2),0);
  });
  await t.test('a rolled-back execution leaves no receipt and can be closed',async()=>{
   await assert.rejects(db.transaction(async tx=>{
    await tx.query('select execute_proposal($1,$2,$3)',[3,1,'fictional-claim']);
    throw new Error('Fictional transaction interruption');
   }),/Fictional transaction interruption/);
   assert.equal(await close(3),'cancelled');
   assert.equal(await execute(3),'cancelled');
   assert.equal(await count(3),0);
  });
  await t.test('reconciliation cannot close a legacy proposal or act for another member',async()=>{
   assert.equal(await close(4),'unverified');
   assert.equal(await close(5,2),'unverified');
   assert.equal(await execute(5,1,'different-claim'),'unverified');
   assert.equal(await execute(5,2),'unverified');
   assert.equal(await count(5),0);
   assert.equal(await execute(5),'accepted');
  });
  await t.test('an accepted state with no matching receipt cannot claim success',async()=>{
   await db.exec("update proposals set state='accepted' where id=6");
   assert.equal(await close(6),'unverified');
   assert.equal(await execute(6),'unverified');
   assert.equal(await count(6),0);
  });
 }finally{await db.close();}
});
