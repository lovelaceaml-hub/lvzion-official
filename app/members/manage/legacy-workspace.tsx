'use client';
import UnassignedMember from '../../../components/unassigned-member';
import MemberWorkspace from '../../../components/member-workspace';
import {signInTo} from '../../../lib/sign-in-return';
import {postJson} from '../../../lib/post-json';
import {useMemberWorkspace} from '../../../lib/use-member-workspace';

export default function Members({workMissionTeams}:{workMissionTeams?:boolean}) {
  const {data, error, refresh} = useMemberWorkspace();

  async function submit(path: string, input: unknown, fallback: string) {
    const response = await postJson(path, input);
    const result = await response.json();
    if (!response.ok) throw new Error(result?.error ?? fallback);
    await refresh();
  }

  if (!data) return <main className="auth-box">
    <h1>Manage</h1>
    <p role="status">{error || 'Loading…'}</p>
    {error && <p><a href={signInTo('members-manage')}>Sign in</a></p>}
  </main>;
  if (data.self.status === 'intake' && !data.permissions.organization) return <UnassignedMember data={data}/>;
  return <MemberWorkspace workMissionTeams={workMissionTeams} key={data.self.id} data={data}
    merge={command => submit('/api/members/duplicates', command, 'The match could not be saved.')}
    invite={input => submit('/api/members/invitations', input, 'Invitation rejected.')}
    execute={command => submit('/api/members/command', command, 'Change rejected.')}/>;
}
