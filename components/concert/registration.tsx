'use client';

import {useCallback, useEffect, useEffectEvent, useLayoutEffect, useId, useRef, useState, type ReactNode} from 'react';
import {ArrowLeft, ChevronRight, UserRound, UsersRound} from '../home-icons';
import {RegistrationForm, ResultPages} from './form-layout';
import {ChoiceArt, type ChoiceArtKind} from './choice-art';
import TicketWallet from './ticket-wallet';
import {MAX_PARTY, type PublicEvent} from '../../lib/concert/domain';
import {type InviteDraft, type InviteSummary, type NamedTicket} from '../../lib/concert/registration';
import ConcertDialog from './concert-dialog';
import {festivalSweeps} from './festival-paths';
import {answerPulse, playFestivalTransition} from './answer-motion';
import {isPeaceConcert} from '../../lib/concert/branding';
import {forgetProfile, loadProfile, saveProfile} from '../../lib/concert/saved-profile';
import './festival-layout.css';

type Step = 'start' | 'member' | 'identity' | 'assisted' | 'guest' | 'sender' | 'quantity' | 'invite'
  | 'verifySender' | 'manage' | 'recover' | 'verifyRecovery' | 'tickets';
type PersonalInvite = {token: string; email: string; name: string};
type ApiResult = {batchProof?: string; tickets?: NamedTicket[]; invitations?: InviteSummary[]; existing?: boolean; emailed?: boolean; proof?: string; challenge?: string};
type RecipientDraft = Omit<InviteDraft, 'vip'> & {includeVip: boolean; vip: NonNullable<InviteDraft['vip']>};
const emptyInvite: RecipientDraft = {
  name:'', relationship:'', email:'', firstVisit:false, includeVip:false, vip:{title:'',organization:'',category:''},
};
const emptyMember = {fullName:'', leader:''};

