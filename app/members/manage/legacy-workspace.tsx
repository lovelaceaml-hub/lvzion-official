'use client';
import UnassignedMember from '../../../components/unassigned-member';
import MemberWorkspace from '../../../components/member-workspace';
import {postJson} from '../../../lib/post-json';
import {useMemberWorkspace} from '../../../lib/use-member-workspace';

export default function Members() {
  const {data, error, refresh} = useMemberWorkspace();

  async function submit(path: string, input: unknown, fallback: string) {
    const response = await postJson(path, input);
    const result = await response.json();
    if (!response.ok) throw new Error(result?.error ?? fallback);
    await refresh();
  }

  if (!data) return <main className="auth-box">
    <h1>Member workspace</h1>
    <p role="status">{error || 'Loading your authorized workspace…'}</p>
    {error && <p><a href="/sign-in">Sign in</a></p>}
  </main>;
  if (data.self.status === 'intake' && !data.permissions.organization) return <UnassignedMember data={data}/>;
  return <MemberWorkspace key={data.self.id} data={data}
    invite={input => submit('/api/members/invitations', input, 'Invitation rejected.')}
    execute={command => submit('/api/members/command', command, 'Change rejected.')}/>;
}
