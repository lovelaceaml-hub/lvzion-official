type Answer<T>={data:T|null;error:unknown};
export type MemberCheckClient={
 auth:{getClaims:()=>Promise<Answer<{claims:{sub?:unknown}}>>};
 rpc:(name:'my_membership_id')=>PromiseLike<Answer<unknown>>;
};

/**
 * The sign-in check behind every member page and route.
 * The token's signature and end time are checked here against the project's public signing key, with no call to
 * the Auth server. The database then decides: public.my_membership_id refuses a signed-out, ended, disabled,
 * unconfirmed, inactive or unlinked member on this very request, whatever the token says
 * (tests/platform/access-loss-database.test.ts).
 */
export async function checkMember<C extends MemberCheckClient>(client:C):Promise<C>{
 const {data,error}=await client.auth.getClaims();
 if(error||typeof data?.claims?.sub!=='string'||!data.claims.sub)throw new Error('Sign in required.');
 const member=await client.rpc('my_membership_id');
 if(member.error||!member.data)throw new Error('Membership access unavailable.');
 return client;
}