async function api(data: Record<string, unknown>): Promise<ApiResult> {
  const response = await fetch('/api/concert/registration', {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'Please try again.');
  return result;
}

function Field({label, children}: {label: string; children: ReactNode}) {
  return <label className="ui-field"><span>{label}</span>{children}</label>;
}

function Quantity({label, item, value, change}: {label: string; item: 'attendee' | 'invitation'; value: number; change: (value: number) => void}) {
  const id = useId();
  return <div className="ui-field cc-party-field">
    <label htmlFor={id}>{label}</label>
    <div className="cc-party-size">
      <button type="button" aria-label={'Remove one ' + item} disabled={value <= 1} onClick={() => change(value - 1)}>−</button>
      <select id={id} className="ui-input" value={value} onChange={e => change(Number(e.target.value))}>
        {Array.from({length: MAX_PARTY}, (_, i) => <option key={i} value={i+1}>{i+1}</option>)}
      </select>
      <button type="button" aria-label={'Add one ' + item} disabled={value >= MAX_PARTY} onClick={() => change(value + 1)}>+</button>
    </div>
  </div>;
}

function FieldProgress() {
  const meter = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState({complete:0, total:0});
  // React commits any additional attendee and VIP fields before the count is read.
  useEffect(() => {
    const fields = meter.current?.closest('form')?.querySelectorAll<HTMLInputElement>('input[required]');
    if (!fields) return;
    const complete = Array.from(fields).filter(field => field.value.trim() && field.validity.valid).length;
    if (complete !== progress.complete || fields.length !== progress.total) setProgress({complete, total:fields.length});
  });
  return <div className="cc-field-progress" ref={meter} hidden={progress.total < 2}>
    <span>{progress.complete} of {progress.total} required fields complete</span>
    <progress value={progress.complete} max={progress.total || 1} aria-label="Required fields complete"/>
  </div>;
}

function Gesture({kind}: {kind: 'greeting' | 'consideration' | 'gratitude'}) {
  return <span className="cc-festival-expression" data-gesture={kind} aria-hidden="true">
    <img src={'/concert/festival-' + kind + '.webp'} alt="" width="26" height="26"/>
  </span>;
}

function Choice({children, icon, festival, selected, onClick}: {
  children: ReactNode; icon: ChoiceArtKind; festival: boolean; selected: boolean;
  onClick: (button: HTMLButtonElement) => void;
}) {
  const art = icon === 'member' ? <UsersRound size={23}/> : icon === 'guest' ? <UserRound size={23}/> : <ChoiceArt kind={icon}/>;
  return <button type="button" data-choice={icon} className={festival ? 'cc-festival-choice' : 'cc-choice'}
    data-selected={selected || undefined} aria-description={selected ? 'Previously selected' : undefined}
    onClick={e => onClick(e.currentTarget)}>
    <span className={festival ? 'cc-festival-gesture' : 'cc-choice-icon'}>{art}</span>
    <span>{children}</span>
    <ChevronRight className="cc-choice-arrow" size={18}/>
  </button>;
}

function focusRegistrationStep(heading: HTMLHeadingElement | null) {
  const dialog = heading?.closest('dialog');
  if (dialog && !dialog.open) return;
  if (dialog) dialog.scrollTop = 0;
  const body = heading?.closest('.cc-dialog-inner');
  if (body) body.scrollTop = 0;
  heading?.focus({preventScroll: true});
}

export default function Registration({eventId, event, hostToken, personal, invitedBy, recoveryOnly = false, mode, showPoster}: {
  eventId: string; event?: PublicEvent; hostToken?: string;
  personal?: PersonalInvite;
  invitedBy?: string;
  recoveryOnly?: boolean;
  mode?: 'invite' | 'manage';
  showPoster?: boolean;
}) {
  const festival = Boolean(showPoster && event && isPeaceConcert(event));
  const [open, setOpen] = useState(false);
  const [showHelp, setShowHelp] = useState(recoveryOnly);

  const [registrationId, setRegistrationId] = useState(0);
  const [lookupId, setLookupId] = useState(0);
  function startLookup() {
    setLookupId(id => id + 1);
    setShowHelp(true);
  }

  const [footerSlot, setFooterSlot] = useState<HTMLDivElement | null>(null);
  if (mode === 'manage') return <RegistrationFlow festival={false} eventId={eventId}
    footerSlot={null} managingInvitations active onFindTickets={startLookup} onReset={startLookup}/>;
  return <ConcertDialog
    label={recoveryOnly ? 'Tickets & help' : mode === 'invite' ? 'Create named invitations' : 'Tap here to register'}
    title={recoveryOnly ? 'Registration help' : festival ? 'The Words of Mother’s Love' : 'Event Invitation and Registration'}
    primary={!recoveryOnly}
    presentation="registration"
    showPoster={showPoster} invitedBy={invitedBy}
    help={{active:showHelp, toggle:() => setShowHelp(value => !value), recoveryOnly}}
    onOpen={fromHelp => {setShowHelp(fromHelp || recoveryOnly); setOpen(true);}}
    onClose={() => setOpen(false)}
    footer={<><div className="cc-submit-slot" ref={setFooterSlot}/>{!showPoster && !recoveryOnly && <button
      type="button"
      className="ui-button ui-button-secondary cc-dialog-help"
      aria-label={showHelp ? 'Back to registration' : 'Tickets & help'} title={showHelp ? 'Back to registration' : 'Tickets & help'}
      onClick={() => setShowHelp(value => !value)}
    >
      <span aria-hidden="true">{showHelp ? '↶' : '?'}</span>
    </button>}</>}
  >
    {!recoveryOnly ? <div hidden={showHelp}>
      <RegistrationFlow festival={festival} key={registrationId} onReset={() => setRegistrationId(id => id+1)} event={event} hostToken={hostToken} footerSlot={footerSlot} eventId={eventId} personal={personal} invitedBy={invitedBy} onFindTickets={startLookup} sendingInvitation={mode === 'invite'} active={open && !showHelp}/>
    </div> : null}
    <div hidden={!showHelp}>
      <RegistrationFlow festival={festival} key={lookupId} onReset={() => setLookupId(id => id+1)} event={event} footerSlot={footerSlot} eventId={eventId} onFindTickets={startLookup} tools active={open && showHelp}/>
    </div>
  </ConcertDialog>;
}

function RegistrationFlow({festival, eventId, event, hostToken, footerSlot, personal, invitedBy, tools = false, sendingInvitation = false, managingInvitations = false, onFindTickets, onReset, active}: {
  festival: boolean; eventId: string; event?: PublicEvent; hostToken?: string; footerSlot: HTMLDivElement | null;
  personal?: PersonalInvite;
  invitedBy?: string;
  tools?: boolean;
  sendingInvitation?: boolean;
  managingInvitations?: boolean;
  onFindTickets: () => void;
  onReset: () => void;
  active: boolean;
}) {
  const formId = useId();
  const initial = tools ? 'recover' : sendingInvitation || managingInvitations ? 'sender' : personal || hostToken ? 'guest' : 'start';
  const [steps, setSteps] = useState<Step[]>([initial]);
  const step = steps[steps.length-1];
  const [chosen, setChosen] = useState<Partial<Record<'start' | 'member', ChoiceArtKind>>>({});
  const [email, setEmail] = useState('');
  const [guestEmail, setGuestEmail] = useState(personal?.email ?? '');
  const [inviterName, setInviterName] = useState(invitedBy ?? '');
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [member, setMember] = useState(emptyMember);
  const [assistedMember, setAssistedMember] = useState(emptyMember);
  const [assistedRegistration, setAssistedRegistration] = useState(false);
  const [memberRegistration, setMemberRegistration] = useState(false);
  const [remembered, setRemembered] = useState(false);
  const ownGuestForm = !personal && !hostToken;
  // Fill in this device's saved details once; anything already typed wins.
  useEffect(() => {
    const saved = loadProfile();
    if (!saved) return;
    setMember(current => ({fullName: current.fullName || saved.fullName, leader: current.leader || saved.leader}));
    setEmail(current => current || saved.email);
    if (ownGuestForm) {
      setNames(current => current[0] ? current : [saved.fullName, ...current.slice(1)]);
      setGuestEmail(current => current || saved.email);
    }
    setRemembered(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function forgetMe() {
    forgetProfile();
    setRemembered(false);
    setMember(emptyMember);
    setEmail('');
    if (ownGuestForm) { setNames(current => ['', ...current.slice(1)]); setGuestEmail(''); }
  }
  const [names, setNames] = useState([personal?.name ?? '']);
  const [recipients, setRecipients] = useState([emptyInvite]);
  const [inviteIndex, setInviteIndex] = useState(0);
  const [proof, setProof] = useState('');
  const [challenge, setChallenge] = useState('');
  const [code, setCode] = useState('');
  const [tickets, setTickets] = useState<NamedTicket[]>([]);
  const [invitations, setInvitations] = useState<InviteSummary[]>([]);
  const [emailed, setEmailed] = useState(false);
  const [existing, setExisting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [manageOnly, setManageOnly] = useState(managingInvitations);
  const pending = useRef(false);
  const saveId = useRef('');
  const assistedId = useRef('');
  const batchId = useRef('');
  const cue = useRef<Animation | null>(null);
  const direction = useRef<'forward' | 'back'>('forward');
  const formHeading = useRef<HTMLHeadingElement>(null);

  const closedDuringWork = useRef(false);
  const discardCompleted = useEffectEvent(() => {
    closedDuringWork.current = pending.current;
    if (step === 'tickets' || step === 'manage') {
      onReset();
      return;
    }

  });
  useEffect(() => {
    const sheet = formHeading.current?.closest('dialog');
    if (!sheet) return;
    const onClose = () => discardCompleted();
    sheet.addEventListener('close', onClose);
    return () => sheet.removeEventListener('close', onClose);
  }, []);

  const success = (step === 'tickets' && !tools && !existing && tickets.length > 0) ||
    (step === 'manage' && !manageOnly && invitations.length > 0);
  const transition = festival && success ? 'success' : direction.current;
  const route = steps.join('/') + (step === 'invite' ? '/' + inviteIndex : '');
  const visited = useRef<{route: string; page: number}[]>([]);
  const playStep = useCallback((target: HTMLElement | null, direction: 'forward' | 'back' | 'success', page?: number) => {
    const path = visited.current;
    const last = path.at(-1);
    const currentPage = page ?? (last?.route === route ? last.page : 0);
    // Back reuses the destination's sweep, including after a paged form or a branch.
    const previous = path.findIndex(point => point.route === route && point.page === currentPage);
    if (previous < 0) path.push({route, page:currentPage});
    else path.length = previous + 1;
    const sweep = step === 'guest' && currentPage === 0
      ? 'diagonal' : festivalSweeps[(path.length - 1) % festivalSweeps.length];
    return playFestivalTransition(target, direction, sweep);
  }, [route, step]);
  useLayoutEffect(() => {
    if (festival && active) return playStep(formHeading.current, transition);
  }, [festival, active, playStep, transition]);

  const previousHeight = useRef(0);
  function rememberHeight() {
    if (festival) return;
    const sheet = formHeading.current?.closest<HTMLDialogElement>('.cc-concert-stage[open]');
    previousHeight.current = sheet?.getBoundingClientRect().height ?? 0;
  }
  useLayoutEffect(() => {
    const from = previousHeight.current;
    previousHeight.current = 0;
    const sheet = formHeading.current?.closest<HTMLDialogElement>('.cc-concert-stage[open]');
    if (!active || !from || !sheet || sheet.hasAttribute('data-keyboard') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = sheet.getBoundingClientRect().height;
    if (Math.abs(from-to) < 2) return;
    const resize = sheet.animate([{height:from+'px'},{height:to+'px'}],
      {id:'concert-window-resize',duration:390,easing:'cubic-bezier(.22,.74,.22,1)'});
    return () => resize.cancel();
  }, [active,step,inviteIndex]);

  useEffect(() => {
    if (active) focusRegistrationStep(formHeading.current);
  }, [active, step, inviteIndex]);

  useEffect(() => () => { cue.current?.cancel(); }, [active]);

  function answer(control: HTMLElement | null, action: () => void | Promise<void>) {
    void run(async () => {
      const pulse = answerPulse(control);
      if (pulse) {
        cue.current = pulse;
        control?.setAttribute('data-answering', '');
        try { await pulse.finished; }
        catch { return; } // Closing the sheet or opening Help cancels the pending choice.
        finally {
          control?.removeAttribute('data-answering');
          cue.current = null;
        }
      }
      const heading = formHeading.current;
      if (!heading || heading.closest('[hidden]') || (!managingInvitations && !heading.closest('dialog[open]'))) return;
      direction.current = 'forward';
      await action();
    });
  }

  const next = (s: Step) => { rememberHeight(); direction.current = 'forward'; setError(''); setNotice(''); setSteps(history => [...history, s]); };
  function back() {
    rememberHeight();
    direction.current = 'back';
    setError('');
    setNotice('');
    if (step === 'invite' && inviteIndex > 0) { setInviteIndex(i => i-1); return; }
    setSteps(history => history.length > 1 ? history.slice(0,-1) : history);
  }

  function requestId(ref: React.RefObject<string>) {
    if (!ref.current) ref.current = crypto.randomUUID();
    return ref.current;
  }

  async function run(work: () => Promise<void> | void) {
    if (pending.current) return;
    closedDuringWork.current = false;
    pending.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try { await work(); }
    catch (error) { setError(error instanceof Error ? error.message : 'Please try again.'); }
    finally { pending.current = false; setBusy(false); }
  }

  function finish(result: 'tickets' | 'manage') {
    if (!formHeading.current) return;
    if (closedDuringWork.current) onReset();
    else next(result);
  }

  async function register(fields: Record<string, unknown>) {
    const assisted = Boolean(fields.assistedMember);
    const result = await api({op:'register', eventId, requestId:requestId(assisted ? assistedId : saveId), ...fields,
      ...(fields.names ? hostToken ? {hostToken} : {inviterName} : {})});
    if (fields.member) saveProfile({fullName:member.fullName, email, leader:member.leader});
    else if (fields.names && ownGuestForm) saveProfile({fullName:names[0], email:guestEmail});
    setTickets(result.tickets ?? []);
    setMemberRegistration(Boolean(fields.member));
    setAssistedRegistration(assisted);
    setEmailed(result.emailed === true);
    setExisting(result.existing === true);
    finish('tickets');
  }

  function registerAnotherMember() {
    rememberHeight();
    direction.current = 'back';
    assistedId.current = '';
    setAssistedMember(emptyMember);
    setSteps(history => history.slice(0, -1));
  }

  async function requestCode(purpose: 'sender' | 'recovery') {
    const result = await api({op:'requestCode', purpose, eventId,
      email:purpose === 'recovery' ? recoveryEmail : email});
    setCode('');
    if (purpose!=='recovery') setProof('');
    setChallenge(result.challenge ?? '');
    if (purpose === 'sender') { if (step !== 'verifySender') next('verifySender'); }
    else if (purpose === 'recovery') { if (step !== 'verifyRecovery') next('verifyRecovery'); }
    setNotice('Check your email for the eight-digit code.');
  }

  async function confirmCode(purpose: 'sender' | 'recovery') {
    const result = await api({op:'verifyCode', purpose, challenge, code,
      email:purpose === 'sender' ? email : purpose === 'recovery' ? recoveryEmail : undefined});
    if (purpose === 'recovery') {
      setTickets(result.tickets ?? []);
      setExisting(false);
      setEmailed(false);
      finish('tickets');
    } else {
      setProof(result.proof ?? '');
      await listInvitations(result.proof ?? '');
    }
  }

  async function listInvitations(verified: string) {
    const data = await api({op:'list', eventId, proof:verified});
    setInvitations(data.invitations ?? []);
    finish('manage');
  }

  async function createInvitations() {
    const data = await api({op:'create', eventId, email, requestId:requestId(batchId),
      senderName:member.fullName, groupLeader:member.leader,
      recipients:recipients.map(({includeVip, vip, ...recipient}) => ({...recipient, vip:includeVip ? vip : null}))});
    saveProfile({fullName:member.fullName, email, leader:member.leader});
    setProof(data.batchProof ?? '');
    setInvitations(data.invitations ?? []);
    finish('manage');
  }

  async function updateInvitations(op: 'resend' | 'withdraw', id: string) {
    const result = await api({op, id, eventId, proof, ...(manageOnly ? {} : {batch:batchId.current})});
    setInvitations(result.invitations ?? []);
    setNotice(op === 'withdraw' ? 'Invitation withdrawn.' : 'Delivery status updated.');
  }

  async function copyInvitation(url: string, name: string) {
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Invitation link copied for '+name+'.');
    } catch {
      setNotice('Use the visible invitation link to copy it from your browser.');
    }
  }

  async function shareInvitation(url: string, name: string) {
    setNotice('');
    if (navigator.share) {
      try { await navigator.share({title:name+'’s concert invitation', url}); return; }
      catch (error) { if (error instanceof DOMException && error.name === 'AbortError') return; }
    }
    await copyInvitation(url, name);
  }

  const invite = recipients[inviteIndex];
  const editInvite = (update: Partial<RecipientDraft>) => setRecipients(list =>
    list.map((item, i) => i === inviteIndex ? {...item,...update} : item));
  const editName = (index: number, value: string) => setNames(list => list.map((item,i) => i === index ? value : item));
  async function nextRecipient() {
    if (inviteIndex+1===recipients.length) { await createInvitations(); return; }
    rememberHeight();
    setInviteIndex(index => index+1);

  }

  const title = ({
    start:'Are you a member of the Church of God?',
    member:'How would you like to register?',
    identity:'Reserve your seat', assisted:'Register another member', guest:personal || hostToken ? 'Confirm your party' : 'Your registration',
    sender:manageOnly?'Find your invitations':'Who is sending the invitations?',
    quantity:'How many invitations are you sending?', invite:`Invitation ${inviteIndex+1} of ${recipients.length}`,

    verifySender:'Verify your email', manage:'Your invitations', recover:'Find your tickets',
    verifyRecovery:'Verify your email', tickets:tickets.length?'Your tickets':existing?'Check your registration':'No tickets found',
  })[step];

  const confirmingParty = step === 'guest' && Boolean(personal || hostToken);
  const form = (children: ReactNode, label: string, action: () => Promise<void> | void) => {
    return <RegistrationForm key={step} id={formId} active={active} busy={busy}
      multipleGuests={step === 'guest' && names.length > 1} festival={festival} confirmAttendance={confirmingParty}
      footer={footerSlot} onPageTurn={playStep} progress={<FieldProgress/>} label={label} onFinish={source => answer(source, action)}>
      {children}
    </RegistrationForm>;
  };

  const memberEmail = <Field key="email" label="Email">
    <input className="ui-input" type="email" required maxLength={254} autoComplete="email" value={email} onChange={e => setEmail(e.target.value)}/>
  </Field>;
  const memberFields = [
    <Field key="name" label="Full Name">
      <input className="ui-input" required minLength={2} maxLength={120} autoComplete="name" value={member.fullName} onChange={e => setMember({...member,fullName:e.target.value})}/>
    </Field>,
    memberEmail,
    <Field key="leader" label="Group Leader">
      <input className="ui-input" required pattern=".*\S.*" maxLength={120} value={member.leader} onChange={e => setMember({...member,leader:e.target.value})}/>
    </Field>,
    ...(remembered ? [savedNote('saved')] : []),
  ];

  function savedNote(key: string) {
    return <p key={key} className="cc-hint cc-saved-note">
      Filled in from this device. Change anything if you’re doing this for someone else.{' '}
      <button type="button" className="cc-saved-forget" onClick={forgetMe}>Clear my details</button>
    </p>;
  }

  const linkedInviter = Boolean((personal || hostToken) && invitedBy?.trim());
  const inviterField = <Field label="Who invited you?">
    <input className="ui-input" name="inviterName" required={!linkedInviter} readOnly={linkedInviter}
      pattern=".*\S.*" maxLength={120} value={inviterName} onChange={e => setInviterName(e.target.value)}/>
  </Field>;

  function choice(page: 'start' | 'member', icon: ChoiceArtKind, label: string, advance: () => void) {
    return <Choice icon={icon} festival={festival} selected={chosen[page] === icon}
      onClick={button => answer(button, () => {
        if (festival) setChosen(previous => ({...previous, [page]:icon}));
        advance();
      })}>{label}</Choice>;
  }

  function content() {
    switch (step) {
      case 'start': return <div className="cc-choices">
        {choice('start', 'member', 'I am a member.', () => next('member'))}
        {choice('start', 'guest', 'I am a guest.', () => next('guest'))}
      </div>;
      case 'member': return <div className="cc-choices">
        {choice('member', 'ticket', 'I’m registering myself.', () => next('identity'))}
        {choice('member', 'both', 'I am registering another member', () => next('assisted'))}
        {choice('member', 'envelope', 'I’m inviting someone.', () => {setManageOnly(false); next('sender');})}
      </div>;
      case 'identity': return form(memberFields, 'Register me', () => register({email, member}));
      case 'assisted': return form(<>
        <Field label="Member’s full name">
          <input className="ui-input" name="memberName" autoComplete="off" required minLength={2} maxLength={120}
            value={assistedMember.fullName} onChange={e => setAssistedMember({...assistedMember, fullName:e.target.value})}/>
        </Field>
        <Field label="Member’s group leader">
          <input className="ui-input" name="memberGroupLeader" autoComplete="off" required pattern=".*\S.*" maxLength={120}
            value={assistedMember.leader} onChange={e => setAssistedMember({...assistedMember, leader:e.target.value})}/>
        </Field>
      </>, 'Register member', () => register({assistedMember}));
      case 'guest': return form(<>
        <Field label="Full Name"><input className="ui-input" required minLength={2} maxLength={120} autoComplete="name" value={names[0]} onChange={e => editName(0,e.target.value)}/></Field>
        <Field label="Email"><input className="ui-input" type="email" required maxLength={254} autoComplete="email" value={guestEmail} onChange={e => setGuestEmail(e.target.value)}/></Field>
        {ownGuestForm && remembered && savedNote('saved')}
        {inviterField}
        <Quantity item="attendee" label="Party size (including you)" value={names.length} change={count => setNames(list => Array.from({length:count},(_,i) => list[i] ?? ''))}/>
        {names.length > 1 && <div key="guests" className="cc-additional-guests" role="region" aria-label="Additional attendees" tabIndex={0}>
          {names.slice(1).map((name, index) => <Field key={index} label={`Attendee ${index+2} full name`}>
            <input className="ui-input" required minLength={2} maxLength={120} value={name} onChange={e => editName(index+1,e.target.value)}/>
          </Field>)}
        </div>}
        {(personal || hostToken) && <p className="cc-hint">{invitedBy || 'Your host'} will receive your party details and a copy of your QR ticket.</p>}
      </>, personal || hostToken ? 'Confirm your attendance' : names.length>1?'Get tickets':'Get my ticket',
        () => register({email:guestEmail,names, ...(personal ? {invitation:personal.token} : {})}));
      case 'sender': return manageOnly
        ? form(memberEmail, 'Send verification code', () => requestCode('sender'))
        : form(memberFields, 'Continue', () => next('quantity'));
      case 'quantity': return form(
        <Quantity item="invitation" label="Number of invitations" value={recipients.length} change={count => setRecipients(list => Array.from({length:count},(_,i) => list[i] ?? emptyInvite))}/>,
        'Add recipients', () => {setInviteIndex(0);next('invite');});
      case 'invite': return form(<>
        <Field label="Guest’s full name"><input className="ui-input" required minLength={2} maxLength={120} value={invite.name} onChange={e => editInvite({name:e.target.value})}/></Field>
        <label className="cc-vip-toggle"><input type="checkbox" checked={invite.includeVip}
          onChange={e => editInvite({includeVip:e.target.checked})}/> VIP</label>
        {invite.includeVip && <Field label="VIP title"><input className="ui-input" required maxLength={120} value={invite.vip.title} onChange={e => editInvite({vip:{...invite.vip,title:e.target.value}})}/></Field>}
        {invite.includeVip && <Field label="Organization"><input className="ui-input" required maxLength={120} value={invite.vip.organization} onChange={e => editInvite({vip:{...invite.vip,organization:e.target.value}})}/></Field>}
        {invite.includeVip && <Field label="Category"><input className="ui-input" required maxLength={120} value={invite.vip.category} onChange={e => editInvite({vip:{...invite.vip,category:e.target.value}})}/></Field>}
        <Field label="Relationship"><input className="ui-input" required maxLength={120} value={invite.relationship} onChange={e => editInvite({relationship:e.target.value})}/></Field>
        <Field label="Guest’s email (optional)"><input className="ui-input" type="email" maxLength={254} value={invite.email} onChange={e => editInvite({email:e.target.value})}/></Field>
        <label className="cc-vip-toggle"><input type="checkbox" checked={invite.firstVisit} onChange={e => editInvite({firstVisit:e.target.checked})}/> First time visiting</label>
      </>, inviteIndex+1<recipients.length?'Next recipient':(recipients.length===1?'Create invitation':'Create invitations'), nextRecipient);
      case 'recover': return <>
        {form(<Field label="Registration email"><input className="ui-input" type="email" required maxLength={254} autoComplete="email" value={recoveryEmail} onChange={e => setRecoveryEmail(e.target.value)}/></Field>,
          'Send verification code', () => requestCode('recovery'))}
        <button type="button" className="cc-reg-link" onClick={e => answer(e.currentTarget, () => {setManageOnly(true);next('sender');})}>Manage invitations I sent</button>
        <a className="cc-reg-link" href="/concert/setup">Set up your LV Zion account</a>
      </>;
      case 'verifySender':
      case 'verifyRecovery': {
        const purpose = step==='verifySender'?'sender':'recovery';
        return <>
          {form(<Field label="Eight-digit email code"><input className="ui-input" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" maxLength={8} value={code} onChange={e => setCode(e.target.value)}/></Field>,
            'Verify email',
            async () => {
              if (step==='verifySender'&&proof) await listInvitations(proof);
              else await confirmCode(purpose);
            })}
          <button type="button" className="cc-reg-link" disabled={busy} onClick={() => void run(() => requestCode(purpose))}>Send a new code</button>
        </>;
      }
      case 'manage': return <>
        {invitations.some(item => !item.withdrawn && !item.accepted) && <p className="cc-hint cc-invitation-instructions">
          {festival && !manageOnly && <Gesture kind="gratitude"/>}
          Share each guest’s link with them. They’ll get their own QR ticket after they register.
        </p>}
        {invitations.length ? <ResultPages festival={festival} onPageTurn={playStep}>{invitations.map(item => <li key={item.id}>
          <div><strong>{item.name}</strong>{item.vip?<span className="cc-vip-badge">VIP</span>:null}</div>
          <small>{item.withdrawn?'Withdrawn':item.accepted?'Registered':item.delivery==='sent'?'Email sent':item.delivery==='failed'?'Email delivery failed':item.hasEmail?'Email pending':'Ready to share'}</small>
          {!item.withdrawn && !item.accepted ? <>
            <button type="button" className="ui-button cc-share-invitation" aria-label={'Share invitation link for '+item.name}
              onClick={() => void shareInvitation(item.url,item.name)}>Share invitation link</button>
            <a className="cc-invitation-url" href={item.url} aria-label={'Open invitation for '+item.name}>{item.url}</a>
            <div className="cc-reg-tools">
              <button type="button" className="cc-reg-link" aria-label={'Copy link for '+item.name}
                onClick={() => void copyInvitation(item.url,item.name)}>Copy link</button>
              {item.hasEmail?<button type="button" className="cc-reg-link" disabled={busy} onClick={() => void run(() => updateInvitations('resend',item.id))}>Resend</button>:null}
              <button type="button" className="cc-reg-link" disabled={busy} onClick={() => {
                if (window.confirm('Withdraw the invitation for '+item.name+'?')) void run(() => updateInvitations('withdraw',item.id));
              }}>Withdraw</button>
            </div>
          </> : null}
        </li>)}</ResultPages> : <p className="cc-hint">There are no invitations for this email.</p>}
      </>;
      case 'tickets': {
        return <>
          {tickets.length && event && tickets[0].svg ? <TicketWallet event={event} tickets={tickets} embedded canResend={!assistedRegistration}/>
            : tickets.length ? <div className="cc-reg-tools">{tickets.map(t=><div key={t.id}><strong>{t.name}</strong> <a href={t.url}>Open QR ticket</a></div>)}</div> : <p className="cc-hint">{existing?'This email already has a registration or the invitation was already accepted. Verify the ticket email to retrieve the registration.':'Check the email used to register and try again.'}</p>}
          {emailed ? <p className="cc-hint">
            {festival && tickets.length > 0 && !tools && !existing && <strong className="cc-festival-thanks"><Gesture kind="gratitude"/> Thank you! </strong>}
            We’ll send a copy to your email.
          </p> : festival && tickets.length > 0 && !tools && !existing && <p className="cc-hint cc-festival-thanks"><Gesture kind="gratitude"/> Thank you for joining us.</p>}
          {existing?<button type="button" className="ui-button ui-button-secondary" onClick={e => answer(e.currentTarget, onFindTickets)}>Find my tickets</button>:null}
          {tools && <button type="button" className="ui-button ui-button-secondary" onClick={e => answer(e.currentTarget, onFindTickets)}>
            {tickets.length ? 'Find tickets for another email' : 'Try another email'}
          </button>}
          {memberRegistration?<a className="cc-reg-link" href="/concert/setup">Set up your LV Zion account</a>:null}
          {assistedRegistration && tickets.length > 0 && <>
            <p className="cc-hint">Save or share the ticket before registering the next member.</p>
            <button type="button" className="ui-button ui-button-secondary" onClick={e => answer(e.currentTarget, registerAnotherMember)}>Register another member</button>
          </>}
        </>;
      }
    }
  }

  return <section key={step + inviteIndex} data-step={step} data-festival={festival || undefined} data-direction={transition} className="cc-registration" aria-busy={busy}>
    {festival && step === 'start' && <p className="cc-festival-welcome" id={formId+'-welcome'}>
      <Gesture kind="greeting"/> <strong>How are you?</strong> <cite>The Art of Happy Communication</cite>
    </p>}
    <h3 ref={formHeading} tabIndex={-1} aria-describedby={festival && step === 'start' ? formId+'-welcome' : undefined}>
      {festival && confirmingParty && <Gesture kind="greeting"/>}
      {title}
    </h3>
    {festival && step === 'invite' && inviteIndex === 0 && <p className="cc-festival-consideration">
      <Gesture kind="consideration"/> Consideration begins with paying attention to those around you.
    </p>}
    {content()}
    {error?<p className="cc-error" role="alert">{error}</p>:null}
    {notice?<p className="cc-hint" role="status">{notice}</p>:null}
    {steps.length>1 && !['tickets','manage'].includes(step)?<button type="button" className="cc-reg-link cc-reg-back" disabled={busy} onClick={back}><ArrowLeft size={18} aria-hidden="true"/>Back</button>:null}
  </section>;
}
