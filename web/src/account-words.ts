// What the account screens say as someone types or reads. Pure, so it can be tested without a page.

export const USERNAME_RULE = '2 to 16 lowercase letters and digits, starting with a letter.';

/** What is wrong with a username as typed so far, or '' when nothing is, or nothing is typed. The server decides: only it knows which names are reserved or taken. */
export function usernameProblem(name: string) {
  if (/[A-Z]/.test(name)) return 'Use lowercase letters only.';
  if (/[^a-z0-9]/.test(name)) return 'Use only letters and digits.';
  if (/^\d/.test(name)) return 'Start with a letter.';
  if (name.length === 1) return 'Use at least 2 characters.';
  return name.length > 16 ? 'Use at most 16 characters.' : '';
}

/** A recovery code in groups of four, however it arrived spaced, so it can be read and copied down. */
export const codeGroups = (code: string) => code.replace(/[^a-z0-9]/gi, '').match(/.{1,4}/g) ?? [];

// The words of the join, set-up, sign-in and recover screens. They lead
// with what the device asks for and name the passkey afterwards. The screens and their specs both read them from here.
export const JOIN_LEAD =
  "Pick a username. Your phone or computer then asks for your fingerprint, face or screen lock. Handroll never sees it, and there is no password. What it saves is called a passkey, and it is kept in your device's password manager.";
export const SETUP_LEAD = `Enter the setup code you were given and pick a username. ${JOIN_LEAD.slice('Pick a username. '.length)}`;
export const SIGN_IN_LEAD = 'Sign in with your fingerprint, face or screen lock.';
/** The first screen for a browser in which nobody has signed in, while anyone may make an account. */
export const WELCOME = 'Welcome to Handroll';
export const NEW_HERE = 'New here? Create an account first.';
export const OPEN_BUTTON = 'Create an account';
/** In the iOS app, once an account was made or recovered in its sheet. */
export const MADE_HEADING = 'Your account is ready';
export const RECOVER_LEAD =
  'Enter your username and recovery code. Your phone or computer then asks for your fingerprint, face or screen lock and saves a new passkey.';
export const INVITE_RECOVER_LEAD = 'Your phone or computer asks for your fingerprint, face or screen lock and saves a new passkey for your account.';
/** A recovery link opened before its wait is over. */
export const linkOpens = (at: string) => `This link starts to work ${at}. Open it again then.`;
/** The button of join, first-run set-up and recover. */
export const CREATE_BUTTON = 'Continue';
export const SIGN_IN_BUTTON = 'Sign in';
export const RECOVERY_LEAD = 'If you ever lose your passkey, this code and your username get you back in, so keep it somewhere safe: it is not shown again.';
export const PASSKEY_KEPT = "Your passkey is saved in this device's password manager. Settings lists it under Passkeys and sign-in.";
export const SECOND_PASSKEY_BUTTON = 'Add a passkey on another device';
export const SECOND_PASSKEY_HINT = 'For a second phone or a security key. You are asked for the one you just made first.';
// After a recovery: the passkeys the account had before, each with a question.
export const OLDER_HEADING = 'Your older passkeys';
export const OLDER_LEAD =
  'Each of these still opens your account. Say whether you still have the device it is on. Removing one signs out everything it signed in.';
export const OLDER_KEEP = 'I still have it';
export const OLDER_KEPT = 'You still have it.';
export const OLDER_REMOVE = 'Remove it';
export const OLDER_LATER = 'You can check them in Settings, under Passkeys and sign-in.';
export const CONTINUE_BUTTON = 'Continue to your apps';
// Joining without an invite: what the screen says while the door is full or closed.
export const INVITE_ONLY_LEAD = 'Handroll is invite-only for now. Join the waitlist for your invite.';
export const WAITLIST_BUTTON = 'Join the waitlist';
export const ON_WAITLIST = "You're on the list.";
// A copy link opened signed out. The screen names neither the app nor its owner, as it reads those with an account. What a
// chat app shows of the link does (src/super/about.ts).
export const COPY_HEADING = 'Someone made you a copy of their app';
export const COPY_OPEN = 'Make an account to add it to your phone. It takes a minute and needs no email or password.';
export const COPY_INVITE = 'Handroll is by invite for now. If you have an account, sign in to add it. If not, join the waitlist.';
export const MAKE_ACCOUNT_BUTTON = 'Make an account';
export const CANNOT = 'This browser cannot ask for a fingerprint, face or screen lock. Open Handroll in Safari or Chrome, or on your phone.';
