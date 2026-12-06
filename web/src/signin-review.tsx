import { call } from './api';
import { Heading, Problem, useAction } from './ui';

/** The reviewer's sign-in form: a username and a code. `onDone` is called once signed in. */
export function ReviewSignIn({ onDone }: { onDone: () => void }) {
  const { busy, error, run } = useAction();
  const submit = (e: Event) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget as HTMLFormElement);
    void run(async () => {
      await call('/auth/review', 'POST', { username: (data.get('username') as string).trim(), code: data.get('code') as string });
      onDone();
    });
  };
  return (
    <>
      <Heading title="Reviewer sign-in" />
      <form onSubmit={submit}>
        <p>Enter the username and code you were given for reviewing Handroll.</p>
        <label for="review-username">Username</label>
        <input id="review-username" name="username" type="text" required autocomplete="username" autocapitalize="none" autoCorrect="off" spellcheck={false} />
        <label for="review-code">Code</label>
        <input id="review-code" name="code" type="text" required autocomplete="off" autocapitalize="none" autoCorrect="off" spellcheck={false} />
        <Problem>{error}</Problem>
        <button type="submit" class="action" disabled={busy}>
          Sign in
        </button>
      </form>
    </>
  );
}
